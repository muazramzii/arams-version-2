import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { PageMeta } from "../types/api";
import { formatNumber } from "../lib/format";
import { Button } from "./Button";
import { Input } from "./Form";

/** Filters live in the address, so a list can be bookmarked and Back works. */
export function useListParams() {
  const [params, setParams] = useSearchParams();

  const set = useCallback(
    (changes: Record<string, string | null>) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          // A changed filter starts again from the first page.
          next.delete("page");
          Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  return { get: (key: string) => params.get(key) ?? "", page: Number(params.get("page")) || 1, set };
}

export function Pager({ meta, onPage }: { meta: PageMeta; onPage: (page: number) => void }) {
  if (meta.last_page <= 1) return null;

  const from = (meta.current_page - 1) * meta.per_page + 1;
  const to = Math.min(meta.current_page * meta.per_page, meta.total);

  function go(page: number) {
    onPage(page);
    window.scrollTo({ top: 0 });
  }

  return (
    <nav aria-label="Pages" className="mt-6 flex flex-wrap items-center justify-between gap-4">
      <p className="tabular-nums text-ink-2">
        {formatNumber(from)} to {formatNumber(to)} of {formatNumber(meta.total)}
      </p>
      <div className="flex gap-3">
        <Button disabled={meta.current_page <= 1} onClick={() => go(meta.current_page - 1)}>
          Previous
        </Button>
        <Button disabled={meta.current_page >= meta.last_page} onClick={() => go(meta.current_page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}

/** Waits for a pause in typing before asking the server. */
export function SearchInput({
  value,
  onSearch,
  ...props
}: { value: string; onSearch: (value: string) => void } & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
>) {
  const [text, setText] = useState(value);
  const [settled, setSettled] = useState(value);

  // The address changed underneath, for example with Back or "Clear filters".
  if (value !== settled) {
    setSettled(value);
    setText(value);
  }

  useEffect(() => {
    if (text.trim() === settled) return;
    const timer = setTimeout(() => {
      setSettled(text.trim());
      onSearch(text.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [text, settled, onSearch]);

  return <Input type="search" {...props} value={text} onChange={(event) => setText(event.target.value)} />;
}
