import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Button, ButtonLink } from "../../components/Button";
import { Checkbox, Field, FormError, Select } from "../../components/Form";
import { FormSection, Page } from "../../components/Page";
import { Empty, LoadError, Loading } from "../../components/States";
import { api, ApiError } from "../../lib/api";
import { today, TYPES, typeLabel } from "../../lib/format";
import type { Envelope, RecordDetail, ResearchRecord } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import {
  ChoiceField,
  numberOrNull,
  TextField,
  textOrNull,
  type FormProps,
  type References,
  type Values,
} from "./fields";
import { GrantPicker, type GrantProject } from "./GrantPicker";

type Extras = { indexings: number[]; project: GrantProject | null };

const COLLABORATION = [
  { name: "national_collaboration", label: "With another institution in Malaysia" },
  { name: "international_collaboration", label: "With an institution abroad" },
  { name: "industries_collaboration", label: "With industry" },
  { name: "student_author", label: "A student is among the authors" },
];

/** What each kind of record sends. The server checks all of it again. */
function payloadFor(type: string, v: Values, { indexings, project }: Extras): Record<string, unknown> {
  switch (type) {
    case "PUBLICATION":
      return {
        title: v.title,
        journal_name: textOrNull(v.journal_name),
        issn: textOrNull(v.issn),
        pub_year: numberOrNull(v.pub_year),
        volume: textOrNull(v.volume),
        issue: textOrNull(v.issue),
        pages: textOrNull(v.pages),
        quartile: v.quartile || "N/A",
        doi: textOrNull(v.doi),
        publication_type_id: numberOrNull(v.publication_type_id),
        author_role_id: numberOrNull(v.author_role_id),
        indexing_ids: indexings,
        ...Object.fromEntries(COLLABORATION.map(({ name }) => [name, v[name] === "true"])),
      };
    case "GRANT":
      return {
        grant_project_id: project?.id ?? null,
        grant_role_id: numberOrNull(v.grant_role_id),
        allocated_amount: numberOrNull(v.allocated_amount),
      };
    case "RESEARCH_INCOME":
      return {
        source_name: v.source_name,
        income_category_id: numberOrNull(v.income_category_id),
        amount: numberOrNull(v.amount),
        year_received: numberOrNull(v.year_received),
        received_on: textOrNull(v.received_on),
        grant_project_id: project?.id ?? null,
      };
    case "IP_RECORD":
      return {
        title: v.title,
        ip_type_id: numberOrNull(v.ip_type_id),
        ip_registration_status_id: numberOrNull(v.ip_registration_status_id),
        ip_number: textOrNull(v.ip_number),
        filing_date: textOrNull(v.filing_date),
        grant_date: textOrNull(v.grant_date),
      };
    default:
      return {
        title: v.title,
        award_type_id: numberOrNull(v.award_type_id),
        award_level_id: numberOrNull(v.award_level_id),
        organiser: textOrNull(v.organiser),
        award_year: numberOrNull(v.award_year),
      };
  }
}

/** Saved values, as the form holds them. Timestamps become plain dates. */
function valuesFrom(detail: Record<string, unknown>): Values {
  return Object.fromEntries(
    Object.entries(detail)
      .filter(([, value]) => ["string", "number", "boolean"].includes(typeof value))
      .map(([key, value]) => [key, /_(date|on)$/.test(key) ? String(value).slice(0, 10) : String(value)]),
  );
}

export function NewRecordPage() {
  const { user } = useAuth();

  if (!user?.staff) {
    return (
      <Page title="Add a record" back={{ to: "/research", label: "the list" }}>
        <Empty title="Your account has no staff profile">
          Research is recorded against a staff profile. An administrator can add one to your account.
        </Empty>
      </Page>
    );
  }
  return <RecordForm />;
}

export function EditRecordPage() {
  const { id } = useParams<{ id: string }>();
  const record = useQuery({
    queryKey: ["research-records", "one", Number(id)],
    queryFn: () => api.get<Envelope<RecordDetail>>(`/research-records/${id}`),
  });

  if (!record.data) {
    return (
      <Page title="Edit the record">
        {record.isError ? (
          <LoadError error={record.error} onRetry={() => record.refetch()} />
        ) : (
          <Loading label="Loading the record" />
        )}
      </Page>
    );
  }

  const data = record.data.data;

  if (!data.may.edit) {
    return (
      <Page title={data.display_title} tabTitle="Edit" back={{ to: `/submissions/${data.submission?.id}`, label: "the record" }}>
        <Empty title="This record cannot be edited now">
          Only its author can edit it, and only while it is a draft or has been returned for changes.
        </Empty>
      </Page>
    );
  }
  return <RecordForm key={data.id} record={data} />;
}

function RecordForm({ record }: { record?: RecordDetail }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();

  const type = record?.type ?? params.get("type") ?? "PUBLICATION";
  const thisYear = today().slice(0, 4);

  const [values, setValues] = useState<Values>(() =>
    record ? valuesFrom(record.detail) : { pub_year: thisYear, year_received: thisYear, award_year: thisYear },
  );
  const [indexings, setIndexings] = useState<number[]>((record?.detail.indexing_ids as number[] | undefined) ?? []);
  const [project, setProject] = useState<GrantProject | null>(
    (record?.detail.grant_project as GrantProject | null | undefined) ?? null,
  );

  const references = useQuery({
    queryKey: ["reference-data"],
    queryFn: () => api.get<Envelope<References>>("/reference-data"),
    staleTime: 10 * 60_000,
  });

  const save = useMutation({
    mutationFn: () => {
      const payload = payloadFor(type, values, { indexings, project });
      return record
        ? api.put<Envelope<ResearchRecord>>(`/research-records/${record.id}`, payload)
        : api.post<Envelope<ResearchRecord>>("/research-records", { type, ...payload });
    },
    onSuccess: ({ data }) => {
      void queryClient.invalidateQueries();
      navigate(`/submissions/${data.submission?.id}`, {
        state: { flash: record ? "Your changes are saved." : "Saved as a draft. Check it, then submit it for validation." },
      });
    },
  });

  const error = save.error instanceof ApiError ? save.error : null;
  const form: FormProps = { values, set: (name, value) => setValues((v) => ({ ...v, [name]: value })), error };
  const back = record
    ? { to: `/submissions/${record.submission?.id}`, label: "the record" }
    : { to: "/research", label: "the list" };

  return (
    <Page
      title={record ? "Edit the record" : "Add a record"}
      lead={record ? record.display_title : "It is saved as a draft. Nobody reviews it until you submit it."}
      back={back}
    >
      {references.isError && <LoadError error={references.error} onRetry={() => references.refetch()} />}
      {references.isPending && <Loading label="Loading the form" />}
      {references.data && (
        <form
          className="flex flex-col gap-12"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          <FormSection title="Kind of record">
            {record ? (
              <p>{typeLabel(type)}. To change the kind, delete this draft and add a new record.</p>
            ) : (
              <Field label="What are you recording?">
                <Select value={type} onChange={(event) => setParams({ type: event.target.value }, { replace: true })}>
                  {TYPES.map((option) => (
                    <option key={option.code} value={option.code}>
                      {option.one}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </FormSection>

          <TypeFields
            type={type}
            form={form}
            references={references.data.data}
            indexings={indexings}
            setIndexings={setIndexings}
            project={project}
            setProject={setProject}
          />

          <div className="grid gap-x-12 lg:grid-cols-[17rem_minmax(0,1fr)]">
            <div className="flex max-w-2xl flex-col gap-5 lg:col-start-2">
              <FormError error={save.error} />
              <div className="flex flex-wrap gap-3">
                <Button type="submit" variant="primary" disabled={save.isPending}>
                  {save.isPending ? "Saving" : record ? "Save the changes" : "Save as a draft"}
                </Button>
                <ButtonLink to={back.to} variant="quiet">
                  Cancel
                </ButtonLink>
              </div>
            </div>
          </div>
        </form>
      )}
    </Page>
  );
}

function YearField({ form, name, label, hint }: { form: FormProps; name: string; label: string; hint?: string }) {
  return (
    <TextField
      form={form}
      name={name}
      label={label}
      hint={hint}
      type="number"
      inputMode="numeric"
      min={1950}
      max={Number(today().slice(0, 4)) + 1}
    />
  );
}

function TypeFields({
  type,
  form,
  references,
  indexings,
  setIndexings,
  project,
  setProject,
}: {
  type: string;
  form: FormProps;
  references: References;
  indexings: number[];
  setIndexings: (update: (current: number[]) => number[]) => void;
  project: GrantProject | null;
  setProject: (project: GrantProject | null) => void;
}) {
  switch (type) {
    case "PUBLICATION":
      return (
        <>
          <FormSection title="The work" note="The year decides which KPI period it counts toward.">
            <TextField form={form} name="title" label="Title" maxLength={500} />
            <TextField form={form} name="journal_name" label="Journal, conference or publisher" optional />
            <div className="grid gap-5 sm:grid-cols-2">
              <YearField form={form} name="pub_year" label="Year published" />
              <ChoiceField form={form} name="publication_type_id" label="Type" options={references.publication_types} optional />
              <ChoiceField form={form} name="author_role_id" label="Your role" options={references.author_roles} optional />
            </div>
          </FormSection>
          <FormSection title="How to find it" note="Your TDPP uses these to confirm the work.">
            <TextField
              form={form}
              name="doi"
              label="DOI"
              hint="For example 10.1000/182. One DOI can be recorded only once."
              optional
            />
            <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
              <TextField form={form} name="volume" label="Volume" optional />
              <TextField form={form} name="issue" label="Issue" optional />
              <TextField form={form} name="pages" label="Pages" optional />
              <TextField form={form} name="issn" label="ISSN" optional />
            </div>
          </FormSection>
          <FormSection title="Standing" note="A paper indexed in two places counts for targets that ask for either.">
            <fieldset>
              <legend className="font-semibold">Indexed in</legend>
              <div className="mt-1 grid sm:grid-cols-2">
                {references.indexings.map((indexing) => (
                  <Checkbox
                    key={indexing.id}
                    label={indexing.label}
                    checked={indexings.includes(indexing.id)}
                    onChange={(event) =>
                      setIndexings((current) =>
                        event.target.checked ? [...current, indexing.id] : current.filter((id) => id !== indexing.id),
                      )
                    }
                  />
                ))}
              </div>
            </fieldset>
            <Field label="Quartile" className="max-w-60" error={form.error?.fieldError("quartile")}>
              <Select value={form.values.quartile ?? "N/A"} onChange={(event) => form.set("quartile", event.target.value)}>
                <option value="N/A">Not ranked</option>
                {["Q1", "Q2", "Q3", "Q4"].map((quartile) => (
                  <option key={quartile}>{quartile}</option>
                ))}
              </Select>
            </Field>
            <fieldset>
              <legend className="font-semibold">Collaboration</legend>
              <div className="mt-1">
                {COLLABORATION.map(({ name, label }) => (
                  <Checkbox
                    key={name}
                    label={label}
                    checked={form.values[name] === "true"}
                    onChange={(event) => form.set(name, String(event.target.checked))}
                  />
                ))}
              </div>
            </fieldset>
          </FormSection>
        </>
      );

    case "GRANT":
      return (
        <>
          <FormSection title="The grant" note="A grant is recorded once and shared by everyone on it.">
            <GrantPicker
              selected={project}
              onSelect={setProject}
              references={references}
              error={form.error?.fieldError("grant_project_id") && "Choose the grant, or register it."}
            />
          </FormSection>
          <FormSection title="Your part in it">
            <div className="grid gap-5 sm:grid-cols-2">
              <ChoiceField form={form} name="grant_role_id" label="Your role" options={references.roles} />
              <TextField
                form={form}
                name="allocated_amount"
                label="Your allocation in RM"
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                optional
              />
            </div>
          </FormSection>
        </>
      );

    case "RESEARCH_INCOME":
      return (
        <FormSection title="The income" note="The year decides which KPI period it counts toward.">
          <TextField form={form} name="source_name" label="Received from" hint="The funder or company." />
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField form={form} name="amount" label="Amount in RM" type="number" min="0.01" step="0.01" inputMode="decimal" />
            <ChoiceField form={form} name="income_category_id" label="Category" options={references.income_categories} />
            <YearField form={form} name="year_received" label="Year received" />
            <TextField form={form} name="received_on" label="Exact date received" type="date" optional />
          </div>
          <GrantPicker selected={project} onSelect={setProject} references={references} optional />
        </FormSection>
      );

    case "IP_RECORD":
      return (
        <FormSection title="The property" note="The filing date decides which KPI period it counts toward. You can add it later.">
          <TextField form={form} name="title" label="Title" maxLength={500} />
          <div className="grid gap-5 sm:grid-cols-2">
            <ChoiceField form={form} name="ip_type_id" label="Type" options={references.ip_types} />
            <ChoiceField
              form={form}
              name="ip_registration_status_id"
              label="Registration status"
              options={references.ip_registration_statuses}
              optional
            />
            <TextField form={form} name="filing_date" label="Date filed" type="date" optional />
            <TextField form={form} name="grant_date" label="Date granted" type="date" optional />
          </div>
          <TextField form={form} name="ip_number" label="Registration number" hint="The MyIPO reference." optional />
        </FormSection>
      );

    default:
      return (
        <FormSection title="The award" note="The year decides which KPI period it counts toward.">
          <TextField form={form} name="title" label="Name of the award" maxLength={500} />
          <TextField form={form} name="organiser" label="Given by" optional />
          <div className="grid gap-5 sm:grid-cols-2">
            <ChoiceField form={form} name="award_type_id" label="Type" options={references.award_types} optional />
            <ChoiceField form={form} name="award_level_id" label="Level" options={references.award_levels} optional />
            <YearField form={form} name="award_year" label="Year received" />
          </div>
        </FormSection>
      );
  }
}
