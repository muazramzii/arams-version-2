<?php

namespace Tests\Feature;

use App\Models\User;
use App\Providers\AppServiceProvider;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use PDOException;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

/**
 * Configuration that must hold in production, not just in the happy path.
 *
 * Each test asserts the observable behaviour (response headers, status codes,
 * the effective config), because earlier defects here survived tests that
 * only looked at status codes.
 */
class ProductionConfigTest extends TestCase
{
    use RefreshDatabase;

    private function preflight(string $origin)
    {
        return $this->withHeaders([
            'Origin'                         => $origin,
            'Access-Control-Request-Method'  => 'POST',
            'Access-Control-Request-Headers' => 'authorization,content-type',
        ])->options('/api/v1/auth/login');
    }

    /**
     * One request as the holder of $token. The sanctum guard caches the user it
     * resolved for the lifetime of the application instance, so within a single
     * test a later request would reuse the first authentication and never
     * re-check the token. A real request is a fresh process; this reproduces that.
     */
    private function me(string $token)
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($token)->getJson('/api/v1/auth/me');
    }

    #[Test]
    public function a_foreign_origin_is_given_no_cors_permission(): void
    {
        $response = $this->preflight('https://evil.example');

        $this->assertNull(
            $response->headers->get('Access-Control-Allow-Origin'),
            'The framework default would answer "*" here.'
        );
    }

    #[Test]
    public function only_an_explicitly_configured_origin_is_allowed(): void
    {
        config(['cors.allowed_origins' => ['https://arams.example']]);

        $this->assertSame(
            'https://arams.example',
            $this->preflight('https://arams.example')->headers->get('Access-Control-Allow-Origin')
        );

        // With one configured origin the CORS library answers with that origin
        // whatever the caller sent; the browser then rejects the mismatch. So the
        // property to assert is that a hostile origin is never echoed or wildcarded.
        $granted = $this->preflight('https://evil.example')->headers->get('Access-Control-Allow-Origin');

        $this->assertNotSame('https://evil.example', $granted);
        $this->assertNotSame('*', $granted);
    }

    #[Test]
    public function cors_never_allows_credentials_or_wildcards(): void
    {
        $this->assertFalse(config('cors.supports_credentials'));
        $this->assertNotContains('*', config('cors.allowed_origins'));
        $this->assertNotContains('*', config('cors.allowed_headers'));
    }

    #[Test]
    public function an_api_token_stops_working_once_it_expires(): void
    {
        $user = User::create([
            'email'     => 'expiry@example.test',
            'password'  => 'secret-password',
            'role'      => 'Lecturer',
            'is_active' => true,
        ]);
        $token = $user->createToken('arams-api')->plainTextToken;
        $lifetime = (int) config('sanctum.expiration');

        $this->assertGreaterThan(0, $lifetime, 'Tokens must not be configured to live forever.');

        $this->me($token)->assertOk();

        $this->travel($lifetime - 1)->minutes();
        $this->me($token)->assertOk();

        $this->travel(2)->minutes();
        $this->me($token)->assertUnauthorized();
    }

    /** A route that fails the way a broken query does: SQL and a host in the message. */
    private function failingDatabaseRoute(): string
    {
        Route::get('api/v1/_test-db-error', function () {
            throw new QueryException(
                'mysql',
                'select secret_column from secret_table',
                [],
                new PDOException('SQLSTATE[HY000] [2002] connection to 10.0.0.5 refused')
            );
        });

        return '/api/v1/_test-db-error';
    }

    #[Test]
    public function production_never_runs_with_debug_even_if_the_environment_file_asks(): void
    {
        $this->app->detectEnvironment(fn () => 'production');
        config(['app.debug' => true]);          // a development .env copied to the server

        (new AppServiceProvider($this->app))->boot();

        $this->assertFalse(config('app.debug'));

        $body = $this->getJson($this->failingDatabaseRoute())->assertStatus(500)->getContent();

        $this->assertStringNotContainsString('SQLSTATE', $body);
        $this->assertStringNotContainsString('secret_column', $body);
        $this->assertStringNotContainsString('10.0.0.5', $body);
    }

    #[Test]
    public function control_debug_outside_production_does_expose_the_message(): void
    {
        // Documents why the guard exists: this is what production would return
        // if it were allowed to keep APP_DEBUG=true.
        $this->app->detectEnvironment(fn () => 'local');
        config(['app.debug' => true]);

        (new AppServiceProvider($this->app))->boot();

        $this->assertTrue(config('app.debug'));
        $this->assertStringContainsString(
            'SQLSTATE',
            $this->getJson($this->failingDatabaseRoute())->getContent()
        );
    }
}
