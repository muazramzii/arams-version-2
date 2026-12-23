<?php

namespace Tests\Feature;

use App\Models\Faculty;
use App\Models\Submission;
use App\Models\User;
use Database\Seeders\DevelopmentSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

/** What the interface needs to let people do their part of the workflow. */
class ReviewScreenTest extends TestCase
{
    use RefreshDatabase;

    protected bool $seed = true;

    private User $lecturer;

    private User $tdpp;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DevelopmentSeeder::class);
        $this->lecturer = User::where('email', 'lecturer@uthm.edu.my')->first();
        $this->tdpp = User::where('email', 'tdpp@uthm.edu.my')->first();
    }

    private function newRecord(string $type, array $data): int
    {
        Sanctum::actingAs($this->lecturer);

        return $this->postJson('/api/v1/research-records', ['type' => $type] + $data)->assertCreated()->json('data.id');
    }

    private function id(string $table, string $code): int
    {
        return DB::table($table)->where('code', $code)->value('id');
    }

    #[Test]
    public function a_reviewer_sees_what_they_are_vouching_for(): void
    {
        $id = $this->newRecord('PUBLICATION', [
            'title' => 'Soft soil under load', 'journal_name' => 'Journal of Soil Mechanics', 'pub_year' => 2026,
            'quartile' => 'Q1', 'doi' => '10.1000/xyz(1)', 'indexing_ids' => [$this->id('indexings', 'SCOPUS'), $this->id('indexings', 'WOS')],
        ]);
        $submission = Submission::where('research_record_id', $id)->first();
        $this->postJson("/api/v1/submissions/{$submission->id}/submit")->assertOk();

        Sanctum::actingAs($this->tdpp);
        $response = $this->getJson("/api/v1/research-records/{$id}")->assertOk();
        $facts = collect($response->json('data.facts'))->keyBy('label');

        $this->assertSame('Journal of Soil Mechanics', $facts['Published in']['value']);
        $this->assertSame('Scopus, Web of Science', $facts['Indexed in']['value']);
        $this->assertSame('Q1', $facts['Quartile']['value']);
        $this->assertSame('https://doi.org/10.1000%2Fxyz%281%29', $facts['DOI']['href']);
        $this->assertNull($facts['ISSN']['value'], 'What is missing is shown as missing.');
        $response->assertJsonPath('data.may.edit', false);
    }

    #[Test]
    public function every_kind_of_record_can_be_opened_and_edited(): void
    {
        $project = DB::table('grant_projects')->insertGetId(['grant_code' => 'Q001', 'title' => 'A grant', 'created_at' => now(), 'updated_at' => now()]);

        $records = [
            $this->newRecord('PUBLICATION', ['title' => 'P', 'pub_year' => 2026]) => 'Published in',
            $this->newRecord('GRANT', ['grant_project_id' => $project, 'grant_role_id' => $this->id('grant_roles', 'PI')]) => 'Grant code',
            $this->newRecord('IP_RECORD', ['title' => 'I', 'ip_type_id' => DB::table('ip_types')->value('id')]) => 'Registration number',
            $this->newRecord('RESEARCH_INCOME', ['source_name' => 'S', 'income_category_id' => DB::table('income_categories')->value('id'), 'amount' => 1234.5, 'year_received' => 2026]) => 'Amount',
            $this->newRecord('AWARD', ['title' => 'W', 'award_year' => 2026]) => 'Organiser',
        ];

        foreach ($records as $id => $label) {
            $data = $this->getJson("/api/v1/research-records/{$id}")->assertOk()->json('data');
            $this->assertContains($label, array_column($data['facts'], 'label'));
            $this->assertTrue($data['may']['edit']);

            // What the form loads must be accepted when saved unchanged.
            $this->putJson("/api/v1/research-records/{$id}", array_filter($data['detail'], fn ($v) => $v !== null))->assertOk();
        }
    }

    #[Test]
    public function a_reviewer_can_put_a_claimed_submission_back(): void
    {
        $submission = Submission::where('status', 'SUBMITTED')->where('submitted_by', $this->lecturer->id)->first();
        $submittedAt = $submission->submitted_at;
        Sanctum::actingAs($this->tdpp);

        $this->postJson("/api/v1/submissions/{$submission->id}/claim")->assertOk();
        $this->postJson("/api/v1/submissions/{$submission->id}/release")->assertOk()->assertJsonPath('data.status', 'SUBMITTED');

        $this->assertNull($submission->fresh()->claimed_by);
        $this->assertEquals($submittedAt, $submission->fresh()->submitted_at, 'It keeps its place in the queue.');
    }

    #[Test]
    public function nobody_else_can_release_it(): void
    {
        $submission = Submission::where('status', 'SUBMITTED')->first();
        $submission->update(['status' => 'UNDER_REVIEW', 'claimed_by' => $this->tdpp->id]);

        foreach (['lecturer@uthm.edu.my', 'tdpp.fkee@uthm.edu.my', 'admin@uthm.edu.my'] as $email) {
            Sanctum::actingAs(User::where('email', $email)->first());
            $this->postJson("/api/v1/submissions/{$submission->id}/release")->assertForbidden();
        }
    }

    #[Test]
    public function home_quotes_the_latest_remarks_not_the_first(): void
    {
        $id = $this->newRecord('AWARD', ['title' => 'W', 'award_year' => 2026]);
        $submission = Submission::where('research_record_id', $id)->first();

        foreach (['Add the organiser', 'Attach the letter'] as $remarks) {
            Sanctum::actingAs($this->lecturer);
            $this->postJson("/api/v1/submissions/{$submission->id}/submit")->assertOk();
            Sanctum::actingAs($this->tdpp);
            $this->postJson("/api/v1/submissions/{$submission->id}/claim")->assertOk();
            $this->postJson("/api/v1/submissions/{$submission->id}/request-revision", ['remarks' => $remarks])->assertOk();
            $this->travel(1)->days();
        }

        Sanctum::actingAs($this->lecturer);
        $this->getJson('/api/v1/home')->assertOk()->assertJsonPath('data.mine.revisions.items.0.remarks', 'Attach the letter');
    }

    #[Test]
    public function the_queue_leaves_out_what_the_reviewer_cannot_judge(): void
    {
        Sanctum::actingAs($this->tdpp);
        $before = $this->getJson('/api/v1/submissions/queue')->assertOk()->json('meta.total');

        $submission = Submission::where('status', 'SUBMITTED')->first();
        $submission->update(['submitted_by' => $this->tdpp->id]);
        $this->assertSame($before - 1, $this->getJson('/api/v1/submissions/queue')->json('meta.total'));

        Submission::where('status', 'SUBMITTED')->whereKeyNot($submission->id)->first()->researchRecord->delete();
        $this->assertSame($before - 2, $this->getJson('/api/v1/submissions/queue')->json('meta.total'));
    }

    #[Test]
    public function home_shows_each_role_only_what_it_can_act_on(): void
    {
        Sanctum::actingAs($this->lecturer);
        $home = $this->getJson('/api/v1/home')->assertOk();
        $home->assertJsonPath('data.mine.drafts.total', 2)->assertJsonPath('data.mine.undated', 1)
            ->assertJsonPath('data.validation', null)->assertJsonPath('data.oversight', null);

        Sanctum::actingAs($this->tdpp);
        $this->getJson('/api/v1/home')->assertOk()
            ->assertJsonPath('data.validation.appointed', true)
            ->assertJsonPath('data.validation.waiting.total', 2)
            ->assertJsonPath('data.oversight', null);

        Sanctum::actingAs(User::where('email', 'admin@uthm.edu.my')->first());
        $this->getJson('/api/v1/home')->assertOk()
            ->assertJsonPath('data.validation', null)
            ->assertJsonPath('data.oversight.waiting', 2)
            ->assertJsonCount(0, 'data.oversight.units_without_tdpp');
    }

    #[Test]
    public function home_tells_the_admin_which_unit_has_nobody_to_validate(): void
    {
        DB::table('faculty_leaders')->where('faculty_id', Faculty::where('code', 'FSKTM')->value('id'))->update(['valid_to' => now()->toDateString()]);
        Sanctum::actingAs(User::where('email', 'admin@uthm.edu.my')->first());

        $this->getJson('/api/v1/home')->assertOk()->assertJsonPath('data.oversight.units_without_tdpp.0.code', 'FSKTM');
    }
}
