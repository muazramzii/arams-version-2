import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../features/auth/AuthContext";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import type { Notification, Paged, Role } from "../types/api";
import { Button } from "./Button";

type NavItem = { to: string; label: string; roles: Role[]; requiresAppointment?: boolean };

/**
 * Navigation is a convenience, not a control. Hiding a link keeps the interface
 * honest about what a role can do; the API refuses the request regardless.
 */
const NAV: NavItem[] = [
  { to: "/", label: "Home", roles: ["Lecturer", "TDPP", "Admin"] },
  { to: "/validation", label: "Validation", roles: ["TDPP"], requiresAppointment: true },
  { to: "/research", label: "Research", roles: ["Lecturer", "TDPP", "Admin"] },
  { to: "/kpi", label: "KPI", roles: ["Lecturer", "TDPP"] },
  { to: "/analytics", label: "Analytics", roles: ["Lecturer", "TDPP", "Admin"] },
  { to: "/reports", label: "Reports", roles: ["Lecturer", "TDPP", "Admin"] },
  { to: "/admin", label: "Administration", roles: ["Admin"] },
];

const ACCOUNT = [
  { to: "/profile", label: "My profile" },
  { to: "/activity", label: "Activity log" },
];

export function AppLayout() {
  const { user, logout, can } = useAuth();
  const { pathname, state } = useLocation();
  const main = useRef<HTMLElement>(null);
  const firstPath = useRef(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);

  if (pathname !== lastPath) {
    setLastPath(pathname);
    setMenuOpen(false);
  }

  // A new page starts at its top, and a screen reader starts reading there.
  useEffect(() => {
    if (pathname === firstPath.current) return;
    firstPath.current = "";
    main.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [pathname]);

  const { data: notifications } = useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: () =>
      api.get<Paged<Notification, { unread: number }>>("/notifications", { unread_only: true, per_page: 1 }),
    refetchInterval: 60_000,
  });

  const unread = notifications?.meta.unread ?? 0;
  const items = NAV.filter(
    (item) => user && item.roles.includes(user.role) && (!item.requiresAppointment || can.validate),
  );
  const flash = (state as { flash?: string } | null)?.flash;

  const notificationsLink = (
    <NavLink to="/notifications" className="inline-flex min-h-11 items-center gap-2 rounded-ctl px-2 font-semibold text-brand hover:bg-mist">
      Notifications
      {unread > 0 && (
        <span className="rounded-ctl bg-alert px-1.5 text-[0.9375rem] tabular-nums text-white">
          {unread}
          <span className="sr-only"> unread</span>
        </span>
      )}
    </NavLink>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-50 rounded-ctl bg-white px-4 py-3 font-semibold text-brand focus:not-sr-only focus:absolute focus:left-4 focus:top-4"
      >
        Skip to content
      </a>

      <header className="no-print">
        <div className="shell flex items-center gap-4 py-3">
          <Link to="/" className="flex items-center gap-3 rounded-ctl">
            <img src="/uthm-crest.webp" alt="" width="215" height="256" className="h-11 w-auto" />
            <span className="font-serif text-2xl font-semibold leading-none">ARAMS</span>
          </Link>

          <div className="ml-auto hidden items-center gap-3 lg:flex">
            {notificationsLink}
            <AccountMenu onSignOut={logout} />
          </div>

          <Button
            className="ml-auto lg:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? "Close menu" : unread > 0 ? `Menu (${unread} unread)` : "Menu"}
          </Button>
        </div>

        <nav aria-label="Main" className="hidden bg-brand lg:block">
          <ul className="shell flex gap-1 pt-1.5">
            {items.map((item) => (
              <li key={item.to}>
                {/* The open tab is the page's own white, so it joins the page. */}
                <NavLink
                  to={item.to}
                  end={item.to === "/"}
                  className={({ isActive }) =>
                    cn(
                      "block rounded-t-ctl px-4 py-2.5 font-semibold focus-visible:-outline-offset-4",
                      isActive
                        ? "bg-white text-brand"
                        : "text-white hover:bg-brand-deep focus-visible:outline-white",
                    )
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {menuOpen && (
          <div
            id="mobile-menu"
            className="border-t border-rule bg-mist lg:hidden"
            onKeyDown={(event) => event.key === "Escape" && setMenuOpen(false)}
          >
            <nav aria-label="Main menu" className="shell py-3">
              <ul>
                {[...items, ...ACCOUNT].map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === "/"}
                      className={({ isActive }) =>
                        cn(
                          "flex min-h-12 items-center rounded-ctl px-3 text-lg font-semibold",
                          isActive ? "bg-brand text-white" : "text-brand",
                        )
                      }
                    >
                      {item.label}
                    </NavLink>
                  </li>
                ))}
                <li className="px-1">{notificationsLink}</li>
              </ul>
            </nav>
            <div className="shell flex items-center justify-between gap-4 border-t border-rule py-4">
              <Identity />
              <Button onClick={logout}>Sign out</Button>
            </div>
          </div>
        )}
        <div className="border-b border-rule lg:hidden" />
      </header>

      {user?.role === "TDPP" && !can.validate && (
        <p className="shell mt-6">
          <span className="block rounded-ctl bg-alert-soft px-4 py-3">
            You have no active appointment, so you cannot validate submissions. An administrator can record one.
          </span>
        </p>
      )}

      <div role="status">
        {flash && (
          <p className="shell mt-6">
            <span className="block rounded-ctl bg-brand-soft px-4 py-3 font-semibold text-brand-deep">{flash}</span>
          </p>
        )}
      </div>

      <main id="main" ref={main} tabIndex={-1} className="flex-1 focus:outline-none">
        <Outlet />
      </main>
    </div>
  );
}

function Identity() {
  const { user } = useAuth();

  return (
    <div className="min-w-0">
      <p className="truncate font-semibold">{user?.staff?.full_name ?? user?.email}</p>
      <p className="text-ink-3">{[user?.role, user?.faculty?.code].filter(Boolean).join(", ")}</p>
    </div>
  );
}

function AccountMenu({ onSignOut }: { onSignOut: () => void }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  return (
    <div
      className="relative"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          button.current?.focus();
        }
      }}
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setOpen(false)}
    >
      <Button ref={button} aria-expanded={open} className="max-w-72" onClick={() => setOpen((is) => !is)}>
        <span className="truncate">{user?.staff?.full_name ?? user?.email ?? "Account"}</span>
      </Button>

      {open && (
        <div className="absolute right-0 top-full z-20 mt-2 w-64 rounded-ctl border border-rule bg-white p-2 shadow-lg">
          <div className="border-b border-rule px-3 pb-3 pt-1">
            <Identity />
          </div>
          <ul className="py-2">
            {ACCOUNT.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  onClick={() => setOpen(false)}
                  className="flex min-h-11 items-center rounded-ctl px-3 font-semibold text-brand hover:bg-mist"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <Button className="w-full" onClick={onSignOut}>
            Sign out
          </Button>
        </div>
      )}
    </div>
  );
}
