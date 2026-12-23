import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiError } from "../lib/api";
import { Button } from "./Button";

export function Loading({ label }: { label: string }) {
  return (
    <p role="status" className="py-8 text-ink-3">
      {label}
    </p>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 py-8">
      <p className="font-serif text-xl font-semibold">{title}</p>
      {children && <div className="max-w-prose text-ink-2">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const denied = error instanceof ApiError && (error.status === 403 || error.status === 404);

  return (
    <div role="alert" className="flex flex-col items-start gap-2 py-8">
      <p className="font-serif text-xl font-semibold text-alert">
        {denied ? "This is not available to you" : "This did not load"}
      </p>
      <p className="max-w-prose text-ink-2">
        {error instanceof Error ? error.message : "Something went wrong. Try again in a moment."}
      </p>
      {error instanceof ApiError && error.requestId && (
        <p className="text-ink-3">If it keeps happening, give the administrator this reference: {error.requestId}</p>
      )}
      {onRetry && !denied && (
        <Button className="mt-2" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/** Loading and failure are handled once here, so a page only describes its data. */
export function Loaded<T>({
  query,
  loading,
  children,
}: {
  query: UseQueryResult<T>;
  loading: string;
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) return <LoadError error={query.error} onRetry={() => query.refetch()} />;
  return <Loading label={loading} />;
}

/** Something about this page that needs the reader. */
export function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-ctl bg-alert-soft px-4 py-3">
      <div className="max-w-prose">{children}</div>
      {action}
    </div>
  );
}
