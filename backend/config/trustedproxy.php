<?php

/*
|--------------------------------------------------------------------------
| Trusted reverse proxies
|--------------------------------------------------------------------------
|
| Behind a reverse proxy every request arrives from the proxy's own address,
| so the per-IP login throttle would lock everyone out together. The client
| address in X-Forwarded-For is believed only when the sender is listed in
| TRUSTED_PROXIES (comma-separated addresses or CIDR ranges).
|
| Left empty this is an empty list, never null: on null the framework trusts
| every sender if the Host header ends in certain hosting domains, and the
| Host header is chosen by the client.
|
| This lives in config, not in bootstrap/app.php, because env() returns null
| there once `php artisan config:cache` has run.
|
*/

return [

    'proxies' => array_values(array_filter(array_map(
        'trim',
        explode(',', (string) env('TRUSTED_PROXIES', ''))
    ))),

];
