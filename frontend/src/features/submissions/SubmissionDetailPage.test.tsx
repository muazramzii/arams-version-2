import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, tokenStore } from "../../lib/api";
import type { AuthUser, RecordDetail, Submission, SubmissionStatus, Transition } from "../../types/api";
import { AuthProvider } from "../auth/AuthContext";
import { SubmissionDetailPage } from "./SubmissionDetailPage";

vi.mock("../../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/api")>();
  return { ...actual, api: { ...actual.api, get: vi.fn(), post: vi.fn() } };
});

const tdpp: AuthUser = {
  id: 9,
  email: "tdpp@example.test",
  role: "TDPP",
  staff: { id: 90, staff_no: "T90", full_name: "Test Reviewer", title: null },
  faculty: null,
  validates_faculties: [1],
};

const step = (from: SubmissionStatus, to: SubmissionStatus): Transition => ({
  from_status: from,
  to_status: to,
  actor: "TDPP",
  requires_remarks: false,
  label: "",
});

async function open(status: SubmissionStatus, transitions: Transition[]) {
  const record = {
    id: 3,
    type: "AWARD",
    display_title: "A test award",
    effective_date: "2026-01-01",
    effective_date_precision: "YEAR",
    needs_date_backfill: false,
    owner: { id: 1, full_name: "Test Author", staff_no: "T01" },
    submission: { id: 5, status, current_revision: 1 },
    facts: [],
    detail: {},
    may: { edit: false, delete: false },
    attributed_faculty: null,
  } satisfies RecordDetail;
  const submission: Submission = {
    id: 5,
    status,
    current_revision: 1,
    origin: "ARAMS_2",
    submitted_at: "2026-03-01T01:00:00Z",
    first_submitted_at: "2026-03-01T01:00:00Z",
    decided_at: null,
    claimed_at: null,
    approver_unknown: false,
    record,
    reviews: [],
  };

  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/auth/me") return { data: tdpp };
    if (path === "/submissions/5") return { data: submission };
    if (path === "/submissions/5/transitions") return { data: transitions };
    if (path === "/research-records/3") return { data: record };
    throw new Error(`Unexpected request in test: ${path}`);
  });

  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/submissions/5"]}>
        <AuthProvider>
          <Routes>
            <Route path="/submissions/:id" element={<SubmissionDetailPage />} />
            <Route path="/validation" element={<p>The queue</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: "A test award" });
}

const actions = () =>
  within(screen.getByRole("region", { name: "What happens next" }))
    .queryAllByRole("button")
    .map((button) => button.textContent);

describe("deciding on a submission", () => {
  beforeEach(() => {
    tokenStore.set("test");
    vi.mocked(api.post).mockReset().mockResolvedValue({});
  });

  it("offers a reviewer every decision, the usual one first", async () => {
    await open("UNDER_REVIEW", [
      step("UNDER_REVIEW", "SUBMITTED"),
      step("UNDER_REVIEW", "REJECTED"),
      step("UNDER_REVIEW", "REVISION_REQUESTED"),
      step("UNDER_REVIEW", "APPROVED"),
    ]);

    expect(actions()).toEqual(["Approve", "Return for changes", "Reject", "Put it back"]);
  });

  it("puts a claimed submission back with release, not submit", async () => {
    await open("UNDER_REVIEW", [step("UNDER_REVIEW", "SUBMITTED")]);
    await userEvent.click(screen.getByRole("button", { name: "Put it back" }));

    expect(api.post).toHaveBeenCalledWith("/submissions/5/release", undefined);
  });

  it("does not reject until it is confirmed with a reason", async () => {
    await open("UNDER_REVIEW", [step("UNDER_REVIEW", "REJECTED")]);
    await userEvent.click(screen.getByRole("button", { name: "Reject" }));

    const dialog = screen.getByRole("dialog", { name: "Reject this record?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject" }));
    expect(api.post).not.toHaveBeenCalled();

    await userEvent.type(within(dialog).getByLabelText("What should the author know?"), "Not a research award");
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject" }));

    expect(api.post).toHaveBeenCalledWith("/submissions/5/reject", { remarks: "Not a research award" });
    expect(await screen.findByText("The queue")).toBeInTheDocument();
  });

  it("offers nothing the server has no way to carry out", async () => {
    await open("APPROVED", [step("APPROVED", "SUPERSEDED")]);

    expect(actions()).toEqual([]);
  });
});
