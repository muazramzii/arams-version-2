import { Link, type LinkProps } from "react-router-dom";
import { cn } from "../lib/cn";

type Look = { variant?: "primary" | "secondary" | "quiet" | "danger"; size?: "md" | "sm" };

function look({ variant = "secondary", size = "md" }: Look, className?: string) {
  return cn(
    "inline-flex items-center justify-center rounded-ctl border text-center font-semibold transition-colors",
    "disabled:border-rule disabled:bg-mist disabled:text-ink-3",
    // 44px on touch screens; tighter only where there is a precise pointer.
    size === "md" ? "min-h-11 px-4 py-2" : "min-h-11 px-3 py-1 text-[0.9375rem] md:min-h-9",
    variant === "primary" && "border-brand bg-brand text-white hover:bg-brand-deep active:bg-ink",
    variant === "secondary" && "border-line bg-white text-brand hover:border-brand hover:bg-mist active:bg-brand-soft",
    variant === "quiet" &&
      "border-transparent bg-transparent text-brand underline decoration-line underline-offset-4 hover:bg-mist hover:decoration-brand active:bg-brand-soft disabled:bg-transparent",
    variant === "danger" && "border-alert bg-white text-alert hover:bg-alert hover:text-white active:bg-alert-deep",
    className,
  );
}

type ButtonProps = React.ComponentProps<"button"> & Look;

export function Button({ variant, size, className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={look({ variant, size }, className)} {...props} />;
}

export function ButtonLink({ variant, size, className, ...props }: LinkProps & Look) {
  return <Link className={look({ variant, size }, className as string)} {...props} />;
}

export const textLink = "text-brand underline decoration-line underline-offset-4 hover:decoration-brand";
