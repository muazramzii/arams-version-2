import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Button, textLink } from "../../components/Button";
import { Field, Select } from "../../components/Form";
import { Entries, Entry, Page } from "../../components/Page";
import { Pager, useListParams } from "../../components/Pager";
import { Empty, Loaded } from "../../components/States";
import { api } from "../../lib/api";
import { formatMomentDay, formatMomentTime } from "../../lib/format";
import type { Paged } from "../../types/api";
import { useAuth } from "../auth/AuthContext";

type Event = {
  id: number;
  action: string;
  actor: string | null;
  auditable_type: string | null;
  auditable_id: number | null;
  changes: Record<string, unknown> | null;
  created_at: string | null;
};

/** What each recorded action means, as the end of "Someone ...". */
const ACTIONS: Record<string, string> = {
  "submission.submitted": "submitted a record for validation",
  "submission.resubmitted": "submitted a corrected record",
  "submission.withdrawn": "withdrew a submission",
  "submission.claimed": "started a review",
  "submission.released": "put a submission back in the queue",
  "submission.approved": "approved a submission",
  "submission.rejected": "rejected a submission",
  "submission.revision_requested": "returned a submission for changes",
  "submission.superseded": "replaced an approved record",
  "research_record.created": "added a research record",
  "research_record.updated": "edited a research record",
  "research_record.deleted": "deleted a research record",
  "research_record.restored": "restored a research record",
  "grant_project.created": "registered a grant",
  "kpi.target_set": "created a KPI target",
  "kpi.assigned": "gave a researcher a KPI target",
  "kpi.unassigned": "removed a KPI target",
  "report.generated": "generated a report",
  "report.downloaded": "downloaded a report",
  "faculty_leader.appointed": "appointed a TDPP",
  "faculty_leader.ended": "ended a TDPP's appointment",
  "user.role_changed": "changed an account's role",
  "user.activated": "activated an account",
  "user.deactivated": "deactivated an account",
  "staff.faculty_transferred": "moved a researcher to another faculty",
  "staff_profile.updated": "updated a profile",
  "staff_profile.external_ids_updated": "updated researcher identifiers",
  "staff_profile.photo_updated": "changed a profile photo",
  "staff_profile.photo_removed": "removed a profile photo",
  "auth.login": "signed in",
  "auth.login_failed": "failed to sign in",
  "auth.logout": "signed out",
  "auth.password_changed": "changed a password",
  "auth.password_reset": "reset a password",
};

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

export function ActivityPage() {
  const { user } = useAuth();
  const { get, page, set } = useListParams();
  const action = get("action");
  const isAdmin = user?.role === "Admin";

  const query = useQuery({
    queryKey: ["audit-events", action, page],
    queryFn: () => api.get<Paged<Event>>("/audit-events", { action, page }),
    placeholderData: keepPreviousData,
  });

  return (
    <Page
      title="Activity log"
      lead={isAdmin ? "Every recorded action in ARAMS, newest first." : "What you have done in ARAMS, newest first."}
    >
      <div className="flex flex-col gap-6">
        <Field label="Show" optional className="max-w-96 [&_label>span]:sr-only">
          <Select value={action} onChange={(event) => set({ action: event.target.value })}>
            <option value="">Everything</option>
            {Object.entries(ACTIONS).map(([code, text]) => (
              <option key={code} value={code}>
                {capital(text)}
              </option>
            ))}
          </Select>
        </Field>

        <Loaded query={query} loading="Loading the log">
          {({ data: events, meta }) =>
            events.length === 0 ? (
              action ? (
                <Empty
                  title="Nothing of that kind is recorded"
                  action={<Button onClick={() => set({ action: null })}>Show everything</Button>}
                />
              ) : (
                <Empty title="Nothing is recorded yet">What you do from now on will appear here.</Empty>
              )
            ) : (
              <div aria-busy={query.isPlaceholderData} className="border-t-2 border-brand">
                <Entries label="Activity">
                  {events.map((event, index) => {
                    const day = event.created_at ? formatMomentDay(event.created_at) : "Date unknown";
                    const before = events[index - 1]?.created_at;
                    const repeated = before ? formatMomentDay(before) === day : false;

                    return (
                      <Entry key={event.id} margin={<span className={repeated ? "sr-only" : "text-ink"}>{day}</span>}>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-6">
                          <p className="min-w-0 break-words">
                            {isAdmin ? <strong>{event.actor ?? "ARAMS"}</strong> : <strong>You</strong>}{" "}
                            {ACTIONS[event.action] ?? event.action}
                            <Change event={event} />
                          </p>
                          {event.created_at && (
                            <span className="tabular-nums text-ink-3">{formatMomentTime(event.created_at)}</span>
                          )}
                        </div>
                      </Entry>
                    );
                  })}
                </Entries>
                <Pager meta={meta} onPage={(next) => set({ page: String(next) })} />
              </div>
            )
          }
        </Loaded>
      </div>
    </Page>
  );
}

function Change({ event }: { event: Event }) {
  const role = event.changes?.role as { from?: string; to?: string } | undefined;

  if (event.action === "user.role_changed" && role?.from) {
    return (
      <>
        {" "}
        from {role.from} to {role.to}
      </>
    );
  }
  if (event.auditable_type === "Submission" && event.auditable_id) {
    return (
      <>
        {". "}
        <Link to={`/submissions/${event.auditable_id}`} className={textLink}>
          Open it
        </Link>
      </>
    );
  }
  return null;
}
