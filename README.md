# ARAMS 2.0

**Academic Research Analytics and Monitoring System** — Universiti Tun Hussein Onn Malaysia (UTHM)

A rebuild of ARAMS, the centralised platform that tracks lecturer research output (publications, grants, H-Index, intellectual property, research income, awards), routes it through faculty-level validation, and reports on institutional research performance.

> Final Year Project — Muaz Ramzi, supervised by Dr Shuhaida binti Ismail

---

## Status

Database, API and the core web application are built and verified end to end.

| Phase | Scope | State |
|---|---|---|
| 0 | Discovery — inspect existing code, schema, and real data | ✅ Complete |
| 1 | System audit — strengths, defects, technical debt | ✅ Complete |
| 2 | Data architecture — domain model, ERD, tables, constraints | ✅ Complete, under review |
| 3 | Database implementation — migrations, models, seeders | ✅ Complete and verified |
| 4a | Backend — auth, roles, policies, audit | ✅ Complete and verified |
| 4b | Backend — research records, submissions, validation | ✅ Complete and verified |
| 4c | Backend — KPI engine and endpoints | ✅ Complete and verified |
| 4d | Backend — analytics, reports, notifications, audit | ✅ Complete (reports are CSV) |
| 5 | Frontend — React app for Lecturer, TDPP, Admin | ✅ Complete; rebuilt on one design direction |
| 6 | Integration — React ↔ API ↔ MySQL | ✅ Verified in the running app |
| — | ARAMS 1.0 data migration | ⚙️ Rehearsed against real data; awaiting two decisions |
| 7–8 | CI, Docker, hardening, logging, performance, QA | ✅ Complete; see what remains in [Deployment](docs/operations/DEPLOYMENT.md#known-limitations) |

## Documentation

The two HTML documents are self-contained: open them in a browser.

| Document | Contents |
|---|---|
| [`docs/phase0-1-system-audit.html`](docs/phase0-1-system-audit.html) | Audit of ARAMS 1.0: architecture, modules, roles, workflow, schema and real-data assessment, ranked technical debt, and the proposed 2.0 blueprint |
| [`docs/phase2-data-architecture.html`](docs/phase2-data-architecture.html) | Full data architecture: domain model, entity model, ERDs, table specifications, keys, constraints, indexes, normalization, soft-delete strategy, and migration mapping |
| [`docs/COMPLETION_REPORT.md`](docs/COMPLETION_REPORT.md) | What is done, what is blocked, and what production still needs |
| [`docs/research/UTHM_INSTITUTIONAL_RESEARCH.md`](docs/research/UTHM_INSTITUTIONAL_RESEARCH.md) | What official UTHM sources say, and what is still unverified |
| [`docs/engineering/TESTING_AND_CI.md`](docs/engineering/TESTING_AND_CI.md) | How to run the checks, and what CI proves |
| [`docs/engineering/LOGGING.md`](docs/engineering/LOGGING.md) | What is logged, and what must not be |
| [`docs/operations/DEPLOYMENT.md`](docs/operations/DEPLOYMENT.md) | Production settings, release order, daily jobs, known limitations |
| [`docs/security/mail-credential-rotation.md`](docs/security/mail-credential-rotation.md) | Replacing the ARAMS 1.0 mail password |
| [`frontend/DESIGN.md`](frontend/DESIGN.md) | The design direction every screen follows |

Every figure in the two HTML documents was derived by querying the actual production dump, not estimated.

## Repository layout

```
.
├── arams-main/                     ARAMS 1.0 — the existing PHP/MySQL system
│   ├── pages/                      live portals (admin · tdpp · lecturer)
│   ├── api/                        AJAX endpoints
│   ├── includes/                   shared header, auth, mailer, KPI engine
│   ├── config/                     database configuration
│   ├── assets/                     CSS, JS, images
│   └── admin/ lecturer/ grant/ …   abandoned first generation (see audit)
│
├── backend/                        ARAMS 2.0 — Laravel 12 API
│   ├── app/Models/                 34 Eloquent models + 19 reference models
│   ├── app/Enums/                  11 backed enums
│   ├── app/Http/Controllers/Api/V1 auth · research · submissions · KPI
│   │                                analytics · reports · notifications · audit
│   ├── app/Policies/               6 policies — where D1 is enforced
│   ├── app/Services/               workflow · KPI · analytics · reporting
│   │                                notifications · audit · attribution
│   ├── database/migrations/        18 migrations — 71 tables
│   ├── database/seeders/           reference data and initial data
│   └── tests/Feature/              constraints · role boundaries · lifecycle
│
├── frontend/                       ARAMS 2.0 — React 19 + TypeScript + Vite
│   ├── DESIGN.md                   the design direction
│   ├── src/features/               auth · home · research · submissions
│   │                                validation · kpi · analytics · reports
│   │                                activity · notifications · admin · profile
│   ├── src/components/             shared parts: forms, dialogs, lists, charts
│   └── src/lib/api.ts              typed client with the shared error envelope
│
├── database/
│   └── arams_uthm_schema.sql       ARAMS 1.0 structure only — no data
│
├── compose.yaml                    the whole system: web, API, database, scheduler
├── .github/workflows/ci.yml        five checks on every pull request
│
└── docs/                           audit, architecture, research, operations
```

## Running everything with Docker

```bash
docker compose up --build
```

Then open <http://localhost:8080>. The first start creates the database,
migrates it, and adds the demo accounts listed below. Nothing else needs to be
installed. `docker compose down` stops it and keeps the data;
`docker compose down -v` deletes the database as well.

| Role | Email | Password |
|---|---|---|
| Lecturer | `lecturer@uthm.edu.my` | `arams-local-dev-only` |
| TDPP | `tdpp@uthm.edu.my` | `arams-local-dev-only` |
| Admin | `admin@uthm.edu.my` | `arams-local-dev-only` |

These are fictional people, and the seeder refuses to run in production. Set
`WEB_PORT`, `DB_PASSWORD` or `APP_KEY` in a root `.env` to override the
defaults. `scripts/smoke-test.sh` checks a running stack from the outside.

For a fast test run, use the in-memory database:

```bash
docker compose --profile test up -d --wait db-test
cd backend && DB_PORT=3307 php artisan test
```

## Running the backend

Without Docker: PHP 8.2+, Composer, and MariaDB 10.4+.

```bash
cd backend
composer install
cp .env.example .env && php artisan key:generate
php artisan migrate --seed
```

The schema is verified against MariaDB 10.4 in strict mode. `php artisan test`
runs the constraint suite, which asserts that each locked decision is enforced
by the database rather than by convention.

| | Verified |
|---|---|
| Tables | 71 |
| Foreign keys | 88 |
| Unique constraints | 55 |
| Check constraints | 26 |
| Indexes | 251 |
| API routes (`/api/v1`) | 67 |
| Tests | 161 passing (680 assertions) |

## Running the frontend

```bash
cd frontend
npm install
npm run dev
```

Vite proxies `/api` to `http://127.0.0.1:8000`, so run `php artisan serve` in
`backend/` alongside it. For local accounts:

```bash
php artisan db:seed --class=DevelopmentSeeder
```

That creates a lecturer, a second lecturer, two TDPPs (one appointed to FSKTM,
one to FKEE), and an admin, plus records in every workflow state. The seeder
refuses to run in production and its password is printed to the console rather
than into the UI — ARAMS 1.0 printed three working logins on its own login page.

### What the tests prove

Each one reproduces a defect measured in the real ARAMS 1.0 data and asserts
that ARAMS 2.0 refuses it:

- **`SchemaConstraintTest`** — two submissions on one record, an undeclared
  missing effective date, a duplicate grant claim, conflicting H-Index
  readings, an incoherent KPI scope, rewriting validation history.
- **`RoleBoundaryTest`** — Admin cannot approve (D1), a TDPP cannot approve
  outside their faculty or without a current appointment, nobody reviews their
  own work, a lecturer cannot read a colleague's record by changing the id in
  the URL, and submission is refused where no TDPP is appointed.
- **`SubmissionLifecycleTest`** — draft → submit → revision requested →
  resubmit → approve, with both decisions preserved; credit lands in the
  period of the publication year rather than the approval date (D4); progress
  falls again when a record is deleted.
- **`AdminAppointmentTest`** — appointing a TDPP unblocks a faculty that
  could not validate, *without* giving Admin any validation power; only a
  TDPP-role holder can be appointed; ending the last appointment alerts Admin;
  removing the TDPP role ends that person's appointments; deactivating a user
  revokes their tokens; an Admin cannot demote or deactivate themselves.
- **`GrantParticipationTest`** — a grant code cannot be registered twice; two
  lecturers share one project so its value is counted once; one lecturer cannot
  claim the same grant twice; a grant with no start date is flagged before the
  lecturer commits; and a database constraint violation never returns SQL, the
  database name, or the host to the client.
- **`ProfileUploadTest`** — the ARAMS 1.0 remote-code-execution payload
  (`shell.php` sent as `image/jpeg`) is refused, along with `.phtml`, `.svg`,
  `.html`, and the `shell.jpg.php` double extension; a real image is stored
  outside the web root under a generated name and served with an explicit
  Content-Type and `nosniff`; `staff_no` and faculty cannot be changed through
  the profile; and two researchers cannot claim the same ORCID.
- **`KpiAssignmentTest`** — a TDPP sees and can assign to only their own
  faculty; a TDPP with no appointment sees nobody; assigning a 2026 target
  immediately credits work already published in 2026 but not 2025 (D4); a
  Scopus criterion matches a paper indexed in both Scopus and WoS; and
  reassigning the same measure updates the target instead of duplicating it.
- **`AnalyticsReportingTest`** — analytics scope derived from the token, not
  the request; the breakdown dimension is whitelisted so no column name comes
  from the client; D5 benchmarks suppress the median until enough faculties
  report; a new submission notifies the serving TDPP and *not* Admin; reports
  are scoped at generation and bind that scope into the artifact.
- **`ReportContentsTest`** — each of the twelve reports holds what its title
  promises: the latest H-Index rather than the highest, the records behind a
  KPI result, how long each submission has waited; drafts never leave their
  author, and nobody can report on a researcher outside their scope.

## Database

`database/arams_uthm_schema.sql` contains **structure only**: 20 tables, 4 views, all indexes and foreign keys, with every `INSERT` removed.

The populated dump holds real staff names, `@uthm.edu.my` addresses, phone numbers and bcrypt password hashes for around 100 people. **It is deliberately excluded from this repository** and is gitignored. Obtain it separately if you need it, and do not commit it.

## Locked design decisions

These were approved before Phase 2 and are not to be reopened without the project owner's agreement.

| | Decision |
|---|---|
| **D1** | **TDPP alone validates** research submissions. Admin has no validation authority and no fallback. |
| **D2** | **H-Index is an institution-maintained metric snapshot**, outside the submission and validation workflow. |
| **D3** | **One submission = exactly one research record.** No bundling. |
| **D4** | **KPI credit follows the record's own effective date**, not its approval date. |
| **D5** | **TDPP sees their own faculty in full**, plus anonymised institutional benchmarking only. |
| **D6** | **Research Projects and Postgraduate Supervision are out of scope**, but the architecture must remain extensible to them. |

Roles are exactly three: **Lecturer**, **TDPP**, **Admin**. TNCPI is not an application role.

## Migrating ARAMS 1.0

```bash
php artisan arams:migrate-legacy              # rehearse, change nothing
php artisan arams:migrate-legacy --commit     # write it
```

Reads from the `legacy` connection (`LEGACY_DB_*` in `.env`) and writes to the
default one. It runs inside a transaction that is **rolled back unless
`--commit`**, so a rehearsal exercises every insert and constraint for real and
then leaves nothing behind.

Latest rehearsal against the real UTHM data:

| | |
|---|---|
| Records created from 278 parent rows | 257 |
| Bundled submissions split (D3) | 67 |
| Records with no effective date (D4) | 88 |
| Approvals with no recorded approver | 134 |
| Grant rows merged into shared projects | 12 |
| Repeat claims by the same lecturer, dropped | 11 |
| **Grant value that was triple-counted** | **RM 420,000** |
| H-Index snapshots moved out of the workflow (D2) | 86 |
| Shell accounts archived | 77 |
| Faculty transfers replayed | 4 |

Every normalisation decision is written to `legacy_value_map`, and each run is
logged to `legacy_migration_runs`, so two rehearsals can be compared and the
data cleaning is reviewable after the fact.

## Open questions

The schema accommodates both of these, so Phase 3 was not blocked. They block
**committing** the ARAMS 1.0 migration, which the rehearsal has now quantified.

1. **FAST (FKAAS in ARAMS 1.0) has 77 lecturers and no TDPP appointment.** Under D1 their submissions
   have no validator. The rehearsal confirms it is the only faculty in this
   state. **The remedy now exists in the product**: Administration
   flags it and appoints a TDPP, which is verified to unblock
   submission without granting Admin any validation power. Still needs someone
   named before those 77 accounts are activated.
2. **88 records have no effective date** (70 of 71 grants, all 18 IP records).
   They migrate with `effective_date_precision = 'UNKNOWN'`: counted in totals,
   excluded from period-scoped KPI, surfaced on an Admin backfill worklist.
   The rehearsal confirms the count is exactly 88. Needs an owner for the
   backfill.

Three further questions — grant deduplication, the 77 inactive accounts, and the
benchmark suppression threshold — shape the migration but not the schema. All
five are detailed at the end of the Phase 2 document.

## Upload handling

Profile photos are the one place ARAMS 2.0 accepts a file, and ARAMS 1.0's
handling of them was the worst defect in the audit — it took the extension
from the uploaded filename, trusted the client's `Content-Type`, and wrote the
result into a directory Apache served.

Four defences replace that:

1. The extension is whitelisted, never read from the filename.
2. The real MIME type is read from the file's own bytes and must match.
3. `getimagesize()` must parse it as an image of sane dimensions.
4. It is stored on the private disk under a generated name, outside the web
   root, and served back through a controller with a fixed `Content-Type` and
   `X-Content-Type-Options: nosniff`.

**Known residual:** this machine has no `ext-gd`, so uploads are not
re-encoded. A polyglot — a valid image carrying an embedded payload — could
still be stored. It cannot execute, because nothing interprets it and it never
sits in a served directory. Installing `ext-gd` and re-encoding on upload would
close that last gap.

## Security notice for ARAMS 1.0

The audit found defects in the existing system that need attention independently of this rebuild. The three most urgent, in full detail in the audit document:

- The profile-photo upload accepts an unvalidated file extension and a client-supplied MIME type, writing into a web-served directory — **remote code execution**.
- 24 of 25 portal pages perform no server-side role check, so any authenticated user can reach Admin and TDPP pages by URL.
- The abandoned first-generation tree is still reachable and contains SQL injection and plaintext password comparison. It should be deleted.

The SMTP credential in `arams-main/config/mail.php` is gitignored and is **not** in this repository, but it should be rotated regardless.

## Target stack

**Backend** Laravel · PHP 8.2+ · MySQL 8 (strict mode) · Sanctum
**Frontend** React 18 · TypeScript · Vite · Tailwind · shadcn/ui · TanStack Query · React Hook Form + Zod · Recharts

```
React SPA  →  REST API (/api/v1)  →  Laravel  →  MySQL
```

## Licence

Academic project — not licensed for redistribution.
