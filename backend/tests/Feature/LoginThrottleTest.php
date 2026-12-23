<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

/**
 * Everyone on campus arrives from the same few addresses, so throttling must
 * stop guessing without letting one person's mistakes lock out the rest.
 */
class LoginThrottleTest extends TestCase
{
    use RefreshDatabase;

    private const PASSWORD = 'correct-horse-battery';

    private function account(string $email): string
    {
        User::create(['email' => $email, 'password' => self::PASSWORD, 'role' => 'Lecturer', 'is_active' => true]);

        return $email;
    }

    private function login(string $email, string $password = self::PASSWORD)
    {
        // Each login is a stranger: without this the first one stays signed in
        // for the rest of the test and is throttled by user, not by address.
        $this->app['auth']->forgetGuards();

        return $this->postJson('/api/v1/auth/login', ['email' => $email, 'password' => $password]);
    }

    #[Test]
    public function a_busy_campus_can_log_in_from_one_address(): void
    {
        foreach (range(1, 12) as $i) {
            $this->login($this->account("lecturer{$i}@example.test"))->assertOk();
        }
    }

    #[Test]
    public function one_persons_failures_do_not_lock_out_a_colleague(): void
    {
        $this->account('forgetful@example.test');
        $colleague = $this->account('colleague@example.test');

        foreach (range(1, 5) as $_) {
            $this->login('forgetful@example.test', 'wrong')->assertUnprocessable();
        }

        // Locked now, even with the right password.
        $this->login('forgetful@example.test')
            ->assertUnprocessable()
            ->assertJsonPath('errors.email.0', 'Too many failed attempts. Try again in about 15 minutes.');

        $this->login($colleague)->assertOk();
    }

    #[Test]
    public function logging_in_to_your_own_account_does_not_reset_guesses_at_another(): void
    {
        $this->account('victim@example.test');
        $attacker = $this->account('attacker@example.test');

        foreach (range(1, 5) as $i) {
            $this->login('victim@example.test', "guess-{$i}");
        }
        $this->login($attacker)->assertOk();

        $this->login('victim@example.test')->assertUnprocessable();
    }

    #[Test]
    public function one_address_cannot_try_a_password_against_many_accounts(): void
    {
        foreach (range(1, 50) as $i) {
            $this->login("someone{$i}@example.test", 'Password123');
        }

        $this->login($this->account('real@example.test'))->assertUnprocessable();
    }

    #[Test]
    public function the_lock_lifts_after_the_window(): void
    {
        $email = $this->account('patient@example.test');
        foreach (range(1, 5) as $_) {
            $this->login($email, 'wrong');
        }

        $this->travel(16)->minutes();

        $this->login($email)->assertOk();
    }
}
