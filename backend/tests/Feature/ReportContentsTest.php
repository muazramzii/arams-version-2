<?php

namespace Tests\Feature;

use App\Models\Faculty;
use App\Models\ResearchRecord;
use App\Models\ResearchType;
use App\Models\StaffProfile;
use App\Models\Submission;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

/** Each report must hold what its title promises, and only for who may see it. */
class ReportContentsTest extends TestCase
{
    use RefreshDatabase;

    protected bool $seed = true;

    private Faculty $fsktm;

    private Faculty $fkee;

    private User $admin;

    private User $tdpp;

    private User $aisyah;

    private User $farid;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');

        $this->fsktm = Faculty::where('code', 'FSKTM')->first();
        $this->fkee = Faculty::where('code', 'FKEE')->first();

        $this->admin = $this->person('Admin', 'Admin Person');
        $this->tdpp = $this->person('TDPP', 'Head Person', $this->fsktm);
        $this->aisyah = $this->person('Lecturer', 'Aisyah', $this->fsktm);
        $this->farid = $this->person('Lecturer', 'Farid', $this->fkee);

        DB::table('faculty_leaders')->insert([
            'faculty_id' => $this->fsktm->id, 'staff_profile_id' => $this->tdpp->staffProfile->id,
            'appointment' => 'TDPP', 'valid_from' => now()->subYear(),
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function person(string $role, string $name, ?Faculty $faculty = null): User
    {
        $user = User::create([
            'email' => str($name)->slug() . '@example.test', 'password' => 'correct-horse-battery',
            'role' => $role, 'is_active' => true,
        ]);
        $profile = StaffProfile::create([
            'user_id' => $user->id, 'staff_no' => 'T' . $user->id, 'full_name' => $name,
        ]);

        if ($faculty) {
            DB::table('staff_affiliations')->insert([
                'staff_profile_id' => $profile->id, 'faculty_id' => $faculty->id,
                'valid_from' => now()->subYears(3), 'is_primary' => true,
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        return $user->fresh();
    }

    private function record(User $owner, Faculty $faculty, string $type, string $title, array $detail = [], string $status = 'APPROVED', ?string $date = '2026-03-01'): ResearchRecord
    {
        $record = ResearchRecord::create([
            'research_type_id' => ResearchType::where('code', $type)->value('id'),
            'owner_staff_profile_id' => $owner->staffProfile->id,
            'display_title' => $title,
            'effective_date' => $date,
            'effective_date_precision' => $date ? 'DAY' : 'UNKNOWN',
            // Attributed only on approval, as in the live system.
            'attributed_faculty_id' => $status === 'APPROVED' ? $faculty->id : null,
        ]);

        [$table, $defaults] = match ($type) {
            'PUBLICATION' => ['publications', ['pub_year' => 2026, 'doi' => "10.1/{$record->id}"]],
            'AWARD' => ['awards', ['award_year' => 2026]],
            'RESEARCH_INCOME' => ['research_incomes', ['amount' => 0, 'currency' => 'MYR', 'year_received' => 2026, 'source_name' => 'A company',
                'income_category_id' => DB::table('income_categories')->value('id')]],
        };
        DB::table($table)->insert([
            'research_record_id' => $record->id, 'created_at' => now(), 'updated_at' => now(),
            ...$defaults, ...$detail,
        ]);

        Submission::create([
            'research_record_id' => $record->id, 'status' => $status, 'submitted_by' => $owner->id,
            'faculty_id_at_submission' => $status === 'DRAFT' ? null : $faculty->id,
            'submitted_at' => $status === 'DRAFT' ? null : now()->subDays(10),
        ]);

        return $record;
    }

    /** Make a report and read it back as rows keyed by heading. */
    private function report(User $as, string $code, array $parameters = []): array
    {
        Sanctum::actingAs($as);
        $run = $this->postJson('/api/v1/reports/runs', ['code' => $code, 'format' => 'CSV', 'parameters' => $parameters])
            ->assertCreated();

        $file = $this->get("/api/v1/reports/runs/{$run->json('data.id')}/download")->assertOk()->streamedContent();
        $lines = array_map('str_getcsv', explode("\n", trim(substr($file, 3))));
        $start = collect($lines)->search(fn ($line) => $line[0] === '#');
        $rows = array_map(fn ($line) => array_combine($lines[$start], $line), array_slice($lines, $start + 1));

        $this->assertSame($run->json('data.row_count'), count($rows));

        return $rows;
    }

    private function hindex(User $user, int $year, int $value): void
    {
        DB::table('hindex_snapshots')->insert([
            'staff_profile_id' => $user->staffProfile->id,
            'metric_source_id' => DB::table('metric_sources')->value('id'),
            'record_year' => $year, 'hindex_value' => $value, 'recorded_at' => now(),
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public static function everyReport(): array
    {
        return array_map(fn ($code) => [$code], [
            'PUBLICATIONS', 'GRANTS', 'RESEARCH_INCOME', 'IP', 'AWARDS', 'HINDEX', 'FACULTY_PERFORMANCE',
            'INSTITUTIONAL_SUMMARY', 'LECTURER_PROFILE', 'KPI_ACHIEVEMENT', 'VALIDATION_BACKLOG', 'DATA_QUALITY',
        ]);
    }

    #[Test]
    #[DataProvider('everyReport')]
    public function every_report_can_be_made_with_every_choice(string $code): void
    {
        $this->record($this->aisyah, $this->fsktm, 'PUBLICATION', 'A paper');
        $period = DB::table('kpi_periods')->value('id') ?? DB::table('kpi_periods')->insertGetId([
            'code' => 'T26', 'label' => 'Test 2026', 'start_date' => '2026-01-01', 'end_date' => '2026-12-31',
            'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->report($code === 'LECTURER_PROFILE' ? $this->aisyah : $this->admin, $code);
        $this->report($this->admin, $code, [
            'period_id' => $period, 'faculty_id' => $this->fsktm->id,
            'staff_id' => $this->aisyah->staffProfile->id, 'include_unvalidated' => true,
        ]);
        $this->addToAssertionCount(1);
    }

    #[Test]
    public function publications_carry_their_quartile_and_doi(): void
    {
        $this->record($this->aisyah, $this->fsktm, 'PUBLICATION', 'A paper',
            ['journal_name' => 'Test Journal', 'quartile' => 'Q1', 'doi' => '10.1/abc', 'international_collaboration' => true]);
        $this->record($this->aisyah, $this->fsktm, 'AWARD', 'An award');

        $rows = $this->report($this->tdpp, 'PUBLICATIONS');

        $this->assertCount(1, $rows);
        $this->assertSame(['Test Journal', 'Q1', '10.1/abc', 'Yes', 'No'], [
            $rows[0]['Journal'], $rows[0]['Quartile'], $rows[0]['DOI'],
            $rows[0]['International Collaboration'], $rows[0]['National Collaboration'],
        ]);
    }

    #[Test]
    public function unapproved_records_reach_a_tdpp_only_from_their_faculty_and_never_as_drafts(): void
    {
        $this->record($this->aisyah, $this->fsktm, 'AWARD', 'Waiting here', status: 'SUBMITTED');
        $this->record($this->aisyah, $this->fsktm, 'AWARD', 'Still a draft', status: 'DRAFT');
        $this->record($this->farid, $this->fkee, 'AWARD', 'Waiting elsewhere', status: 'SUBMITTED');

        $this->assertSame([], $this->report($this->tdpp, 'AWARDS'));
        $this->assertSame(['Waiting here'],
            array_column($this->report($this->tdpp, 'AWARDS', ['include_unvalidated' => true]), 'Title'));
    }

    #[Test]
    public function the_hindex_report_gives_the_latest_value_not_the_highest(): void
    {
        $this->hindex($this->aisyah, 2024, 14);
        $this->hindex($this->aisyah, 2025, 12);
        $this->hindex($this->farid, 2025, 30);

        $rows = $this->report($this->tdpp, 'HINDEX');

        $this->assertSame([['Aisyah', '2025', '12']],
            array_map(fn ($row) => [$row['Researcher'], $row['Year'], $row['H-Index']], $rows));
    }

    #[Test]
    public function a_faculty_report_adds_up_output_and_stops_at_the_faculty(): void
    {
        $this->record($this->aisyah, $this->fsktm, 'PUBLICATION', 'Counted');
        $this->record($this->aisyah, $this->fsktm, 'RESEARCH_INCOME', 'Income', ['amount' => 1500.50]);
        $this->record($this->aisyah, $this->fsktm, 'PUBLICATION', 'Not approved', status: 'SUBMITTED');
        $this->record($this->farid, $this->fkee, 'PUBLICATION', 'Another faculty');

        $rows = $this->report($this->tdpp, 'FACULTY_PERFORMANCE');

        $this->assertCount(1, $rows);
        $this->assertSame(['FSKTM', '2', '1', '1500.5'], [
            $rows[0]['Faculty'], $rows[0]['Researchers'], $rows[0]['Publications'], $rows[0]['Research Income (RM)'],
        ]);

        $total = collect($this->report($this->admin, 'INSTITUTIONAL_SUMMARY'))->firstWhere('Faculty', 'TOTAL');
        $this->assertSame('2', $total['Publications']);
    }

    #[Test]
    public function a_profile_covers_one_researcher_the_requester_may_see(): void
    {
        $this->record($this->aisyah, $this->fsktm, 'PUBLICATION', 'By Aisyah');
        $this->record($this->tdpp, $this->fsktm, 'PUBLICATION', 'By the TDPP');
        $aisyah = ['staff_id' => $this->aisyah->staffProfile->id];

        $this->assertSame(['By Aisyah'], array_column($this->report($this->tdpp, 'LECTURER_PROFILE', $aisyah), 'Title'));
        $this->assertSame(['By the TDPP'], array_column($this->report($this->tdpp, 'LECTURER_PROFILE'), 'Title'));

        // Neither a TDPP of another faculty's staff nor a fellow lecturer.
        $this->postJson('/api/v1/reports/runs', ['code' => 'LECTURER_PROFILE', 'format' => 'CSV',
            'parameters' => ['staff_id' => $this->farid->staffProfile->id]])->assertForbidden();
        Sanctum::actingAs($this->farid);
        $this->postJson('/api/v1/reports/runs', ['code' => 'LECTURER_PROFILE', 'format' => 'CSV',
            'parameters' => $aisyah])->assertForbidden();
    }

    #[Test]
    public function an_admin_must_name_the_researcher(): void
    {
        Sanctum::actingAs($this->admin);
        $this->postJson('/api/v1/reports/runs', ['code' => 'LECTURER_PROFILE', 'format' => 'CSV'])
            ->assertStatus(422)->assertJsonValidationErrors('parameters.staff_id');
    }

    #[Test]
    public function kpi_achievement_names_the_records_that_counted(): void
    {
        $record = $this->record($this->aisyah, $this->fsktm, 'PUBLICATION', 'The counted paper');
        $stamps = ['created_at' => now(), 'updated_at' => now()];
        $period = DB::table('kpi_periods')->insertGetId(['code' => 'T26', 'label' => 'Test 2026', 'start_date' => '2026-01-01', 'end_date' => '2026-12-31', ...$stamps]);
        $target = DB::table('kpi_targets')->insertGetId(['kpi_period_id' => $period, 'kpi_measure_id' => DB::table('kpi_measures')->value('id'),
            'scope_type' => 'STAFF', 'scope_id' => $this->aisyah->staffProfile->id, 'target_value' => 2, ...$stamps]);
        $assignment = DB::table('kpi_assignments')->insertGetId(['kpi_target_id' => $target, 'staff_profile_id' => $this->aisyah->staffProfile->id, 'assigned_at' => now(), ...$stamps]);
        DB::table('kpi_progress')->insert(['kpi_target_id' => $target, 'kpi_assignment_id' => $assignment, 'achieved_value' => 1, 'target_value' => 2, 'percentage' => 50, 'computed_at' => now(), ...$stamps]);
        DB::table('kpi_contributions')->insert(['kpi_target_id' => $target, 'kpi_assignment_id' => $assignment, 'research_record_id' => $record->id, 'counted_on' => '2026-03-01', ...$stamps]);

        $rows = $this->report($this->tdpp, 'KPI_ACHIEVEMENT', ['period_id' => $period]);

        $this->assertCount(1, $rows);
        $this->assertSame(['Aisyah', '2.00', '1.00', '50.00', 'The counted paper'], [
            $rows[0]['Researcher'], $rows[0]['Target'], $rows[0]['Achieved'], $rows[0]['Percent'], $rows[0]['Counted Records'],
        ]);
    }

    #[Test]
    public function the_backlog_shows_who_waits_and_whether_anyone_can_decide(): void
    {
        $this->record($this->aisyah, $this->fsktm, 'AWARD', 'Has a TDPP', status: 'SUBMITTED');
        $this->record($this->farid, $this->fkee, 'AWARD', 'Has none', status: 'UNDER_REVIEW');
        $this->record($this->farid, $this->fkee, 'AWARD', 'Decided');

        $rows = collect($this->report($this->admin, 'VALIDATION_BACKLOG'))->keyBy('Title');

        $this->assertSame(['Has a TDPP', 'Has none'], $rows->keys()->sort()->values()->all());
        $this->assertSame(['Yes', 'No'], [$rows['Has a TDPP']['TDPP in Post'], $rows['Has none']['TDPP in Post']]);
        $this->assertSame('10', $rows['Has none']['Days Waiting']);
    }

    #[Test]
    public function data_quality_lists_each_problem_and_nothing_sound(): void
    {
        $this->record($this->aisyah, $this->fsktm, 'PUBLICATION', 'Sound');
        $this->record($this->aisyah, $this->fsktm, 'AWARD', 'Undated', date: null);
        $this->record($this->aisyah, $this->fsktm, 'PUBLICATION', 'No DOI', ['doi' => null]);
        $this->record($this->aisyah, $this->fsktm, 'AWARD', 'Twice');
        $this->record($this->aisyah, $this->fsktm, 'AWARD', 'Twice');
        $this->record($this->farid, $this->fkee, 'AWARD', 'Twice');

        $titles = array_count_values(array_column($this->report($this->admin, 'DATA_QUALITY'), 'Title'));

        $this->assertSame(['No DOI' => 1, 'Twice' => 2, 'Undated' => 1], collect($titles)->sortKeys()->all());
    }

    #[Test]
    public function a_run_records_only_the_choices_it_applied(): void
    {
        Sanctum::actingAs($this->admin);
        $run = $this->postJson('/api/v1/reports/runs', ['code' => 'VALIDATION_BACKLOG', 'format' => 'CSV',
            'parameters' => ['include_unvalidated' => true, 'faculty_id' => $this->fsktm->id]])->assertCreated();

        $this->assertSame(['faculty_id' => $this->fsktm->id], $run->json('data.parameters'));
    }
}
