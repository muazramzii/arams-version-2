# Deployment and environment

ARAMS 2.0 has not been deployed to any UTHM environment. This describes what a
deployment must get right; it does not authorise one.

## Configuration that differs in production

| Variable | Development | Production |
|---|---|---|
| `APP_ENV` | `local` | `production` |
| `APP_DEBUG` | `true` | `false` (the app forces it off in production and logs `config.debug_forced_off` if it was on) |
| `APP_KEY` | generated | generated once, kept secret, backed up; changing it invalidates encrypted data |
| `APP_URL` | localhost | the public HTTPS address |
| `LOG_LEVEL` | `debug` | `info` |
| `DB_*` | local root | a dedicated user with rights on this database only, and a password |
| `SANCTUM_TOKEN_EXPIRATION_MINUTES` | `480` | how long a login lasts; 480 is one working day |
| `CORS_ALLOWED_ORIGINS` | empty | empty when the SPA and API share one origin (recommended) |
| `TRUSTED_PROXIES` | empty | the reverse proxy's address or range; without it, every user behind the proxy shares one login throttle |
| `MAIL_*` | `log` | the real mailer, set on the server only |

Anything prefixed `VITE_` is compiled into the JavaScript that every visitor
downloads. Never put a secret there.

## Release order

1. Back up the database and confirm the backup restores.
2. `php artisan down`
3. Deploy the code; `composer install --no-dev --optimize-autoloader`.
4. `php artisan migrate --force`
5. `php artisan config:cache && php artisan route:cache`
6. Restart PHP-FPM and any queue worker.
7. `php artisan up`, then check `/up`.

To roll back: `php artisan down`, redeploy the previous release, and restore the
backup from step 1. `migrate:rollback` is proven in CI to undo the schema, but it
drops the data in the tables it removes, so it is not a substitute for a backup.

## Daily jobs

Something must run Laravel's scheduler, or KPI reminders are not sent and
expired files are not removed. Docker does this in the `scheduler` service.
Elsewhere, add one cron entry: `* * * * * cd /path/to/backend && php artisan schedule:run`.

| Job | When (Malaysia time) | Does |
|---|---|---|
| `arams:kpi-deadlines` | 08:00 | Reminds at 30, 7 and 1 days; marks overdue targets missed |
| `arams:clean-up` | 02:30 | Removes expired report files, expired tokens, old failed sign-ins |

## Known limitations

- The API token is kept in the browser's `localStorage`, so a cross-site
  scripting flaw could read it. Expiry limits the damage; it does not remove it.
- Security headers (HSTS, CSP) belong on the web server in front of the app.
- Credentials used by ARAMS 1.0 mail still need rotating by their owner: see
  `docs/security/mail-credential-rotation.md`.
- Reports are CSV files. PDF and Excel are not built.
- Three tables exist but nothing reads them: `analytics_faculty_period`,
  `analytics_staff_period` and `benchmark_cohorts`. They are kept on purpose.
  The first two are for stored totals, worth filling only if live analytics
  become too slow (the slowest report takes under a second on 21,000 records).
  The third is for setting the D5 cohort size for each benchmark.
- Backups, monitoring and restoring from a backup are not set up. They depend on
  where UTHM hosts the system.
- Uploaded photos are not re-encoded, for the reason given in the README.
