import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ButtonLink } from "../../components/Button";
import { Bars, YearColumns } from "../../components/Charts";
import { Field, Select } from "../../components/Form";
import { Page, Section } from "../../components/Page";
import { useListParams } from "../../components/Pager";
import { Empty, Loaded, Notice } from "../../components/States";
import { api } from "../../lib/api";
import { formatNumber, formatRinggit, plural, TYPES } from "../../lib/format";
import type { AnalyticsOverview, Benchmark, Envelope, KpiPeriod } from "../../types/api";
import { useAuth } from "../auth/AuthContext";

const DIMENSIONS = [
  { value: "quartile", label: "Publications by journal quartile" },
  { value: "indexing", label: "Publications by index" },
  { value: "publication_type", label: "Publications by type" },
  { value: "grant_level", label: "Grants by level" },
  { value: "grant_role", label: "Grants by role" },
];

const SCOPE = {
  INSTITUTION: "the whole university",
  FACULTY: "your faculty",
  STAFF: "your own research",
} as const;

export function AnalyticsPage() {
  const { user } = useAuth();
  const { get, set } = useListParams();
  const period = get("period");
  const type = get("type");
  const isAdmin = user?.role === "Admin";
  const dimensions = isAdmin ? [...DIMENSIONS, { value: "faculty", label: "All research by faculty" }] : DIMENSIONS;
  const dimension = dimensions.some((option) => option.value === get("by")) ? get("by") : "quartile";

  const periods = useQuery({
    queryKey: ["kpi", "periods"],
    queryFn: () => api.get<Envelope<KpiPeriod[]>>("/kpi/periods"),
    staleTime: 10 * 60_000,
  });
  const overview = useQuery({
    queryKey: ["analytics", "overview", period],
    queryFn: () => api.get<Envelope<AnalyticsOverview>>("/analytics/overview", { period }),
    placeholderData: keepPreviousData,
  });
  const trends = useQuery({
    queryKey: ["analytics", "trends", type],
    queryFn: () => api.get<Envelope<{ year: number; total: number }[]>>("/analytics/trends", { type }),
    placeholderData: keepPreviousData,
  });
  const breakdown = useQuery({
    queryKey: ["analytics", "breakdown", dimension, period],
    queryFn: () => api.get<Envelope<Record<string, number>>>("/analytics/breakdown", { dimension, period }),
  });

  const scope = overview.data ? SCOPE[overview.data.data.scope] : null;
  const missing = overview.data?.data.data_quality.records_missing_effective_date ?? 0;

  return (
    <Page title="Analytics" lead={scope && `Approved research only, for ${scope}.`}>
      {missing > 0 && (
        <Notice
          action={
            <ButtonLink to={user?.role === "Lecturer" ? "/research?needs_date=1" : "/research?view=all&needs_date=1"} size="sm">
              Show {missing === 1 ? "it" : "them"}
            </ButtonLink>
          }
        >
          {plural(missing, "approved record has", "approved records have")} no date, so the yearly chart and any single
          period leave {missing === 1 ? "it" : "them"} out.
        </Notice>
      )}

      <Section
        title="How much approved research is there from each year?"
        action={
          <Picker label="Kind of research" value={type} onChange={(value) => set({ type: value })}>
            <option value="">All research</option>
            {TYPES.map((option) => (
              <option key={option.code} value={option.code}>
                {option.many}
              </option>
            ))}
          </Picker>
        }
      >
        <Loaded query={trends} loading="Counting records by year">
          {({ data }) =>
            data.length === 0 ? (
              <Empty title="Nothing to count yet">
                {type
                  ? "No approved record of this kind has a date."
                  : "Records appear here once they are approved and have a date."}
              </Empty>
            ) : (
              <YearColumns points={data} />
            )
          }
        </Loaded>
      </Section>

      <Section
        title="What does it consist of?"
        action={
          <Picker label="Period" value={period} onChange={(value) => set({ period: value })}>
            <option value="">All time</option>
            {periods.data?.data.map((option) => (
              <option key={option.id} value={option.code}>
                {option.label}
              </option>
            ))}
          </Picker>
        }
      >
        <Loaded query={overview} loading="Adding up the totals">
          {({ data }) => <Totals data={data} />}
        </Loaded>

        <div className="mt-10">
          <Field label="Look closer at" className="max-w-80">
            <Select value={dimension} onChange={(event) => set({ by: event.target.value })}>
              {dimensions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Loaded query={breakdown} loading="Grouping the records">
            {({ data }) => {
              const rows = toRows(data, dimension);
              return rows.length === 0 ? (
                <Empty title="There is nothing to show here">
                  {period ? "No approved record of this kind falls in the period." : "No record of this kind has been approved."}
                </Empty>
              ) : (
                <Bars rows={rows} />
              );
            }}
          </Loaded>
        </div>
      </Section>

      {user?.role === "TDPP" && user.faculty && <Comparison facultyId={user.faculty.id} period={period} />}
    </Page>
  );
}

/** Quartiles keep their own order. Everything else runs from most to least. */
function toRows(data: Record<string, number>, dimension: string) {
  const rows = Object.entries(data)
    .filter(([, value]) => value > 0)
    .map(([label, value]) => ({
      label: dimension === "quartile" && label === "N/A" ? "Not ranked" : label || "Not given",
      value,
    }));

  return dimension === "quartile"
    ? rows.sort((a, b) => Number(a.label === "Not ranked") - Number(b.label === "Not ranked") || a.label.localeCompare(b.label))
    : rows.sort((a, b) => b.value - a.value);
}

function Picker({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex items-center gap-3">
      <span className="text-ink-2">{label}</span>
      <Select className="w-auto" value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </Select>
    </label>
  );
}

function Totals({ data }: { data: AnalyticsOverview }) {
  const { totals } = data;

  if (totals.records === 0) return <Empty title="No approved record in this period" />;

  const lines: [string, number, string?][] = [
    ["Publications", totals.publications],
    ["Research grants", totals.grants, data.grant_value > 0 ? `${formatRinggit(data.grant_value)} allocated` : undefined],
    ["Research income", totals.income, data.income_total > 0 ? `${formatRinggit(data.income_total)} received` : undefined],
    ["Intellectual property", totals.ip_records],
    ["Awards", totals.awards],
  ];

  return (
    <div className="grid gap-x-12 gap-y-4 pt-5 md:grid-cols-[auto_minmax(0,1fr)]">
      <p className="flex flex-col">
        <span className="font-serif text-6xl font-semibold leading-none tabular-nums">{formatNumber(totals.records)}</span>
        <span className="mt-2 text-ink-2">{totals.records === 1 ? "approved record" : "approved records"}</span>
        {data.latest_hindex && (
          <span className="mt-4 text-ink-2">
            H-index {data.latest_hindex.value}, recorded in {data.latest_hindex.record_year}
          </span>
        )}
      </p>
      <dl>
        {lines.map(([label, count, amount]) => (
          <div key={label} className="flex flex-wrap items-baseline gap-x-4 border-b border-rule py-2 last:border-b-0">
            <dt className="w-44">{label}</dt>
            <dd className="font-semibold tabular-nums">{formatNumber(count)}</dd>
            {amount && <dd className="tabular-nums text-ink-2">{amount}</dd>}
          </div>
        ))}
      </dl>
    </div>
  );
}

/** D5: against a median, never against a named faculty. */
function Comparison({ facultyId, period }: { facultyId: number; period: string }) {
  const query = useQuery({
    queryKey: ["analytics", "benchmark", facultyId, period],
    queryFn: () => api.get<Envelope<Benchmark>>("/analytics/benchmark", { faculty_id: facultyId, period }),
  });

  return (
    <Section title="How does your faculty compare?">
      <Loaded query={query} loading="Comparing with other faculties">
        {({ data }) =>
          data.suppressed ? (
            <p className="max-w-prose py-5 text-ink-2">{data.reason}</p>
          ) : (
            <>
              <Bars
                rows={[
                  { label: "Your faculty", value: data.your_value },
                  { label: "Median of the others", value: data.institution_median ?? 0 },
                ]}
              />
              <p className="mt-2 text-ink-3">
                The median is taken over {plural(data.cohort_size ?? 0, "other faculty", "other faculties")}. None is named.
              </p>
            </>
          )
        }
      </Loaded>
    </Section>
  );
}
