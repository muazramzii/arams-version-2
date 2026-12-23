import type { SubmissionStatus } from "../types/api";
import { cn } from "../lib/cn";

type Shape = "dashed" | "open" | "half" | "tick" | "back" | "cross" | "bar";

const STATUS: Record<SubmissionStatus, { label: string; shape: Shape; tone: string }> = {
  DRAFT: { label: "Draft", shape: "dashed", tone: "text-ink-3" },
  SUBMITTED: { label: "Waiting for review", shape: "open", tone: "text-brand" },
  UNDER_REVIEW: { label: "Under review", shape: "half", tone: "text-brand" },
  APPROVED: { label: "Approved", shape: "tick", tone: "text-brand" },
  REVISION_REQUESTED: { label: "Returned for changes", shape: "back", tone: "text-alert" },
  REJECTED: { label: "Rejected", shape: "cross", tone: "text-alert" },
  WITHDRAWN: { label: "Withdrawn", shape: "bar", tone: "text-ink-3" },
  SUPERSEDED: { label: "Superseded", shape: "bar", tone: "text-ink-3" },
};

export const STATUS_OPTIONS = Object.entries(STATUS).map(([value, { label }]) => ({ value, label }));
export const statusLabel = (status: SubmissionStatus) => STATUS[status].label;

/** The mark fills in as a submission moves forward, so it reads without colour. */
export function Status({ status, className }: { status: SubmissionStatus; className?: string }) {
  const { label, shape, tone } = STATUS[status];

  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap font-semibold", tone, className)}>
      <Mark shape={shape} />
      {label}
    </span>
  );
}

function Mark({ shape }: { shape: Shape }) {
  const solid = shape === "tick" || shape === "cross";

  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" className="shrink-0">
      <circle
        cx="8"
        cy="8"
        r="6.75"
        fill={solid ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray={shape === "dashed" ? "2.6 2.7" : undefined}
      />
      {shape === "half" && <path d="M8 1.25a6.75 6.75 0 0 1 0 13.5z" fill="currentColor" />}
      <path
        d={
          {
            tick: "M4.8 8.3l2.2 2.2 4.3-4.8",
            cross: "M5.5 5.5l5 5m0-5l-5 5",
            back: "M9.3 4.9L6.2 8l3.1 3.1",
            bar: "M5 8h6",
            dashed: "",
            open: "",
            half: "",
          }[shape]
        }
        fill="none"
        stroke={solid ? "#fff" : "currentColor"}
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
