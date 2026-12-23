<?php

namespace Tests\Feature;

use App\Enums\AssignmentStatus;
use App\Models\Faculty;
use App\Models\KpiAssignment;
use App\Models\KpiContribution;
use App\Models\KpiMeasure;
use App\Models\KpiPeriod;
use App\Models\KpiTarget;
use App\Models\ResearchRecord;
use App\Models\ResearchType;
use App\Models\StaffProfile;
use App\Models\Submission;
use App\Models\User;
use App\Services\Kpi\KpiProgressCalculator;
use App\Support\LocalDate;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

/**
 * Faults that only show with real volumes, or on the wrong day.
 */
class ScaleAndCorrectnessTest extends TestCase
{
    use RefreshDatabase;

    protected bool $seed = true;

    private Faculty $faculty;

    protected function setUp(): void
    {
        parent::setUp();
        $this->faculty = Faculty::where('code', 'FSKTM')->first();
    }

    private function user(string $role, string $name = 'Someone'): User
    {
        static $n = 0;
        $n++;
        $user = User::create(['email' => "u{$n}@example.test", 'password' => 'correct-horse-battery', 'role' => $role, 'is_active' => true]);
        $profile = StaffProfile::create(['user_id' => $user->id, 'staff_no' => "S{$n}", 'full_name' => $name]);
        DB::table('staff_affiliations')->insert([
            'staff_profile_id' => $profile->id, 'faculty_id' => $this->faculty->id,
            'valid_from' => '2020-01-01', 'created_at' => now(), 'updated_at' => now(),
        ]);

        return $user->fresh();
    }

    private function tdpp(): User
    {
        $user = $this->user('TDPP');
        DB::table('faculty_leaders')->insert([
            'faculty_id' => $this->faculty->id, 'staff_profile_id' => $user->staffProfile->id,
            'appointment' => 'TDPP', 'valid_from' => '2020-01-01', 'created_at' => now(), 'updated_at' => now(),
        ]);

        return $user->fresh();
    }

    private function record(User $owner, string $title = 'A paper', string $status = 'APPROVED', string $quartile = 'Q1'): ResearchRecord
    {
        $record = ResearchRecord::create([
            'research_type_id'       => ResearchType::where('code', 'PUBLICATION')->value('id'),
            'owner_staff_profile_id' => $owner->staffProfile->id,
            'display_title'          => $title,
            'effective_date'         => '2025-01-01',
            'effective_date_precision' => 'YEAR',
            'attributed_faculty_id'  => $status === 'APPROVED' ? $this->faculty->id : null,
        ]);
        DB::table('publications')->insert([
            'research_record_id' => $record->id, 'pub_year' => 2025, 'quartile' => $quartile,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        Submission::create([
            'research_record_id' => $record->id, 'status' => $status, 'current_revision' => 1,
            'submitted_by' => $owner->id, 'faculty_id_at_submission' => $this->faculty->id,
            'submitted_at' => now(), 'origin' => 'ARAMS_2',
        ]);

        return $record;
    }

    private function target(User $owner, float $value, ?string $deadline = null): KpiAssignment
    {
        $target = KpiTarget::create([
            'kpi_period_id'  => KpiPeriod::where('code', '2025')->value('id'),
            'kpi_measure_id' => KpiMeasure::where('code', 'PUBLICATION_COUNT')->value('id'),
            'scope_type' => 'STAFF', 'scope_id' => $owner->staffProfile->id,
            'target_value' => $value, 'created_by' => $owner->id,
        ]);

        return KpiAssignment::create([
            'kpi_target_id' => $target->id, 'staff_profile_id' => $owner->staffProfile->id,
            'assigned_at' => now(), 'deadline' => $deadline, 'status' => 'OPEN',
        ]);
    }

    private function backfill(KpiAssignment $assignment): AssignmentStatus
    {
        app(KpiProgressCalculator::class)->backfillTarget($assignment->target()->first());

        return $assignment->fresh()->status;
    }

    private function queriesDuring(callable $work): int
    {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $work();

        return count(DB::getQueryLog());
    }

    // ── Volume ────────────────────────────────────────────────

    #[Test]
    public function a_report_costs_the_same_number_of_queries_however_many_rows_it_has(): void
    {
        Storage::fake('local');
        $admin = $this->user('Admin');
        $author = $this->user('Lecturer');
        Sanctum::actingAs($admin);
        $run = fn () => $this->postJson('/api/v1/reports/runs', ['code' => 'PUBLICATIONS', 'format' => 'CSV'])->assertCreated();

        $this->record($author);
        $few = $this->queriesDuring($run);

        foreach (range(1, 20) as $i) {
            $this->record($author, "Paper {$i}");
        }

        $this->assertSame($few, $this->queriesDuring($run));
    }

    #[Test]
    public function crediting_a_target_does_not_query_once_per_record(): void
    {
        $author = $this->user('Lecturer');
        foreach (range(1, 20) as $i) {
            $this->record($author, "Paper {$i}");
        }
        $assignment = $this->target($author, 30);
        $assignment->target->criteria()->create(['field_path' => 'quartile', 'operator' => '=', 'value' => 'Q1']);

        $this->assertLessThan(20, $this->queriesDuring(fn () => $this->backfill($assignment)));
        $this->assertSame(20, KpiContribution::where('kpi_assignment_id', $assignment->id)->count());
    }

    #[Test]
    public function a_client_cannot_ask_for_an_unlimited_page(): void
    {
        Sanctum::actingAs($this->user('Admin'));

        foreach (['admin/users', 'audit-events', 'research-records', 'submissions', 'notifications', 'reports/runs', 'kpi/assignable-staff'] as $list) {
            $response = $this->getJson("/api/v1/{$list}?per_page=999999")->assertOk();
            $this->assertSame(100, $response->json('meta.per_page'), $list);
            $this->assertIsInt($response->json('meta.total'), $list);
        }
    }

    #[Test]
    public function search_treats_wildcards_as_ordinary_characters(): void
    {
        $author = $this->user('Lecturer');
        $this->record($author, 'Yield up 100% in saline soil');
        $this->record($author, 'Yield up 1000 kg');
        Sanctum::actingAs($author);

        $this->getJson('/api/v1/research-records?search=' . urlencode('100%'))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.display_title', 'Yield up 100% in saline soil');
    }

    // ── Visibility ────────────────────────────────────────────

    #[Test]
    public function a_tdpp_sees_their_own_drafts_but_not_a_colleagues(): void
    {
        $tdpp = $this->tdpp();
        $this->record($tdpp, 'My own draft', 'DRAFT');
        $this->record($this->user('Lecturer'), 'Somebody else’s draft', 'DRAFT');
        Sanctum::actingAs($tdpp);

        $titles = $this->getJson('/api/v1/research-records')->assertOk()->json('data.*.display_title');

        $this->assertSame(['My own draft'], $titles);
    }

    #[Test]
    public function being_told_the_administrator_was_notified_is_true(): void
    {
        $admin = $this->user('Admin');
        $author = $this->user('Lecturer');
        $draft = $this->record($author, 'Waiting for a validator', 'DRAFT');
        Sanctum::actingAs($author);

        // Twice, as a person would.
        foreach ([1, 2] as $_) {
            $this->postJson("/api/v1/submissions/{$draft->submission->id}/submit")
                ->assertUnprocessable()
                ->assertJsonPath('detail', 'Your faculty currently has no TDPP appointed, so submissions cannot be validated. The administrator has been notified.');
        }

        $alerts = DB::table('notifications')->where('notifiable_user_id', $admin->id)->get();
        $this->assertCount(1, $alerts, 'Told once, not once per attempt.');
        $this->assertSame('/admin', $alerts[0]->action_url);
    }

    // ── Dates ─────────────────────────────────────────────────

    #[Test]
    public function today_is_the_malaysian_date(): void
    {
        $this->travelTo(Carbon::parse('2026-03-01 23:30', 'UTC'));      // 7:30 am on 2 March

        $this->assertSame('2026-03-02', LocalDate::today());
    }

    #[Test]
    public function a_target_is_not_missed_until_its_deadline_day_is_over(): void
    {
        $assignment = $this->target($this->user('Lecturer'), 1, '2026-06-30');

        $this->travelTo(Carbon::parse('2026-06-30 18:00', 'Asia/Kuala_Lumpur'));
        $this->assertSame(AssignmentStatus::Open, $this->backfill($assignment));

        $this->travelTo(Carbon::parse('2026-07-01 00:30', 'Asia/Kuala_Lumpur'));
        $this->assertSame(AssignmentStatus::Missed, $this->backfill($assignment));
    }

    #[Test]
    public function a_target_met_on_time_stays_met_when_recalculated_later(): void
    {
        $author = $this->user('Lecturer');
        $this->record($author);
        $assignment = $this->target($author, 1, '2026-06-30');

        $this->travelTo('2026-05-01');
        $this->assertSame(AssignmentStatus::Met, $this->backfill($assignment));

        $this->travelTo('2026-09-01');
        $this->assertSame(AssignmentStatus::Met, $this->backfill($assignment));
    }

    #[Test]
    public function credit_is_withdrawn_when_a_target_stops_matching(): void
    {
        $author = $this->user('Lecturer');
        $this->record($author, quartile: 'Q3');
        $assignment = $this->target($author, 1);
        $this->assertSame(AssignmentStatus::Met, $this->backfill($assignment));

        $assignment->target->criteria()->create(['field_path' => 'quartile', 'operator' => '=', 'value' => 'Q1']);

        $this->assertSame(AssignmentStatus::Open, $this->backfill($assignment));
    }

    // ── Report contents ───────────────────────────────────────

    #[Test]
    public function a_title_cannot_run_as_a_spreadsheet_formula(): void
    {
        Storage::fake('local');
        $this->record($this->user('Lecturer', '@SUM(1+1)'), '=HYPERLINK("https://evil.example","Click")');
        Sanctum::actingAs($this->user('Admin'));
        $this->travelTo(Carbon::parse('2026-03-01 23:30', 'UTC'));

        $id = $this->postJson('/api/v1/reports/runs', ['code' => 'PUBLICATIONS', 'format' => 'CSV'])->assertCreated()->json('data.id');
        $csv = $this->get("/api/v1/reports/runs/{$id}/download")->assertOk()->streamedContent();

        $this->assertStringContainsString("'=HYPERLINK", $csv);
        $this->assertStringContainsString("'@SUM", $csv);
        $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);
        $this->assertStringContainsString('Mon, 2 Mar 2026 7:30 AM (Malaysia time)', $csv);
    }
}
