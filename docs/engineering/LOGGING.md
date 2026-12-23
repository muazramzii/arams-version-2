# Logging

ARAMS keeps two separate records. They answer different questions.

| | Audit trail | Application log |
|---|---|---|
| Question | Who did what to this record, and what changed? | What was the system doing when it went wrong? |
| Where | `audit_events` table, shown on the Activity page | stderr in Docker (JSON), `storage/logs` otherwise |
| Kept | Permanently, append-only | As long as the server keeps logs |
| Personal data | Allowed; access is controlled | Never |

## Finding a reported problem

Every response has an `X-Request-Id` header, and a server error shows the same
id to the user as a reference. Every line logged during that request has it too:

```bash
docker compose logs api --no-log-prefix | grep 01KDCF3Z
```

## Events

Named `subject.verb_in_past_tense`. Every audit event also writes one line with
the same name (`submission.approved`, `kpi.assigned`, `auth.login_failed`), after
the database commits, so a rolled-back action never appears. In addition:

| Event | Level | Means |
|---|---|---|
| `kpi.progress_recalculated` | info | An approval changed KPI credit |
| `kpi.target_backfilled` | info | A new target was credited with earlier work |
| `report.failed` | error | A report could not be generated |
| `http.slow` | warning | A request took over a second |
| `config.debug_forced_off` | warning | Production was configured with debug on |

## Adding a line

- Business events: call `AuditLogger::log()`. The log line comes with it.
- Pass ids, codes and counts. Never names, email addresses, remarks, request
  bodies, tokens or passwords.
- `AuditLogger::LOGGABLE_CONTEXT` lists the audit context that may be copied to
  the log. Anything not listed stays in the audit table.
