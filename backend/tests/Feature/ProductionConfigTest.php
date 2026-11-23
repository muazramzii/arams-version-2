<?php

namespace Tests\Feature;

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
    private function preflight(string $origin)
    {
        return $this->withHeaders([
            'Origin'                         => $origin,
            'Access-Control-Request-Method'  => 'POST',
            'Access-Control-Request-Headers' => 'authorization,content-type',
        ])->options('/api/v1/auth/login');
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
}
