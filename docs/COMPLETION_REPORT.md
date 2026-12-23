# ARAMS 2.0: Enterprise Completion Report

23 December 2026. Numbers come from the test runner, the database and GitHub on
that date. PR numbers refer to <https://github.com/muazramzii/arams-version-2>.

## 1. Executive Summary

ARAMS 2.0 now does the whole job it was designed for: lecturers record research,
the faculty's TDPP validates it, approved work counts toward KPI and analytics,
and administrators run the institution's side. It starts with one Docker
command, and five automated checks guard every change.

It is ready for a demonstration and for evaluation by UTHM. **It is not ready
for production.** That needs hosting, backups, monitoring, the migration of the
old data and UTHM's acceptance (section 20).

| Area | Status |
|---|---|
| Core application, three roles, D1 to D6 | COMPLETED |
| UTHM research | COMPLETED, from public sources |
| CI, Docker, branch protection | COMPLETED |
| Security clean-up in the code | COMPLETED |
| Mail password rotation | BLOCKED on the account owner |
| Logging, performance, interface, reports | COMPLETED |
| Migration of ARAMS 1.0 data | BLOCKED on two decisions; rehearsed |
| PDF and Excel reports | NOT IMPLEMENTED |
| Backups, monitoring, single sign-on | FUTURE WORK |

## 2. UTHM Institutional Research Summary

Only public, official pages were read, and no internal data was sent anywhere.
Sources and verification status: `research/UTHM_INSTITUTIONAL_RESEARCH.md`.

## 3. Verified Institutional Findings

- The 12 units in ARAMS match, by name, the units RMC reports on.
- Five unit codes differed. Three are verified and corrected: FAST, FTK, PPD.
  PPB and PPUK are likely but unverified, so CLS and CGSC were left alone.
- UTHM shows about 1,136 academic staff and 21,000 Scopus publications. Speed
  was tested at that size.
- RMC reports KPI monthly. ARAMS holds nearly all of what it reports, except
  citations for each publication and a count of principal investigators.

## 4. Completed CI Improvements

COMPLETED. Dependency caching, lint, frontend tests, secret scan, a guard
against data dumps and `.env` files, migration reversibility with schema checks,
and a full Docker build, start and restart. See `engineering/TESTING_AND_CI.md`.

## 5. Security Improvements

COMPLETED in the code:

- ARAMS 1.0 reads its mail password from the environment, not from a file, and
  checks TLS certificates (PR 22). The old password file and the open mail relay
  were never committed to this repository.
- Cross-origin access is closed by default, sign-in expires after 8 hours, and
  debug mode cannot run in production (PR 24).
- A TDPP sees only what they may judge; drafts do not reach reports (PR 34, 36).
- All packages with published advisories are updated, one of them critical
  (PR 38).

BLOCKED: rotating the mail password (section 18).

## 6. Frontend Testing Results

17 tests pass: navigation by role, dates in Malaysian time, sign-out and expired
sessions, review decisions, and theme colours. Every main flow was also clicked
through by hand; the list is in PR 34 and PR 38.

## 7. Backend Logging Improvements

COMPLETED. Every request has a reference that the user sees when something
fails. Audit events, KPI recalculation, failed reports and slow requests are
logged without names, emails or remarks (PR 28, `engineering/LOGGING.md`).

## 8. Performance Improvements

COMPLETED, measured on 20,906 invented records and 1,105 people:

| Operation | Before | After |
|---|---|---|
| Institution-wide report | 33.8 s, 16,731 queries | 0.4 s, 7 queries |
| Credit an institution-wide KPI target | 4.2 s, 2,106 queries | 0.5 s, 20 queries |

Every list is paged. Ordinary screens answered in under 100 ms, so no cache was
added. Many people at once: NOT TESTED.

## 9. Database Cleanup

COMPLETED. 71 tables, 88 foreign keys. Three tables that nothing reads are kept,
for the reasons in `operations/DEPLOYMENT.md`. Nothing was dropped.

## 10. Frontend Improvements

COMPLETED. Every screen was rebuilt on `frontend/DESIGN.md`, taken from the UTHM
crest and the look of a publication list. The old screens had no colours at all
because of a Tailwind 4 trap. New: editing records, paging, a phone menu,
setting one target for many people, and a question before anything hard to undo.

## 11. Backend Improvements

COMPLETED. KPI reminders at 30, 7 and 1 days with overdue targets marked missed;
one target for up to 200 people; daily clean-up (PR 32). KPI deadlines and
"today" follow Malaysian time (PR 31). All twelve reports hold what their titles
say; six had been the same plain list (PR 36).

## 12. GitHub Contribution Summary

18 pull requests before this report, each with its own branch, merged without squashing. No empty
or padding commits. The exact commit count is in the history itself.

## 13. Commit History

| Period | Work |
|---|---|
| Before PR 2 | Phases 0 to 6, up to `ae5d765` |
| 1 September | CI foundation: `da59380`, `e579013`, `484ceca`, `e9ee0d7` |
| 24 November | Test harness, research, CI guards, mail clean-up: `49553d6` to `3590ea2` |
| 23 December | Security, Docker, logging, speed, KPI, interface, reports, QA: `142d0c3` onward |

## 14. Pull Request Summary

| PR | What |
|---|---|
| 2, 5, 7, 9, 12, 17, 19 | CI: caching, lint, secret scan, migrations, guards |
| 13 | Frontend tests |
| 15 | UTHM research |
| 22 | ARAMS 1.0 mail password and relay |
| 24 | Production configuration |
| 26 | Docker |
| 28 | Logging |
| 31 | Correct results, and speed at UTHM's size |
| 32 | Unit codes and KPI automation |
| 34 | Interface |
| 36 | Report contents |
| 38 | Security updates, final testing, docs |

## 15. Test Results

| Suite | Result |
|---|---|
| Backend | 161 tests, 680 assertions, all pass |
| Frontend | 17 tests, all pass |
| Lint | 0 errors; 8 warnings that affect only live reload in development |
| Docker smoke test | 10 of 10 checks pass |

## 16. CI Status

Every check that existed at the time passed on every pull request merged since
24 November. PR 7 and
PR 9 were merged with a failing secret scan; PR 12 fixed its cause.

## 17. Branch Protection Status

ACTIVE on `main`, administrators included: pull request required, branch up to
date, five checks passed, no force push.

## 18. Outstanding Manual Actions

1. **Replace the Gmail app password** of ARAMS 1.0:
   `security/mail-credential-rotation.md`. Treat the old one as exposed.
2. **Delete `test_mail.php` and `config\mail.php`** from any deployed copy of
   ARAMS 1.0. Do not start its web server before that: the first lets anyone who
   can reach it send mail from the ARAMS account.
3. **Name a TDPP for FAST.** Its 77 lecturers have nobody who can validate.
4. **Name an owner for the 88 records without a date.** They count toward no
   KPI period until someone dates them.
5. Ask UTHM to confirm the codes PPB and PPUK.

## 19. Remaining Technical Debt

- Code style is not enforced (issue 4).
- The KPI controller is long (377 lines).
- No automated test opens the interface in a real browser.
- The sign-in token is in the browser's local storage.
- Profile photos are checked but not re-encoded.
- ARAMS 1.0 still holds the serious defects its audit lists. Only its mail was
  fixed here. Do not put it on a public server.

## 20. Production Readiness Assessment

| Needed | State |
|---|---|
| Correct behaviour, tested | Ready |
| Reproducible build and release | Ready |
| Access control and audit trail | Ready; no outside security test yet |
| Hosting, HTTPS, domain | NOT IMPLEMENTED |
| Backup, and a restore that has been tried | NOT IMPLEMENTED |
| Monitoring and alerts | NOT IMPLEMENTED; logs are ready to be collected |
| Real data migrated | BLOCKED (section 18, items 3 and 4) |
| Personal data approval | Needs UTHM |
| Acceptance by RMC and the faculties | Needs UTHM |

Passing tests do not make it production-ready. The last six rows do.

## 21. Recommended Next Phase

1. Do section 18.
2. Let one faculty try it with invented data, and fix what confuses people.
3. Agree on hosting, then set up HTTPS, backups with a tried restore, and
   monitoring.
4. Commit the ARAMS 1.0 migration.
5. After that: UTHM sign-in, PDF reports, and citations for each publication.
