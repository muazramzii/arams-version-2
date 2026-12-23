import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { daysSince, daysUntil, formatDate, formatMomentDay, formatWorkDate, plural, today } from "./format";

describe("dates", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // 00:30 on 1 March in Malaysia, still 28 February in UTC.
    vi.setSystemTime(new Date("2026-02-28T16:30:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("uses the Malaysian day, whatever the clock in UTC says", () => {
    expect(today()).toBe("2026-03-01");
    expect(formatMomentDay("2026-02-28T16:30:00Z")).toBe("1 Mar 2026");
  });

  it("never shifts a calendar date, with or without a time attached", () => {
    expect(formatDate("2026-03-01")).toBe("1 Mar 2026");
    expect(formatDate("2026-03-01T00:00:00.000000Z")).toBe("1 Mar 2026");
  });

  it("counts whole days to a deadline and since a submission", () => {
    expect(daysUntil("2026-03-01")).toBe(0);
    expect(daysUntil("2026-02-27")).toBe(-2);
    expect(daysSince("2026-02-28T15:59:00Z")).toBe(1);
    expect(daysSince("2026-02-28T16:01:00Z")).toBe(0);
  });

  it("shows a work's date no more precisely than it is known", () => {
    expect(formatWorkDate("2025-01-01", "YEAR")).toBe("2025");
    expect(formatWorkDate("2025-06-01", "MONTH")).toBe("Jun 2025");
    expect(formatWorkDate("2025-01-01", "UNKNOWN")).toBeNull();
  });
});

it("writes counts as words would", () => {
  expect(plural(1, "record has", "records have")).toBe("1 record has");
  expect(plural(1200, "record")).toBe("1,200 records");
});
