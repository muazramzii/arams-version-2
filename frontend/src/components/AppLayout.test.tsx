import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AppLayout } from "./AppLayout";
import { AuthProvider } from "../features/auth/AuthContext";
import { api, tokenStore } from "../lib/api";
import type { AuthUser, Role } from "../types/api";

// Only the network edge is replaced. AuthProvider and AppLayout are the real
// components, so `can.validate` (locked decision D1: a TDPP validates only with
// a current appointment) is derived by the production code from the user's role
// and appointments, not re-implemented here.
vi.mock("../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/api")>();
  return { ...actual, api: { ...actual.api, get: vi.fn() } };
});

function makeUser(role: Role, validatesFaculties: number[] = []): AuthUser {
  return {
    id: 1,
    email: `${role.toLowerCase()}@example.test`,
    role,
    staff: { id: 1, staff_no: "T0001", full_name: `Test ${role}`, title: null },
    faculty: { id: 1, code: "TST", name: "Test Faculty" },
    validates_faculties: validatesFaculties,
  };
}

/** Answers the two requests AppLayout and AuthProvider make; anything else is a bug. */
function serve(user: AuthUser | null) {
  if (user) tokenStore.set("test");

  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/auth/me") return { data: user };
    if (path === "/notifications") return { data: [], meta: { unread: 0 } };
    throw new Error(`Unexpected request in test: ${path}`);
  });
}

async function renderLayout(user: AuthUser | null) {
  serve(user);

  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false, refetchInterval: false } } })}
    >
      <MemoryRouter>
        <AuthProvider>
          <AppLayout />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  // The session is restored asynchronously; wait for the first link to appear.
  if (user) await screen.findByRole("link", { name: "Home" });
}

/**
 * Asserts the exact set of tabs, ignoring order. Exact rather than "contains":
 * adding a navigation item for any role must fail here until its visibility
 * has been decided on purpose.
 */
function expectNav(expected: string[]) {
  const labels = within(screen.getByRole("navigation", { name: "Main" }))
    .queryAllByRole("link")
    .map((link) => link.textContent ?? "");

  expect(labels.sort()).toEqual([...expected].sort());
}

const EVERYONE = ["Home", "Research", "Analytics", "Reports"];
const NO_APPOINTMENT = /no active appointment/i;

describe("AppLayout navigation by role", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(api.get).mockReset();
  });

  it("shows a Lecturer the shared views and KPI, but no validation or administration", async () => {
    await renderLayout(makeUser("Lecturer"));

    expectNav([...EVERYONE, "KPI"]);
    expect(screen.queryByText(NO_APPOINTMENT)).not.toBeInTheDocument();
  });

  it("shows a TDPP with a current appointment validation as well, but not administration", async () => {
    await renderLayout(makeUser("TDPP", [1]));

    expectNav([...EVERYONE, "Validation", "KPI"]);
    expect(screen.queryByText(NO_APPOINTMENT)).not.toBeInTheDocument();
  });

  it("hides validation from a TDPP with no appointment, and tells them why (D1)", async () => {
    await renderLayout(makeUser("TDPP", []));

    expectNav([...EVERYONE, "KPI"]);
    expect(screen.getByText(NO_APPOINTMENT)).toBeInTheDocument();
  });

  it("shows an Admin administration but never validation (D1) or KPI", async () => {
    await renderLayout(makeUser("Admin"));

    expectNav([...EVERYONE, "Administration"]);
  });

  it("shows no navigation at all when nobody is signed in", async () => {
    await renderLayout(null);

    expectNav([]);
  });
});
