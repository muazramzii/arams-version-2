<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Gives every request an id that appears on each log line it causes, in the
 * response header, and in the error a user sees — so "it failed, reference
 * 01KD…" leads straight to what happened.
 *
 * The id is always generated here. Accepting one from the client would let it
 * write whatever it liked into the logs.
 */
class RequestContext
{
    public const HEADER = 'X-Request-Id';

    private const SLOW_MS = 1000;

    public function handle(Request $request, Closure $next): Response
    {
        $id = (string) Str::ulid();
        Context::add('request_id', $id);

        $startedAt = hrtime(true);
        $response = $next($request);
        $elapsedMs = (int) ((hrtime(true) - $startedAt) / 1_000_000);

        $response->headers->set(self::HEADER, $id);

        if ($elapsedMs >= self::SLOW_MS) {
            Log::warning('http.slow', [
                'method'      => $request->method(),
                // The pattern, not the URL: query strings can hold search terms.
                'route'       => $request->route()?->uri() ?? $request->path(),
                'status'      => $response->getStatusCode(),
                'duration_ms' => $elapsedMs,
            ]);
        }

        return $response;
    }
}
