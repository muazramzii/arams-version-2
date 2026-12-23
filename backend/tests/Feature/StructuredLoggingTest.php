<?php

namespace Tests\Feature;

use App\Models\AuditEvent;
use App\Models\Faculty;
use App\Models\User;
use App\Services\Audit\AuditLogger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Sanctum;
use LogicException;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class StructuredLoggingTest extends TestCase
{
    use RefreshDatabase;

    /** @var array<int, MessageLogged> */
    private array $lines = [];

    protected function setUp(): void
    {
        parent::setUp();

        Event::listen(MessageLogged::class, function (MessageLogged $line) {
            $this->lines[] = $line;
        });
    }

    private function user(string $role = 'Admin'): User
    {
        return User::create([
            'email' => 'person@example.test', 'password' => 'correct-horse-battery',
            'role' => $role, 'is_active' => true,
        ]);
    }

    private function line(string $message): ?MessageLogged
    {
        return collect($this->lines)->firstWhere('message', $message);
    }

    #[Test]
    public function a_business_event_is_logged_with_who_and_what_but_no_personal_detail(): void
    {
        $user = $this->user();
        $faculty = Faculty::create(['code' => 'TST', 'name' => 'Test Faculty']);
        Sanctum::actingAs($user);

        app(AuditLogger::class)->log(AuditLogger::APPROVED, $faculty, ['title' => ['from' => 'a', 'to' => 'b']], [
            'revision' => 2,
            'remarks'  => 'Confidential comment about the author',
            'email'    => 'private@example.test',
        ]);

        $line = $this->line('submission.approved');

        $this->assertSame('info', $line->level);
        $this->assertSame([
            'actor_id' => $user->id, 'actor_role' => 'Admin',
            'entity_type' => 'faculty', 'entity_id' => $faculty->id, 'revision' => 2,
        ], $line->context);

        // The full detail is still kept where access is controlled.
        $this->assertSame('Confidential comment about the author', AuditEvent::latest('id')->first()->context['remarks']);
    }

    #[Test]
    public function a_rolled_back_action_is_not_logged_as_if_it_happened(): void
    {
        try {
            DB::transaction(function () {
                app(AuditLogger::class)->log(AuditLogger::APPROVED);
                throw new LogicException('changed my mind');
            });
        } catch (LogicException) {
        }

        $this->assertNull($this->line('submission.approved'));
    }

    #[Test]
    public function a_failed_login_never_puts_the_email_or_password_in_the_log(): void
    {
        $this->postJson('/api/v1/auth/login', ['email' => 'victim@example.test', 'password' => 'hunter2-secret']);

        $this->assertNotNull($this->line('auth.login_failed'));

        $everything = json_encode(array_map(fn ($l) => [$l->message, $l->context], $this->lines));
        $this->assertStringNotContainsString('victim@example.test', $everything);
        $this->assertStringNotContainsString('hunter2-secret', $everything);
    }

    #[Test]
    public function the_reference_shown_to_the_user_matches_the_log(): void
    {
        config(['app.debug' => false]);
        Route::get('api/v1/_test-crash', fn () => throw new LogicException('internal detail'));

        $response = $this->getJson('/api/v1/_test-crash')->assertStatus(500);

        $id = $response->headers->get('X-Request-Id');
        $this->assertNotEmpty($id);
        $response->assertJsonPath('request_id', $id);
        $this->assertStringNotContainsString('internal detail', $response->getContent());
    }

    #[Test]
    public function a_client_cannot_choose_its_own_request_id(): void
    {
        $response = $this->withHeaders(['X-Request-Id' => "forged\nid"])->getJson('/api/v1/auth/me');

        $this->assertStringNotContainsString('forged', (string) $response->headers->get('X-Request-Id'));
        $response->assertJsonMissingPath('request_id');     // a 401 is not our fault
    }

    #[Test]
    public function a_missing_record_does_not_name_our_classes(): void
    {
        Sanctum::actingAs($this->user());

        $body = $this->getJson('/api/v1/research-records/999999')->assertNotFound()->getContent();

        $this->assertStringNotContainsString('Models', $body);
    }
}
