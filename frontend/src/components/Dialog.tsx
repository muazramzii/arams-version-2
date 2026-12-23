import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Button } from "./Button";
import { FormError } from "./Form";

/**
 * The browser's own modal: it keeps focus inside, closes on Escape, and gives
 * focus back to the control that opened it.
 */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="m-auto w-[min(36rem,calc(100vw-2rem))] max-w-none rounded-ctl bg-white p-0 text-ink shadow-2xl"
    >
      <div className="flex flex-col gap-5 p-5 md:p-7">
        <h2 id={titleId} className="font-serif text-2xl font-semibold leading-tight">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}

/** Says what will happen before it does. For anything hard to take back. */
export function ConfirmDialog({
  title,
  children,
  confirm,
  working,
  danger,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirm: string;
  working: string;
  danger?: boolean;
  pending: boolean;
  error: unknown;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm();
        }}
      >
        <div className="flex flex-col gap-3 text-ink-2">{children}</div>
        <FormError error={error} />
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant={danger ? "danger" : "primary"} disabled={pending}>
            {pending ? working : confirm}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export function DialogActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">{children}</div>;
}
