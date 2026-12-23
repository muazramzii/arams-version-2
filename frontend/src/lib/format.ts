import type { DatePrecision } from "../types/api";

/**
 * Dates come in two kinds. A calendar date ("2026-03-01") has no time zone and
 * must not shift. A moment ("2026-03-01T17:00:00Z") is shown in Malaysian time,
 * wherever the browser is.
 */
const ZONE = "Asia/Kuala_Lumpur";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const momentDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: ZONE });
const momentTime = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: ZONE });
const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE });

const DAY_MS = 86_400_000;

export const formatDate = (date: string) => day.format(new Date(`${date.slice(0, 10)}T00:00:00Z`));
export const formatMomentDay = (iso: string) => momentDay.format(new Date(iso));
export const formatMomentTime = (iso: string) => momentTime.format(new Date(iso));

/** Today's date in Malaysia, as YYYY-MM-DD. */
export const today = () => isoDay.format(new Date());

/** Whole calendar days from today to a date. Negative when it has passed. */
export function daysUntil(date: string): number {
  return Math.round((Date.parse(date.slice(0, 10)) - Date.parse(today())) / DAY_MS);
}

/** Whole calendar days in Malaysia since a moment. */
export function daysSince(iso: string): number {
  return Math.max(0, -daysUntil(isoDay.format(new Date(iso))));
}

/** A work's date, no more precise than what is known. Null when unknown. */
export function formatWorkDate(date: string | null, precision: DatePrecision): string | null {
  if (!date || precision === "UNKNOWN") return null;
  if (precision === "YEAR") return date.slice(0, 4);
  if (precision === "MONTH") return month.format(new Date(`${date.slice(0, 10)}T00:00:00Z`));
  return formatDate(date);
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}

const number = new Intl.NumberFormat("en-MY", { maximumFractionDigits: 2 });
export const formatNumber = (value: number) => number.format(value);
export const formatRinggit = (value: number) => `RM ${number.format(value)}`;

export const TYPES = [
  { code: "PUBLICATION", one: "Publication", many: "Publications" },
  { code: "GRANT", one: "Research grant", many: "Research grants" },
  { code: "RESEARCH_INCOME", one: "Research income", many: "Research income" },
  { code: "IP_RECORD", one: "Intellectual property", many: "Intellectual property" },
  { code: "AWARD", one: "Award", many: "Awards" },
] as const;

export const typeLabel = (code: string | null | undefined) =>
  TYPES.find((type) => type.code === code)?.one ?? "Record";
