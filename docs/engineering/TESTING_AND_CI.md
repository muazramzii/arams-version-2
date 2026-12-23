# Testing and CI

## Running the checks

| What | Command | Needs |
|---|---|---|
| Backend tests | `cd backend && php artisan test` | MariaDB, database `arams2_test` |
| The same, faster | `docker compose --profile test up -d --wait db-test`, then `cd backend && DB_PORT=3307 php artisan test` | Docker |
| Frontend tests | `cd frontend && npm test` | Node 22 |
| Type check and build | `cd frontend && npm run build` | Node 22 |
| Lint | `cd frontend && npm run lint` | Node 22 |
| A running stack, from outside | `bash scripts/smoke-test.sh` | The Docker stack |

Tests build their own database and fill it with invented people. Never point
them at a database whose contents matter: they empty it.

## What runs on GitHub

Every push and pull request runs `.github/workflows/ci.yml`. `main` accepts only
pull requests whose branch is up to date and whose five checks have passed.

| Check | Proves |
|---|---|
| Backend tests | The API behaves as specified, on MariaDB 10.4 as UTHM runs it |
| Frontend build | Lint, tests, type check and production build |
| Migration reversibility | The schema builds from empty, rolls back to nothing, and builds again |
| Secret scan | No credentials, data dumps, `.env` files or keys are committed |
| Docker stack | The images build, start, pass the smoke test, and survive a restart |

Actions pinned to a major version and packages in the lockfiles are not updated
by themselves. Run `composer audit` and `npm audit` before a release.

## What to test

- **A rule** (who may do it, when, what is refused): a backend feature test, for
  each role that must be refused as well as the one allowed.
- **A query over many rows**: assert the number of queries, not the time.
- **A screen that decides something**: a frontend test that acts as the user
  does, finding controls by their visible name.
- **A fixed bug**: a test that fails without the fix.

`frontend/src/test/tokens.test.ts` guards one trap in particular. Tailwind 4
ignores a class such as `bg-[--color-brand]` without an error, which once left
the whole interface without colours. Use `bg-brand`.

## Not covered

- Formatting: `vendor/bin/pint` is not enforced
  ([issue 4](https://github.com/muazramzii/arams-version-2/issues/4)).
- Browser tests are done by hand. Nothing automated opens the interface in a
  real browser.
- Speed under many people at once has not been measured. Single requests were
  timed on about 21,000 invented records.
