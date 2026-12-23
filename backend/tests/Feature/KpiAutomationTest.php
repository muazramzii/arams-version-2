<?php

namespace Tests\Feature;

use App\Models\Faculty;
use App\Models\KpiAssignment;
use App\Models\KpiMeasure;
use App\Models\KpiPeriod;
use App\Models\KpiTarget;
use App\Models\ReportRun;
use App\Models\StaffProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class KpiAutomationTest extends TestCase
{
    use RefreshDatabase;

    protected bool $seed = true;

    private function user(string $role, string $faculty = 'FSKTM'): User
    {
        static $n = 0;
        $n++;
        $user = User::create(['email' => "k{$n}@example.test", 'password' => 'correct-horse-battery', 'role' => $role, 'is_active' => true]);
        $profile = StaffProfile::create(['user_id' => $user->id, 'staff_no' => "K{$n}", 'full_name' => "Person {$n}"]);
        $facultyId = Faculty::where('code', $faculty)->value('id');
        $row = ['staff_profile_id' => $profile->id, 'faculty_id' => $facultyId, 'valid_from' => '2020-01-01', 'created_at' => now(), 'updated_at' => now()];
        DB::table('staff_affiliations')->insert($row);
        if ($role === 'TDPP') {
            DB::table('faculty_leaders')->insert($row + ['appointment' => 'TDPP']);
        }

        return $user->fresh();
    }

    private function terms(array $extra = []): array
    {
        return $extra + [
            'kpi_period_id'  => KpiPeriod::where('code', '2026')->value('id'),
            'kpi_measure_id' => KpiMeasure::where('code', 'PUBLICATION_COUNT')->value('id'),
            'target_value'   => 2,
        ];
    }

    private function assigned(User $lecturer, string $deadline): KpiAssignment
    {
        $target = KpiTarget::create($this->terms() + ['scope_type' => 'STAFF', 'scope_id' => $lecturer->staffProfile->id, 'created_by' => $lecturer->id]);

        return KpiAssignment::create(['kpi_target_id' => $target->id, 'staff_profile_id' => $lecturer->staffProfile->id, 'assigned_at' => now(), 'deadline' => $deadline, 'status' => 'OPEN']);
    }

    private function reminders(User $user): array
    {
        return DB::table('notifications')->where('notifiable_user_id', $user->id)
            ->where('type', 'kpi.deadline_near')->orderBy('created_at')->get()
            ->map(fn ($n) => json_decode($n->data)->days_left)->all();
    }

    #[Test]
    public function one_target_can_be_given_to_many_people(): void
    {
        $people = collect([$this->user('Lecturer'), $this->user('Lecturer'), $this->user('Lecturer')]);
        Sanctum::actingAs($this->user('TDPP'));

        $this->postJson('/api/v1/kpi/assign-many', $this->terms([
            'staff_profile_ids' => $people->map(fn ($u) => $u->staffProfile->id)->all(),
            'quartile' => 'Q1',
        ]))->assertCreated()->assertJsonPath('data.assigned', 3);

        foreach ($people as $person) {
            $assignment = KpiAssignment::where('staff_profile_id', $person->staffProfile->id)->sole();
            $this->assertSame('Q1', $assignment->target->criteria()->sole()->value);
            $this->assertSame(1, DB::table('notifications')->where('notifiable_user_id', $person->id)->count());
        }
    }

    #[Test]
    public function if_one_person_is_out_of_reach_nobody_is_assigned(): void
    {
        $mine = $this->user('Lecturer');
        $theirs = $this->user('Lecturer', 'FKEE');
        Sanctum::actingAs($this->user('TDPP'));

        $this->postJson('/api/v1/kpi/assign-many', $this->terms([
            'staff_profile_ids' => [$mine->staffProfile->id, $theirs->staffProfile->id],
        ]))->assertForbidden();

        $this->assertSame(0, KpiAssignment::count());
    }

    #[Test]
    public function a_lecturer_cannot_assign_targets(): void
    {
        $lecturer = $this->user('Lecturer');
        Sanctum::actingAs($lecturer);

        $this->postJson('/api/v1/kpi/assign-many', $this->terms(['staff_profile_ids' => [$lecturer->staffProfile->id]]))->assertForbidden();
    }

    #[Test]
    public function reminders_go_out_once_at_each_threshold(): void
    {
        $lecturer = $this->user('Lecturer');
        $this->assigned($lecturer, '2026-06-30');

        foreach (['2026-05-01', '2026-05-31', '2026-06-01', '2026-06-23', '2026-06-24', '2026-06-29', '2026-06-30'] as $day) {
            $this->travelTo(Carbon::parse("{$day} 08:00", 'Asia/Kuala_Lumpur'));
            $this->artisan('arams:kpi-deadlines')->assertSuccessful();
        }

        $this->assertSame([30, 7, 1], $this->reminders($lecturer));
    }

    #[Test]
    public function a_day_the_scheduler_did_not_run_delays_a_reminder_but_does_not_lose_it(): void
    {
        $lecturer = $this->user('Lecturer');
        $this->assigned($lecturer, '2026-06-30');

        foreach (['2026-05-31', '2026-06-25'] as $day) {        // the 23rd was missed
            $this->travelTo(Carbon::parse("{$day} 08:00", 'Asia/Kuala_Lumpur'));
            $this->artisan('arams:kpi-deadlines');
        }

        $this->assertSame([30, 5], $this->reminders($lecturer));
    }

    #[Test]
    public function a_target_nobody_touched_is_marked_missed_after_its_deadline(): void
    {
        $assignment = $this->assigned($this->user('Lecturer'), '2026-06-30');

        $this->travelTo(Carbon::parse('2026-07-01 08:00', 'Asia/Kuala_Lumpur'));
        $this->artisan('arams:kpi-deadlines');

        $this->assertSame('MISSED', $assignment->fresh()->status->value);
    }

    #[Test]
    public function both_jobs_are_scheduled_on_malaysian_time(): void
    {
        $this->artisan('schedule:list')
            ->expectsOutputToContain('arams:kpi-deadlines')
            ->expectsOutputToContain('arams:clean-up');

        foreach (app(\Illuminate\Console\Scheduling\Schedule::class)->events() as $event) {
            $this->assertSame('Asia/Kuala_Lumpur', (string) $event->timezone);
        }
    }

    #[Test]
    public function clean_up_removes_only_what_has_expired(): void
    {
        Storage::fake('local');
        $admin = $this->user('Admin');
        Sanctum::actingAs($admin);
        $old = $this->postJson('/api/v1/reports/runs', ['code' => 'PUBLICATIONS', 'format' => 'CSV'])->json('data.id');
        $admin->createToken('old');
        $this->travel(31)->days();
        $new = $this->postJson('/api/v1/reports/runs', ['code' => 'PUBLICATIONS', 'format' => 'CSV'])->json('data.id');
        $admin->createToken('new');
        $oldPath = ReportRun::find($old)->file_path;
        $audit = DB::table('audit_events')->count();

        $this->artisan('arams:clean-up')->assertSuccessful();

        Storage::disk('local')->assertMissing($oldPath);
        Storage::disk('local')->assertExists(ReportRun::find($new)->file_path);
        $this->assertNotNull(ReportRun::find($old), 'The record that a report was made is kept.');
        $this->assertSame(['new'], DB::table('personal_access_tokens')->pluck('name')->all());
        $this->assertSame($audit, DB::table('audit_events')->count());
    }

    #[Test]
    public function units_use_the_official_codes_and_remember_the_old_ones(): void
    {
        $codes = Faculty::pluck('legacy_code', 'code');

        $this->assertSame('FKAAS', $codes['FAST']);
        $this->assertSame('FKTN', $codes['FTK']);
        $this->assertSame('CDS', $codes['PPD']);
        $this->assertSame('FSKTM', $codes['FSKTM']);
        $this->assertCount(12, $codes);
    }
}
