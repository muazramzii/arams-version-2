import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../components/Button";
import { Checkbox, Field, FormError, Select } from "../../components/Form";
import { Entries, Entry, FormSection, Page, Section } from "../../components/Page";
import { Pager, useListParams } from "../../components/Pager";
import { Empty, Loaded } from "../../components/States";
import { api, ApiError } from "../../lib/api";
import { formatMomentDay, formatMomentTime, plural } from "../../lib/format";
import type { Envelope, KpiPeriod, Paged } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import { ResearcherPicker, type Person } from "./ResearcherPicker";

type Option = "period_id" | "faculty_id" | "staff_id" | "include_unvalidated";

type Definition = {
  code: string;
  title: string;
  description: string | null;
  /** The choices this report applies. The rest are not offered. */
  options: Option[];
};

type Run = {
  id: number;
  definition: string | null;
  title: string | null;
  status: string;
  row_count: number | null;
  generated_at: string | null;
  expires_at: string | null;
};

const SCOPE = {
  Admin: "the whole university",
  TDPP: "your faculty",
  Lecturer: "your own research",
} as const;

export function ReportsPage() {
  const { user } = useAuth();

  return (
    <Page
      title="Reports"
      lead={user && `Spreadsheets covering ${SCOPE[user.role]}.`}
    >
      <Generate />
      <Section title={user?.role === "Admin" ? "Reports made in ARAMS" : "Reports you have made"} note="A file is kept for 30 days. After that, make the report again.">
        <Runs />
      </Section>
    </Page>
  );
}

function Generate() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === "Admin";
  const [code, setCode] = useState("");
  const [period, setPeriod] = useState("");
  const [faculty, setFaculty] = useState("");
  const [person, setPerson] = useState<Person | null>(null);
  const [unvalidated, setUnvalidated] = useState(false);

  const definitions = useQuery({
    queryKey: ["reports", "definitions"],
    queryFn: () => api.get<Envelope<Definition[]>>("/reports/definitions"),
    staleTime: 10 * 60_000,
  });
  const periods = useQuery({
    queryKey: ["kpi", "periods"],
    queryFn: () => api.get<Envelope<KpiPeriod[]>>("/kpi/periods"),
    staleTime: 10 * 60_000,
  });
  const faculties = useQuery({
    queryKey: ["admin", "faculties"],
    queryFn: () => api.get<Envelope<{ id: number; code: string; name: string }[]>>("/admin/faculties"),
    enabled: isAdmin,
  });

  const definition = definitions.data?.data.find((option) => option.code === code);
  const offers = (option: Option) => definition?.options.includes(option) ?? false;

  const generate = useMutation({
    mutationFn: () =>
      api.post<Envelope<Run>>("/reports/runs", {
        code,
        format: "CSV",
        parameters: {
          ...(offers("period_id") && period && { period_id: Number(period) }),
          ...(offers("faculty_id") && faculty && { faculty_id: Number(faculty) }),
          ...(offers("staff_id") && person && { staff_id: person.id }),
          ...(offers("include_unvalidated") && unvalidated && { include_unvalidated: true }),
        },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["reports", "runs"] }),
  });


  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        generate.mutate();
      }}
    >
      <FormSection title="Make a report" note="It opens in Excel, Google Sheets or any other spreadsheet.">
        <Field label="Report" hint={definition?.description}>
          <Select value={code} onChange={(event) => {
              setCode(event.target.value);
              generate.reset();
            }}>
            <option value="">Choose one</option>
            {definitions.data?.data.map((definition) => (
              <option key={definition.code} value={definition.code}>
                {definition.title}
              </option>
            ))}
          </Select>
        </Field>
        {user?.role !== "Lecturer" && offers("staff_id") && (
          <ResearcherPicker
            selected={person}
            onSelect={setPerson}
            optional={!isAdmin}
            error={generate.error instanceof ApiError ? generate.error.errors?.["parameters.staff_id"]?.[0] : undefined}
          />
        )}
        <div className="grid gap-5 empty:hidden sm:grid-cols-2">
          {offers("period_id") && (
            <Field label="Period" optional>
              <Select value={period} onChange={(event) => setPeriod(event.target.value)}>
                <option value="">All time</option>
                {periods.data?.data.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {isAdmin && offers("faculty_id") && (
            <Field label="Faculty" optional>
              <Select value={faculty} onChange={(event) => setFaculty(event.target.value)}>
                <option value="">Every faculty</option>
                {faculties.data?.data.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name} ({option.code})
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
        {offers("include_unvalidated") && (
          <Checkbox
            label="Include records that are not approved yet"
            checked={unvalidated}
            onChange={(event) => setUnvalidated(event.target.checked)}
          />
        )}
        <FormError error={generate.error ?? definitions.error} />
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" variant="primary" disabled={generate.isPending}>
            {generate.isPending ? "Making the report" : "Make the report"}
          </Button>
          <p role="status" className="text-ink-2">
            {generate.isSuccess && `Ready, with ${plural(generate.data.data.row_count ?? 0, "row")}. It is listed below.`}
          </p>
        </div>
      </FormSection>
    </form>
  );
}

function Runs() {
  const { page, set } = useListParams();
  const [now] = useState(() => Date.now());
  const runs = useQuery({
    queryKey: ["reports", "runs", page],
    queryFn: () => api.get<Paged<Run>>("/reports/runs", { page }),
    placeholderData: keepPreviousData,
  });

  const download = useMutation({
    mutationFn: async (run: Run) => {
      const url = URL.createObjectURL(await api.download(`/reports/runs/${run.id}/download`));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${run.definition ?? "report"}-${run.id}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    },
  });

  return (
    <>
      {download.error && (
        <div className="mt-4">
          <FormError error={download.error} />
        </div>
      )}
      <Loaded query={runs} loading="Loading your reports">
        {({ data, meta }) =>
          data.length === 0 ? (
            <Empty title="No report has been made yet">Choose one above. It will be listed here to download.</Empty>
          ) : (
            <>
            <Entries label="Reports">
              {data.map((run) => {
                const expired = run.expires_at !== null && Date.parse(run.expires_at) < now;

                return (
                  <Entry
                    key={run.id}
                    margin={
                      run.generated_at && (
                        <>
                          {formatMomentDay(run.generated_at)}
                          <span className="md:block"> {formatMomentTime(run.generated_at)}</span>
                        </>
                      )
                    }
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                      <div>
                        <p className="font-semibold">{run.title ?? run.definition}</p>
                        <p className="text-ink-2">
                          {run.status === "FAILED"
                            ? "This report could not be made. Try making it again."
                            : expired
                              ? "The file has been removed. Make the report again to download it."
                              : plural(run.row_count ?? 0, "row")}
                        </p>
                      </div>
                      {run.status === "READY" && !expired && (
                        <Button
                          size="sm"
                          aria-label={`Download ${run.title ?? "report"}`}
                          disabled={download.isPending && download.variables?.id === run.id}
                          onClick={() => download.mutate(run)}
                        >
                          Download
                        </Button>
                      )}
                    </div>
                  </Entry>
                );
              })}
            </Entries>
            <Pager meta={meta} onPage={(next) => set({ page: String(next) })} />
            </>
          )
        }
      </Loaded>
    </>
  );
}
