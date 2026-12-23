import { cloneElement, useEffect, useId, type ReactElement, type ReactNode } from "react";
import { ApiError } from "../lib/api";
import { cn } from "../lib/cn";

const control =
  "w-full min-h-11 rounded-ctl border border-line bg-white px-3 py-2 text-ink placeholder:text-ink-3 " +
  "hover:border-brand aria-invalid:border-alert aria-invalid:border-2 disabled:bg-mist disabled:text-ink-3";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(control, props.className)} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={4} {...props} className={cn(control, "resize-y", props.className)} />;
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn(control, props.className)} />;
}

/** A labelled control. What is optional says so, since most fields are not. */
export function Field({
  label,
  hint,
  error,
  optional,
  className,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  className?: string;
  children: ReactElement<Record<string, unknown>>;
}) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <label htmlFor={id} className="self-start font-semibold">
        {label}
        {optional && <span className="font-normal text-ink-3"> (optional)</span>}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-[0.9375rem] text-ink-3">
          {hint}
        </p>
      )}
      {cloneElement(children, {
        id,
        "aria-describedby": described || undefined,
        "aria-invalid": error ? true : undefined,
        required: optional ? undefined : (children.props.required ?? true),
      })}
      {error && (
        <p id={`${id}-error`} className="font-semibold text-alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Checkbox({
  label,
  className,
  ...props
}: { label: ReactNode } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  const id = useId();

  return (
    <div className={cn("flex min-h-11 items-center gap-2.5 md:min-h-9", className)}>
      <input id={id} type="checkbox" {...props} className="size-5 shrink-0 accent-brand" />
      <label htmlFor={id} className="py-1">
        {label}
      </label>
    </div>
  );
}

/** What the server said about the form as a whole, and a jump to the first bad field. */
export function FormError({ error }: { error: unknown }) {
  useEffect(() => {
    if (error) document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [error]);

  if (!error) return null;

  return (
    <p role="alert" className="rounded-ctl bg-alert-soft px-4 py-3 font-semibold text-alert">
      {error instanceof ApiError && error.errors
        ? "Some details need correcting. They are marked above."
        : error instanceof Error
          ? error.message
          : "That did not work. Try again."}
    </p>
  );
}
