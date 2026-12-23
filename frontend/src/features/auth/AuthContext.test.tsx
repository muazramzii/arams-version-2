import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, tokenStore } from "../../lib/api";
import { AuthProvider, useAuth } from "./AuthContext";

// These run against the real API client, with only fetch replaced.
const user = {
  id: 1,
  email: "lecturer@example.test",
  role: "Lecturer",
  staff: null,
  faculty: null,
  validates_faculties: [],
};

function respond(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function Probe() {
  const { user, ended, logout } = useAuth();
  return (
    <>
      <p>{user ? user.email : `nobody, ${ended}`}</p>
      <button onClick={logout}>Sign out</button>
    </>
  );
}

let queryClient: QueryClient;

beforeEach(async () => {
  tokenStore.set("test");
  queryClient = new QueryClient();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/auth/me")) return respond(200, { data: user });
      if (url.endsWith("/auth/logout")) return respond(200, { data: {} });
      return respond(401, { title: "Unauthenticated", status: 401, detail: "Sign in again." });
    }),
  );

  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  await screen.findByText(user.email);
  queryClient.setQueryData(["home"], { private: "belongs to the first person" });
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("forgets everything the last person loaded when they sign out", async () => {
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

  expect(await screen.findByText("nobody, signed-out")).toBeInTheDocument();
  expect(queryClient.getQueryData(["home"])).toBeUndefined();
  expect(tokenStore.get()).toBeNull();
});

it("stops looking signed in as soon as the server refuses the session", async () => {
  await act(async () => {
    await api.get("/anything").catch(() => {});
  });

  expect(await screen.findByText("nobody, expired")).toBeInTheDocument();
  expect(queryClient.getQueryData(["home"])).toBeUndefined();
  expect(tokenStore.get()).toBeNull();
});
