<?php

/*
|--------------------------------------------------------------------------
| Cross-Origin Resource Sharing
|--------------------------------------------------------------------------
|
| Without this file the framework default applies: every origin, every method,
| every header. Here nothing cross-origin is allowed unless it is listed.
|
| The SPA normally needs no CORS at all: in development the Vite proxy makes
| API calls same-origin, and in production the SPA and API should sit behind
| one reverse proxy on one origin. Set CORS_ALLOWED_ORIGINS only if they are
| deliberately served from different origins, as a comma-separated list of
| exact origins, e.g. "https://arams.example.edu.my".
|
| Authentication is a bearer token in a header, never a cookie, so credentials
| are not supported across origins.
|
*/

return [

    'paths' => ['api/*'],

    'allowed_methods' => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],

    'allowed_origins' => array_values(array_filter(array_map(
        'trim',
        explode(',', (string) env('CORS_ALLOWED_ORIGINS', ''))
    ))),

    'allowed_origins_patterns' => [],

    // The only request headers the SPA sends (see frontend/src/lib/api.ts).
    'allowed_headers' => ['Accept', 'Authorization', 'Content-Type'],

    'exposed_headers' => [],

    'max_age' => 600,

    'supports_credentials' => false,

];
