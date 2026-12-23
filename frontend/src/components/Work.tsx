import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { SubmissionStatus } from "../types/api";
import { typeLabel } from "../lib/format";
import { Entry } from "./Page";
import { Status } from "./Status";

/** One work, set as an entry in a list of publications. */
export function Work({
  margin,
  title,
  to,
  author,
  type,
  status,
  children,
}: {
  margin: ReactNode;
  title: string;
  to?: string;
  author?: string | null;
  type: string | null;
  status?: SubmissionStatus;
  children?: ReactNode;
}) {
  return (
    <Entry margin={margin}>
      <p className="max-w-3xl break-words font-serif text-[1.1875rem] font-semibold leading-snug">
        {to ? (
          <Link to={to} className="text-ink decoration-brand underline-offset-4 hover:text-brand hover:underline">
            {title}
          </Link>
        ) : (
          title
        )}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-ink-2">
        <span>{[author, typeLabel(type)].filter(Boolean).join(", ")}</span>
        {status && <Status status={status} />}
      </div>
      {children}
    </Entry>
  );
}

/** How long something has waited, for the margin. */
export function Waited({ days }: { days: number }) {
  return days === 0 ? <>Today</> : <>{days === 1 ? "1 day" : `${days} days`}</>;
}
