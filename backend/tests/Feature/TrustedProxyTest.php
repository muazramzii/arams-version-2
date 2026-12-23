<?php

namespace Tests\Feature;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

/**
 * The login throttle is keyed by client address, so who gets to say what that
 * address is matters: trusting nobody behind a proxy locks everyone out
 * together, and trusting everybody lets an attacker rotate a forged address.
 */
class TrustedProxyTest extends TestCase
{
    private function bootWith(string $trustedProxies): void
    {
        // Read while bootstrap/app.php runs, so it must be set before booting.
        putenv("TRUSTED_PROXIES={$trustedProxies}");
        $this->refreshApplication();

        Route::get('/_test-client-ip', fn (Request $request) => $request->ip());
    }

    protected function tearDown(): void
    {
        putenv('TRUSTED_PROXIES');

        parent::tearDown();
    }

    private function clientIpSeenVia(string $sender): string
    {
        return $this->withServerVariables(['REMOTE_ADDR' => $sender])
            ->withHeaders(['X-Forwarded-For' => '203.0.113.9'])
            ->get('/_test-client-ip')
            ->getContent();
    }

    #[Test]
    public function by_default_a_forged_address_is_ignored(): void
    {
        $this->bootWith('');

        $this->assertSame('198.51.100.7', $this->clientIpSeenVia('198.51.100.7'));
    }

    #[Test]
    public function the_configured_proxy_may_report_the_real_client(): void
    {
        $this->bootWith('10.0.0.1, 172.16.0.0/12');

        $this->assertSame('203.0.113.9', $this->clientIpSeenVia('10.0.0.1'));
        $this->assertSame('203.0.113.9', $this->clientIpSeenVia('172.18.0.4'));
    }

    #[Test]
    public function any_other_sender_is_still_not_believed(): void
    {
        $this->bootWith('10.0.0.1');

        $this->assertSame('198.51.100.7', $this->clientIpSeenVia('198.51.100.7'));
    }
}
