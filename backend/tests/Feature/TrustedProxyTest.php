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
    private function clientIpSeenVia(string $sender, string $host = 'localhost'): string
    {
        Route::get('/_test-client-ip', fn (Request $request) => $request->ip());

        return $this->withServerVariables(['REMOTE_ADDR' => $sender])
            ->withHeaders(['X-Forwarded-For' => '203.0.113.9'])
            ->get("http://{$host}/_test-client-ip")
            ->getContent();
    }

    #[Test]
    public function by_default_a_forged_address_is_ignored(): void
    {
        config(['trustedproxy.proxies' => []]);

        $this->assertSame('198.51.100.7', $this->clientIpSeenVia('198.51.100.7'));
    }

    #[Test]
    public function a_forged_host_header_does_not_switch_trust_on(): void
    {
        config(['trustedproxy.proxies' => []]);

        $this->assertSame('198.51.100.7', $this->clientIpSeenVia('198.51.100.7', 'x.on-forge.com'));
    }

    #[Test]
    public function the_configured_proxy_may_report_the_real_client(): void
    {
        config(['trustedproxy.proxies' => ['10.0.0.1', '172.16.0.0/12']]);

        $this->assertSame('203.0.113.9', $this->clientIpSeenVia('10.0.0.1'));
        $this->assertSame('203.0.113.9', $this->clientIpSeenVia('172.18.0.4'));
        $this->assertSame('198.51.100.7', $this->clientIpSeenVia('198.51.100.7'));
    }

    #[Test]
    public function the_setting_is_a_list_and_survives_config_caching(): void
    {
        $this->assertIsArray(config('trustedproxy.proxies'), 'null would let a Host header decide.');

        $this->assertStringNotContainsString(
            'env(',
            file_get_contents(base_path('bootstrap/app.php')),
            'env() returns null outside config files once the configuration is cached.'
        );
    }
}
