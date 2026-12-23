import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../components/Button";
import { Field, FormError } from "../../components/Form";
import { SearchInput } from "../../components/Pager";
import { LoadError } from "../../components/States";
import { api, ApiError } from "../../lib/api";
import { plural } from "../../lib/format";
import type { Envelope } from "../../types/api";
import { ChoiceField, numberOrNull, TextField, textOrNull, type FormProps, type References, type Values } from "./fields";

export type GrantProject = {
  id: number;
  grant_code: string;
  title: string;
  participants: string[];
  needs_start_date: boolean;
};

/**
 * Search first, register only if it is not there. Two researchers on one grant
 * must attach to one project: ARAMS 1.0 had no such step, so eleven codes were
 * registered twice and their funding was counted more than once.
 */
export function GrantPicker({
  selected,
  onSelect,
  references,
  optional,
  error,
}: {
  selected: GrantProject | null;
  onSelect: (project: GrantProject | null) => void;
  references: References;
  optional?: boolean;
  error?: string;
}) {
  const [search, setSearch] = useState("");
  const [registering, setRegistering] = useState(false);

  const projects = useQuery({
    queryKey: ["grant-projects", search],
    queryFn: () => api.get<Envelope<GrantProject[]>>("/grant-projects", { search, per_page: 6 }),
    enabled: !selected && search.length >= 2,
  });

  if (selected) {
    return (
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-ctl bg-mist px-4 py-3">
        <div className="min-w-0 max-w-prose">
          <p className="text-ink-3">{selected.grant_code}</p>
          <p className="font-serif text-lg font-semibold leading-snug">{selected.title}</p>
          {selected.participants.length > 0 && (
            <p className="mt-1 text-ink-2">Also recorded by {selected.participants.join(", ")}</p>
          )}
          {selected.needs_start_date && (
            <p className="mt-1 text-alert">This grant has no start date, so it cannot count toward a KPI period.</p>
          )}
        </div>
        <Button size="sm" onClick={() => onSelect(null)}>
          Choose another grant
        </Button>
      </div>
    );
  }

  if (registering) {
    return (
      <RegisterGrant
        references={references}
        onCancel={() => setRegistering(false)}
        onDone={(project) => {
          setRegistering(false);
          onSelect(project);
        }}
      />
    );
  }

  const results = projects.data?.data ?? [];

  return (
    <div className="flex flex-col gap-3">
      <Field
        label="Find the grant"
        optional={optional}
        error={error}
        hint="Type its code or part of its title. If a colleague has recorded it, choose the same one."
      >
        <SearchInput value={search} onSearch={setSearch} required={false} />
      </Field>

      {projects.isError && <LoadError error={projects.error} onRetry={() => projects.refetch()} />}
      {projects.data && (
        <div role="status">
          {results.length === 0 ? (
            <p className="text-ink-2">No grant matches “{search}”.</p>
          ) : (
            <ul className="border-t border-rule">
              {results.map((project) => (
                <li key={project.id} className="border-b border-rule">
                  <button
                    type="button"
                    onClick={() => onSelect(project)}
                    className="flex w-full flex-col items-start px-3 py-3 text-left hover:bg-mist active:bg-brand-soft"
                  >
                    <span className="font-semibold text-brand">{project.title}</span>
                    <span className="text-ink-3">
                      {project.grant_code}
                      {project.participants.length > 0 && `, ${plural(project.participants.length, "researcher")}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div>
        <Button size="sm" onClick={() => setRegistering(true)}>
          Register a grant that is not listed
        </Button>
      </div>
    </div>
  );
}

/** Not a form element of its own: it sits inside the record's form. */
function RegisterGrant({
  references,
  onCancel,
  onDone,
}: {
  references: References;
  onCancel: () => void;
  onDone: (project: GrantProject) => void;
}) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Values>({});
  const [missing, setMissing] = useState<ApiError | null>(null);

  const create = useMutation({
    mutationFn: () =>
      api.post<Envelope<Omit<GrantProject, "participants" | "needs_start_date">>>("/grant-projects", {
        grant_code: textOrNull(values.grant_code),
        title: textOrNull(values.title),
        grant_level_id: numberOrNull(values.grant_level_id),
        funder_id: numberOrNull(values.funder_id),
        total_amount: numberOrNull(values.total_amount),
        start_date: textOrNull(values.start_date),
        end_date: textOrNull(values.end_date),
      }),
    onSuccess: ({ data }) => {
      void queryClient.invalidateQueries({ queryKey: ["grant-projects"] });
      onDone({ ...data, participants: [], needs_start_date: !values.start_date });
    },
  });

  const error = missing ?? (create.error instanceof ApiError ? create.error : null);
  const form: FormProps = { values, set: (name, value) => setValues((v) => ({ ...v, [name]: value })), error };

  function register() {
    const errors: Record<string, string[]> = {};
    if (!values.grant_code?.trim()) errors.grant_code = ["Enter the grant code."];
    if (!values.title?.trim()) errors.title = ["Enter the grant title."];

    if (Object.keys(errors).length > 0) {
      setMissing(new ApiError(422, "Incomplete", "Some details are missing.", errors));
      return;
    }
    setMissing(null);
    create.mutate();
  }

  return (
    <fieldset className="flex flex-col gap-5 rounded-ctl bg-mist p-5">
      <legend className="sr-only">Register a grant</legend>
      <p className="font-serif text-xl font-semibold">Register a grant</p>
      <TextField form={form} name="grant_code" label="Grant code" hint="As printed on the award letter." required={false} />
      <TextField form={form} name="title" label="Grant title" required={false} />
      <div className="grid gap-5 sm:grid-cols-2">
        <ChoiceField form={form} name="grant_level_id" label="Level" options={references.levels} optional />
        <ChoiceField form={form} name="funder_id" label="Funder" options={references.funders} optional />
        <TextField
          form={form}
          name="total_amount"
          label="Total amount in RM"
          type="number"
          min={0}
          step="0.01"
          inputMode="decimal"
          optional
        />
        <span className="hidden sm:block" />
        <TextField form={form} name="start_date" label="Start date" type="date" optional />
        <TextField form={form} name="end_date" label="End date" type="date" optional />
      </div>
      <p className="text-ink-2">A grant counts toward the KPI period its start date falls in.</p>
      <FormError error={error} />
      <div className="flex flex-wrap gap-3">
        <Button variant="primary" disabled={create.isPending} onClick={register}>
          {create.isPending ? "Registering" : "Register the grant"}
        </Button>
        <Button onClick={onCancel}>Back to search</Button>
      </div>
    </fieldset>
  );
}
