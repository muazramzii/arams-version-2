import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../components/Button";
import { Dialog, DialogActions } from "../../components/Dialog";
import { Field, FormError, Select } from "../../components/Form";
import { api, ApiError } from "../../lib/api";
import { plural } from "../../lib/format";
import type { Envelope, KpiPeriod } from "../../types/api";
import { ChoiceField, numberOrNull, TextField, textOrNull, type FormProps, type Values } from "../research/fields";

type Measure = { id: number; code: string; label: string; source_kind: string; unit: string | null };

export function AssignDialog({
  people,
  periods,
  onClose,
  onDone,
}: {
  people: Map<number, string>;
  periods: KpiPeriod[];
  onClose: () => void;
  onDone: (count: number) => void;
}) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Values>({});

  const measures = useQuery({
    queryKey: ["kpi", "measures"],
    queryFn: () => api.get<Envelope<Measure[]>>("/kpi/measures"),
    staleTime: 10 * 60_000,
  });

  // Only what is counted from research records can be credited by itself.
  const options = (measures.data?.data ?? []).filter((measure) => measure.source_kind === "RESEARCH_RECORD");
  const forPublications = options.find((measure) => String(measure.id) === values.kpi_measure_id)?.code === "PUBLICATION_COUNT";

  const assign = useMutation({
    mutationFn: () =>
      api.post<Envelope<{ assigned: number }>>("/kpi/assign-many", {
        staff_profile_ids: [...people.keys()],
        kpi_period_id: numberOrNull(values.kpi_period_id),
        kpi_measure_id: numberOrNull(values.kpi_measure_id),
        target_value: numberOrNull(values.target_value),
        deadline: textOrNull(values.deadline),
        description: textOrNull(values.description),
        quartile: forPublications ? textOrNull(values.quartile) : null,
        indexing_code: forPublications ? textOrNull(values.indexing_code) : null,
      }),
    onSuccess: ({ data }) => {
      void queryClient.invalidateQueries({ queryKey: ["kpi"] });
      onDone(data.assigned);
    },
  });

  const error = assign.error instanceof ApiError ? assign.error : null;
  const form: FormProps = { values, set: (name, value) => setValues((v) => ({ ...v, [name]: value })), error };
  const names = [...people.values()];

  return (
    <Dialog title={`Set a target for ${names.length === 1 ? names[0] : plural(names.length, "researcher")}`} onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          assign.mutate();
        }}
      >
        <ChoiceField form={form} name="kpi_measure_id" label="What to measure" options={options} />
        {forPublications && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Quartile" optional>
              <Select value={values.quartile ?? ""} onChange={(event) => form.set("quartile", event.target.value)}>
                <option value="">Any</option>
                {["Q1", "Q2", "Q3", "Q4"].map((quartile) => (
                  <option key={quartile}>{quartile}</option>
                ))}
              </Select>
            </Field>
            <Field label="Indexed in" optional>
              <Select value={values.indexing_code ?? ""} onChange={(event) => form.set("indexing_code", event.target.value)}>
                <option value="">Any</option>
                <option value="SCOPUS">Scopus</option>
                <option value="WOS">Web of Science</option>
                <option value="MYCITE">MyCite</option>
              </Select>
            </Field>
          </div>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <ChoiceField form={form} name="kpi_period_id" label="Period" options={periods} />
          <TextField form={form} name="target_value" label="Target" type="number" min="1" step="1" inputMode="numeric" />
        </div>
        <TextField
          form={form}
          name="deadline"
          label="Deadline"
          hint="ARAMS reminds them 30 days, 7 days and 1 day before."
          type="date"
          optional
        />
        <TextField form={form} name="description" label="Note to the researcher" maxLength={255} optional />
        <p className="text-ink-2">Approved work already dated inside the period counts at once.</p>
        <FormError error={assign.error ?? measures.error} />
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={assign.isPending}>
            {assign.isPending ? "Setting the target" : "Set the target"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
