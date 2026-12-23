import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, ButtonLink, textLink } from "../../components/Button";
import { ConfirmDialog } from "../../components/Dialog";
import { Field, FormError, Textarea } from "../../components/Form";
import { Entries, Entry, Facts, Page, Section } from "../../components/Page";
import { LoadError, Loading, Notice } from "../../components/States";
import { Status } from "../../components/Status";
import { api } from "../../lib/api";
import { formatMomentDay, formatWorkDate, typeLabel } from "../../lib/format";
import type { Envelope, RecordDetail, Submission, Transition } from "../../types/api";
import { useAuth } from "../auth/AuthContext";

type Action = {
  key: string;
  path: string;
  label: string;
  /** What the page says once it is done. */
  done: string;
  variant?: "primary" | "secondary" | "quiet" | "danger";
  /** Present when the action needs a second look, or a reason, before it is sent. */
  confirm?: { title: string; body: ReactNode; working: string; remarks?: "required" | "optional" };
  leaves?: boolean;
};

/** The usual decision first, the ones that undo or end something last. */
const ORDER = ["submit", "claim", "approve", "revise", "reject", "release", "withdraw"];

/** Every move the server may offer, and how this page carries it out. */
function describe({ from_status: from, to_status: to }: Transition): Action | null {
  switch (to) {
    case "SUBMITTED":
      return from === "UNDER_REVIEW"
        ? {
            key: "release",
            path: "release",
            label: "Put it back",
            variant: "quiet",
            done: "The submission is back in the queue, in its old place.",
          }
        : {
            key: "submit",
            path: "submit",
            label: from === "DRAFT" ? "Submit for validation" : "Send it back for validation",
            done: "Submitted. You will be notified when your TDPP decides.",
            variant: "primary",
          };
    case "UNDER_REVIEW":
      return {
        key: "claim",
        path: "claim",
        label: "Start the review",
        done: "You are reviewing this submission.",
        variant: "primary",
      };
    case "APPROVED":
      return {
        key: "approve",
        path: "approve",
        label: "Approve",
        done: "Approved. The author has been notified.",
        variant: "primary",
        leaves: true,
        confirm: {
          title: "Approve this record?",
          body: "It will count in the faculty's analytics, KPI and reports from now on.",
          working: "Approving",
          remarks: "optional",
        },
      };
    case "REVISION_REQUESTED":
      return {
        key: "revise",
        path: "request-revision",
        label: "Return for changes",
        done: "Returned. The author has been notified.",
        leaves: true,
        confirm: {
          title: "Return this record for changes?",
          body: "The author can correct it and submit it again.",
          working: "Returning",
          remarks: "required",
        },
      };
    case "REJECTED":
      return {
        key: "reject",
        path: "reject",
        label: "Reject",
        done: "Rejected. The author has been notified.",
        variant: "danger",
        leaves: true,
        confirm: {
          title: "Reject this record?",
          body: "Rejection is final: the author cannot correct this record or submit it again. If it only needs a correction, return it for changes instead.",
          working: "Rejecting",
          remarks: "required",
        },
      };
    case "WITHDRAWN":
      // A draft is deleted outright instead; see the Delete button.
      return from === "DRAFT"
        ? null
        : {
            key: "withdraw",
            path: "withdraw",
            label: "Withdraw",
            done: "Withdrawn. It will not be validated.",
            confirm: {
              title: "Withdraw this submission?",
              body: "It will not be validated, and it cannot be submitted again. You would have to add the work as a new record.",
              working: "Withdrawing",
            },
          };
    default:
      return null;
  }
}

export function SubmissionDetailPage() {
  const { id } = useParams<{ id: string }>();

  const submission = useQuery({
    queryKey: ["submissions", "one", id],
    queryFn: () => api.get<Envelope<Submission>>(`/submissions/${id}`),
  });
  const transitions = useQuery({
    queryKey: ["submissions", "one", id, "transitions"],
    queryFn: () => api.get<Envelope<Transition[]>>(`/submissions/${id}/transitions`),
  });
  const recordId = submission.data?.data.record?.id;
  const record = useQuery({
    queryKey: ["research-records", "one", recordId],
    queryFn: () => api.get<Envelope<RecordDetail>>(`/research-records/${recordId}`),
    enabled: recordId !== undefined,
  });

  const failed = [submission, transitions, record].find((query) => query.isError);

  if (failed) {
    return (
      <Page title="Research record">
        <LoadError error={failed.error} onRetry={() => failed.refetch()} />
      </Page>
    );
  }
  if (!submission.data || !transitions.data || !record.data) {
    return (
      <Page title="Research record">
        <Loading label="Loading the record" />
      </Page>
    );
  }

  return (
    <Detail
      key={id}
      submission={submission.data.data}
      record={record.data.data}
      transitions={transitions.data.data}
    />
  );
}

function Detail({
  submission,
  record,
  transitions,
}: {
  submission: Submission;
  record: RecordDetail;
  transitions: Transition[];
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<Action | "delete" | null>(null);
  const [remarks, setRemarks] = useState("");

  const isOwner = record.owner?.id !== undefined && record.owner.id === user?.staff?.id;
  const reviewing = transitions.some((transition) => transition.to_status === "APPROVED");
  const isDraft = submission.status === "DRAFT";

  function finished(flash: string, to?: string) {
    // Everything that lists or counts this record is now out of date. On the way
    // out, this page must not load its own record again: it may be deleted.
    const isThisPage = (key: readonly unknown[]) => Boolean(to) && key[1] === "one";
    void queryClient.invalidateQueries({ predicate: ({ queryKey }) => !isThisPage(queryKey) });
    void queryClient.invalidateQueries({ predicate: ({ queryKey }) => isThisPage(queryKey), refetchType: "none" });
    setAsking(null);
    setRemarks("");
    navigate(to ?? `/submissions/${submission.id}`, { replace: !to, state: { flash } });
  }

  const act = useMutation({
    mutationFn: (action: Action) =>
      api.post(`/submissions/${submission.id}/${action.path}`, remarks.trim() ? { remarks: remarks.trim() } : undefined),
    onSuccess: (_, action) => finished(action.done, action.leaves ? "/validation" : undefined),
  });

  const remove = useMutation({
    mutationFn: () =>
      api.delete(`/research-records/${record.id}`, {
        reason: isDraft && isOwner ? "Draft deleted by its owner" : remarks.trim(),
      }),
    onSuccess: () => finished(isDraft ? "The draft was deleted." : "The record was deleted.", "/research"),
  });

  const actions = transitions
    .map(describe)
    .filter((action) => action !== null)
    .sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  const date = formatWorkDate(record.effective_date, record.effective_date_precision);
  const latest = submission.reviews?.at(-1);

  function start(action: Action) {
    act.reset();
    if (action.confirm) setAsking(action);
    else act.mutate(action);
  }

  function close() {
    setAsking(null);
    setRemarks("");
  }

  return (
    <Page
      title={record.display_title}
      lead={
        <span className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <span>{[record.owner?.full_name, typeLabel(record.type), date].filter(Boolean).join(", ")}</span>
          <Status status={submission.status} />
        </span>
      }
      back={
        reviewing || (user?.role === "TDPP" && !isOwner)
          ? { to: "/validation", label: "validation" }
          : { to: isOwner ? "/research" : "/research?view=all", label: "the list" }
      }
    >
      <section aria-label="What happens next" className="flex flex-col gap-4 rounded-ctl bg-mist p-5 md:p-7">
        <div className="max-w-prose text-lg">
          <NextStep submission={submission} record={record} isOwner={isOwner} reviewing={reviewing} />
        </div>
        {latest?.remarks && ["REVISION_REQUESTED", "REJECTED"].includes(submission.status) && (
          <blockquote className="max-w-prose border-y border-rule bg-white px-4 py-3">
            <p>{latest.remarks}</p>
            <footer className="mt-1 text-ink-3">{latest.reviewer?.name ?? "Reviewer not recorded"}</footer>
          </blockquote>
        )}
        <FormError error={asking ? null : act.error} />
        {(actions.length > 0 || record.may.edit || record.may.delete) && (
          <div className="flex flex-wrap gap-3">
            {actions.map((action) => (
              <Button key={action.key} variant={action.variant} disabled={act.isPending} onClick={() => start(action)}>
                {action.label}
              </Button>
            ))}
            {record.may.edit && <ButtonLink to={`/research/${record.id}/edit`}>Edit</ButtonLink>}
            {record.may.delete && (
              <Button variant={isDraft ? "quiet" : "danger"} onClick={() => setAsking("delete")}>
                {isDraft ? "Delete the draft" : "Delete the record"}
              </Button>
            )}
          </div>
        )}
      </section>

      {record.needs_date_backfill && (
        <Notice>
          This record has no date, so it cannot count toward a KPI period.
          {record.may.edit ? " Edit it to add one." : " It still counts in totals."}
        </Notice>
      )}

      <Section title="Particulars">
        <div className="pt-2">
          <Facts
            items={[
              ...record.facts.map((fact) => ({
                label: fact.label,
                value: fact.href ? (
                  <a href={fact.href} target="_blank" rel="noreferrer" className={textLink}>
                    {fact.value}
                  </a>
                ) : (
                  fact.value
                ),
              })),
              { label: "Credited to", value: record.attributed_faculty ?? "Decided when it is approved" },
            ]}
          />
        </div>
      </Section>

      <Section title="History">
        <History submission={submission} />
      </Section>

      {asking && asking !== "delete" && asking.confirm && (
        <ConfirmDialog
          title={asking.confirm.title}
          confirm={asking.label}
          working={asking.confirm.working}
          danger={asking.variant === "danger"}
          pending={act.isPending}
          error={act.error}
          onClose={close}
          onConfirm={() => act.mutate(asking)}
        >
          <p>{asking.confirm.body}</p>
          {asking.confirm.remarks && (
            <Field
              label={asking.confirm.remarks === "required" ? "What should the author know?" : "Remarks"}
              optional={asking.confirm.remarks === "optional"}
              className="text-ink"
            >
              <Textarea minLength={3} maxLength={2000} value={remarks} onChange={(event) => setRemarks(event.target.value)} />
            </Field>
          )}
        </ConfirmDialog>
      )}

      {asking === "delete" && (
        <ConfirmDialog
          title={isDraft ? "Delete this draft?" : "Delete this record?"}
          confirm={isDraft ? "Delete the draft" : "Delete the record"}
          working="Deleting"
          danger
          pending={remove.isPending}
          error={remove.error}
          onClose={close}
          onConfirm={() => remove.mutate()}
        >
          {isDraft && isOwner ? (
            <p>You will lose what you entered. It was never submitted, so nothing else changes.</p>
          ) : (
            <>
              <p>It will leave every list and total, and any KPI credit it gave will be taken back. The deletion is logged.</p>
              <Field label="Reason" className="text-ink">
                <Textarea minLength={3} maxLength={255} value={remarks} onChange={(event) => setRemarks(event.target.value)} />
              </Field>
            </>
          )}
        </ConfirmDialog>
      )}
    </Page>
  );
}

function NextStep({
  submission,
  record,
  isOwner,
  reviewing,
}: {
  submission: Submission;
  record: RecordDetail;
  isOwner: boolean;
  reviewing: boolean;
}) {
  const sent = submission.submitted_at && formatMomentDay(submission.submitted_at);
  const decided = submission.decided_at && formatMomentDay(submission.decided_at);

  switch (submission.status) {
    case "DRAFT":
      return isOwner ? (
        <>This draft has not been sent to anyone. Check the particulars, then submit it to your TDPP.</>
      ) : (
        <>The author has not submitted this yet.</>
      );
    case "SUBMITTED":
      return isOwner ? (
        <>Sent on {sent}. Your faculty's TDPP has not started the review.</>
      ) : (
        <>Sent on {sent}. Start the review to let other reviewers know you have it.</>
      );
    case "UNDER_REVIEW":
      return reviewing ? (
        <>Check the particulars below against the work itself, then decide.</>
      ) : (
        <>Your faculty's TDPP is reviewing this. It was sent on {sent}.</>
      );
    case "APPROVED":
      return (
        <>
          Approved{decided && ` on ${decided}`}
          {record.attributed_faculty && ` and credited to ${record.attributed_faculty}`}. It counts in analytics, KPI and
          reports.
        </>
      );
    case "REVISION_REQUESTED":
      return isOwner ? (
        <>Your TDPP asked for changes{decided && ` on ${decided}`}. Edit the record, then send it back.</>
      ) : (
        <>Returned to the author for changes{decided && ` on ${decided}`}.</>
      );
    case "REJECTED":
      return <>Rejected{decided && ` on ${decided}`}. This decision is final, and the record does not count.</>;
    case "WITHDRAWN":
      return <>The author withdrew this. It does not count.</>;
    case "SUPERSEDED":
      return <>A corrected record has replaced this one. It no longer counts.</>;
  }
}

const DECISION = {
  APPROVED: "Approved",
  REJECTED: "Rejected",
  REVISION_REQUESTED: "Returned for changes",
} as const;

function History({ submission }: { submission: Submission }) {
  const reviews = [...(submission.reviews ?? [])].reverse();
  const sent = submission.first_submitted_at;

  if (reviews.length === 0 && !sent) {
    return <p className="py-5 text-ink-2">It has not been submitted, so there is nothing here yet.</p>;
  }

  return (
    <Entries>
      {reviews.map((review) => (
        <Entry key={review.id} margin={review.decided_at ? formatMomentDay(review.decided_at) : "Date unknown"}>
          <p>
            <strong>{DECISION[review.decision]}</strong>{" "}
            {review.reviewer_unknown ? (
              <span className="text-ink-2">by a reviewer ARAMS 1.0 did not record</span>
            ) : (
              <>by {review.reviewer?.name}</>
            )}
            {submission.current_revision > 1 && <span className="text-ink-3">, revision {review.revision_no}</span>}
          </p>
          {review.remarks && <p className="mt-1 max-w-prose text-ink-2">“{review.remarks}”</p>}
        </Entry>
      ))}
      {sent && (
        <Entry margin={formatMomentDay(sent)}>
          <p>
            <strong>Submitted</strong> by {submission.record?.owner?.full_name}
            {submission.origin === "MIGRATED_V1" && <span className="text-ink-3">, in ARAMS 1.0</span>}
          </p>
        </Entry>
      )}
    </Entries>
  );
}
