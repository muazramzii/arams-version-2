import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { textLink } from "./Button";
import { cn } from "../lib/cn";

export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} | ARAMS`;
  }, [title]);
}

export function Page({
  title,
  tabTitle = title,
  lead,
  actions,
  back,
  children,
}: {
  title: string;
  /** For the browser tab, when the heading is a sentence. */
  tabTitle?: string;
  lead?: ReactNode;
  actions?: ReactNode;
  back?: { to: string; label: string };
  children: ReactNode;
}) {
  useTitle(tabTitle);

  return (
    <div className="shell flex flex-col gap-10 pb-20 pt-8 md:pt-12">
      <header className="flex flex-col gap-4">
        {back && (
          <Link to={back.to} className={cn(textLink, "self-start py-1")}>
            Back to {back.label}
          </Link>
        )}
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div className="min-w-0 max-w-3xl">
            <h1 className="break-words font-serif text-[2rem] font-semibold leading-[1.15] tracking-[-0.01em] md:text-[2.5rem]">
              {title}
            </h1>
            {lead && <div className="mt-3 max-w-prose text-lg text-ink-2">{lead}</div>}
          </div>
          {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
        </div>
      </header>
      {children}
    </div>
  );
}

export function Section({
  title,
  note,
  action,
  children,
}: {
  title: string;
  note?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b-2 border-brand pb-2">
        <h2 className="font-serif text-[1.375rem] font-semibold leading-snug">{title}</h2>
        {action}
      </div>
      {note && <p className="mt-3 max-w-prose text-ink-2">{note}</p>}
      {children}
    </section>
  );
}

/** A list set in the hanging margin. The rule runs under the content only. */
export function Entries({ children, label }: { children: ReactNode; label?: string }) {
  return <ul aria-label={label}>{children}</ul>;
}

export function Entry({ margin, children }: { margin: ReactNode; children: ReactNode }) {
  return (
    <li className="hang group/entry">
      <div className="pt-4 tabular-nums text-ink-3 md:pt-5 md:text-right">{margin}</div>
      <div className="border-b border-rule pb-5 md:pt-5">{children}</div>
    </li>
  );
}

/** A form section: what it is for in the margin, its fields beside it. */
export function FormSection({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-x-12 gap-y-5 border-t-2 border-brand pt-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <div>
        <h2 className="font-serif text-[1.375rem] font-semibold leading-snug">{title}</h2>
        {note && <div className="mt-2 max-w-prose text-ink-2">{note}</div>}
      </div>
      <div className="flex max-w-2xl flex-col gap-5">{children}</div>
    </section>
  );
}

export function Facts({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl>
      {items.map(({ label, value }) => (
        <div key={label} className="hang border-b border-rule py-2.5 last:border-b-0">
          <dt className="text-ink-3">{label}</dt>
          <dd className="break-words">{value ?? <span className="text-ink-3">Not given</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
