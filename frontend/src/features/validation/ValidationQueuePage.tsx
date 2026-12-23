import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Entries, Page } from "../../components/Page";
import { Pager, useListParams } from "../../components/Pager";
import { Empty, Loaded } from "../../components/States";
import { Waited, Work } from "../../components/Work";
import { api } from "../../lib/api";
import { daysSince, plural } from "../../lib/format";
import type { Paged, Submission } from "../../types/api";
import { useAuth } from "../auth/AuthContext";

/**
 * Scoped on the server to the faculties this person is appointed to. What is
 * shown here is presentation, not protection.
 */
export function ValidationQueuePage() {
  const { can, user } = useAuth();
  const { page, set } = useListParams();

  const query = useQuery({
    queryKey: ["submissions", "queue", page],
    queryFn: () => api.get<Paged<Submission>>("/submissions/queue", { page }),
    enabled: can.validate,
    placeholderData: keepPreviousData,
  });

  if (!can.validate) {
    return (
      <Page title="Validation">
        <Empty title="Only an appointed TDPP can validate">
          {user?.role === "TDPP"
            ? "You have no current appointment. An administrator can record one, and your faculty's submissions will appear here."
            : "Submissions are validated by the TDPP of the faculty they came from."}
        </Empty>
      </Page>
    );
  }

  return (
    <Page title="Validation" lead="Submissions from your faculty, the longest waiting first.">
      <Loaded query={query} loading="Loading submissions">
        {({ data: submissions, meta }) =>
          submissions.length === 0 ? (
            <Empty title="No submission is waiting">
              You will be notified when a lecturer in your faculty submits a record.
            </Empty>
          ) : (
            <div aria-busy={query.isPlaceholderData}>
              <p role="status" className="border-b-2 border-brand pb-2 text-ink-2">
                {plural(meta.total, "submission")} waiting
              </p>
              <Entries label="Submissions waiting">
                {submissions.map((submission) => (
                  <Work
                    key={submission.id}
                    margin={
                      submission.submitted_at && (
                        <>
                          <span className="sr-only">Waited </span>
                          <Waited days={daysSince(submission.submitted_at)} />
                        </>
                      )
                    }
                    to={`/submissions/${submission.id}`}
                    title={submission.record?.display_title ?? `Submission ${submission.id}`}
                    author={submission.record?.owner?.full_name}
                    type={submission.record?.type ?? null}
                    status={submission.status}
                  >
                    {submission.current_revision > 1 && (
                      <p className="mt-1 text-ink-3">Revision {submission.current_revision}, sent again after changes</p>
                    )}
                  </Work>
                ))}
              </Entries>
              <Pager meta={meta} onPage={(next) => set({ page: String(next) })} />
            </div>
          )
        }
      </Loaded>
    </Page>
  );
}
