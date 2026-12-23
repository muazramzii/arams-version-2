import { useState } from "react";
import { Button } from "../../components/Button";
import { Field, FormError, Input } from "../../components/Form";
import { useTitle } from "../../components/Page";
import { ApiError } from "../../lib/api";
import { useAuth } from "./AuthContext";

export function LoginPage() {
  const { login, ended } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useTitle("Sign in");

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      // Signing in changes the user, and the router moves on from there.
      await login(email, password);
    } catch (err) {
      setError(err);
      setSubmitting(false);
    }
  }

  // A wrong password arrives attached to the email field. Say it once, for both.
  const problem = error instanceof ApiError && error.errors ? new Error(error.fieldError("email") ?? error.detail) : error;

  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:grid-rows-1">
      <header className="flex items-center gap-5 bg-brand px-6 py-6 text-white lg:flex-col lg:items-start lg:justify-between lg:p-14">
        <img
          src="/uthm-crest.webp"
          alt="Universiti Tun Hussein Onn Malaysia"
          width="215"
          height="256"
          fetchPriority="high"
          className="h-16 w-auto lg:h-36"
        />
        <div>
          <p className="font-serif text-3xl font-semibold leading-none lg:text-7xl">ARAMS</p>
          <p className="mt-2 max-w-sm leading-snug text-brand-soft lg:mt-5 lg:text-xl">
            Academic Research Analytics and Monitoring System
          </p>
        </div>
      </header>

      <main className="flex items-start px-6 py-10 lg:items-center lg:px-20">
        <div className="w-full max-w-md">
          <h1 className="font-serif text-4xl font-semibold leading-tight">Sign in</h1>
          <p className="mt-2 text-lg text-ink-2">Use your UTHM email address and your ARAMS password.</p>

          {ended === "expired" && !problem && (
            <p role="status" className="mt-6 rounded-ctl bg-mist px-4 py-3">
              Your session ended, so you were signed out. Sign in to carry on where you were.
            </p>
          )}

          <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5">
            <Field label="Email address">
              <Input
                type="email"
                name="email"
                autoComplete="username"
                autoFocus
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <Field label="Password">
              <Input
                type="password"
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
            <FormError error={problem} />
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? "Signing in" : "Sign in"}
            </Button>
          </form>

          <p className="mt-8 text-ink-2">
            Trouble signing in? Contact the ARAMS administrator.
          </p>
        </div>
      </main>
    </div>
  );
}
