import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/Dialog";
import { Checkbox, Field, Select } from "../../components/Form";
import { Pager, SearchInput, useListParams } from "../../components/Pager";
import { Empty, Loaded } from "../../components/States";
import { api } from "../../lib/api";
import { formatDate, formatNumber, plural } from "../../lib/format";
import type { Envelope, KpiAssignment, KpiPeriod, Paged } from "../../types/api";
import { AssignDialog } from "./AssignDialog";
import { Outcome } from "./Progress";

export type Researcher = {
  id: number;
  full_name: string;
  staff_no: string;
  assignments: {
    id: number;
    measure: string | null;
    target: number;
    achieved: number;
    status: KpiAssignment["status"];
    deadline: string | null;
  }[];
};

type Removal = { id: number; measure: string; name: string };

/** The list is scoped on the server from the appointment, not from this page. */
export function FacultyTargets() {
  const queryClient = useQueryClient();
  const { get, page, set } = useListParams();
  const search = get("search");
  const period = get("period");

  // Kept by id across pages and searches, so a selection can be built up.
  const [chosen, setChosen] = useState<Map<number, string>>(new Map());
  const [assigning, setAssigning] = useState(false);
  const [removing, setRemoving] = useState<Removal | null>(null);
  const [message, setMessage] = useState("");

  const periods = useQuery({
    queryKey: ["kpi", "periods"],
    queryFn: () => api.get<Envelope<KpiPeriod[]>>("/kpi/periods"),
    staleTime: 10 * 60_000,
  });
  const staff = useQuery({
    queryKey: ["kpi", "assignable-staff", { search, period, page }],
    queryFn: () => api.get<Paged<Researcher>>("/kpi/assignable-staff", { search, period_id: period, page }),
    placeholderData: keepPreviousData,
  });

  const remove = useMutation({
    mutationFn: (removal: Removal) => api.delete(`/kpi/assignments/${removal.id}`),
    onSuccess: (_, removal) => {
      void queryClient.invalidateQueries({ queryKey: ["kpi"] });
      setMessage(`Removed “${removal.measure}” from ${removal.name}.`);
      setRemoving(null);
    },
  });

  function choose(people: Researcher[], on: boolean) {
    setChosen((current) => {
      const next = new Map(current);
      people.forEach((person) => (on ? next.set(person.id, person.full_name) : next.delete(person.id)));
      return next;
    });
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <Field label="Search by name or staff number" optional className="[&_label>span]:sr-only">
          <SearchInput value={search} onSearch={(value) => set({ search: value })} />
        </Field>
        <Field label="Show targets for" optional className="[&_label>span]:sr-only">
          <Select value={period} onChange={(event) => set({ period: event.target.value })}>
            <option value="">Every period</option>
            {periods.data?.data.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <p role="status" className={message ? "rounded-ctl bg-brand-soft px-4 py-3 font-semibold text-brand-deep" : "sr-only"}>
        {message}
      </p>

      <Loaded query={staff} loading="Loading researchers">
        {({ data: people, meta }) =>
          people.length === 0 ? (
            search ? (
              <Empty
                title={`Nobody matches “${search}”`}
                action={<Button onClick={() => set({ search: null })}>Clear the search</Button>}
              />
            ) : (
              <Empty title="No lecturer is affiliated with your faculty">
                An administrator keeps the staff list up to date.
              </Empty>
            )
          ) : (
            <div aria-busy={staff.isPlaceholderData}>
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b-2 border-brand pb-2">
                <Checkbox
                  label={`Choose everyone on this page (${people.length})`}
                  checked={people.every((person) => chosen.has(person.id))}
                  onChange={(event) => choose(people, event.target.checked)}
                />
                <p className="text-ink-2">{plural(meta.total, "researcher")}</p>
              </div>

              <ul>
                {people.map((person) => (
                  <li
                    key={person.id}
                    className="grid gap-x-8 gap-y-2 border-b border-rule py-3 md:grid-cols-[20rem_minmax(0,1fr)]"
                  >
                    <Checkbox
                      label={
                        <>
                          <span className="font-semibold">{person.full_name}</span>{" "}
                          <span className="text-ink-3">{person.staff_no}</span>
                        </>
                      }
                      checked={chosen.has(person.id)}
                      onChange={(event) => choose([person], event.target.checked)}
                    />
                    {person.assignments.length === 0 ? (
                      <p className="self-center text-ink-3">No target{period && " in this period"}</p>
                    ) : (
                      <ul className="flex flex-col gap-1">
                        {person.assignments.map((assignment) => (
                          <li key={assignment.id} className="flex flex-wrap items-center gap-x-4">
                            <span className="min-w-0">
                              {assignment.measure}:{" "}
                              <span className="tabular-nums">
                                {formatNumber(assignment.achieved)} of {formatNumber(assignment.target)}
                              </span>
                              {assignment.deadline && (
                                <span className="text-ink-3">, due {formatDate(assignment.deadline)}</span>
                              )}
                            </span>
                            <Outcome status={assignment.status} />
                            <Button
                              size="sm"
                              variant="quiet"
                              className="ml-auto"
                              aria-label={`Remove ${assignment.measure} from ${person.full_name}`}
                              onClick={() => {
                                remove.reset();
                                setRemoving({
                                  id: assignment.id,
                                  measure: assignment.measure ?? "this target",
                                  name: person.full_name,
                                });
                              }}
                            >
                              Remove
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
              <Pager meta={meta} onPage={(next) => set({ page: String(next) })} />
            </div>
          )
        }
      </Loaded>

      {chosen.size > 0 && (
        <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t-2 border-brand bg-white px-4 py-4 md:mx-0">
          <p className="font-semibold">{plural(chosen.size, "researcher")} chosen</p>
          <div className="flex gap-3">
            <Button variant="quiet" onClick={() => setChosen(new Map())}>
              Choose nobody
            </Button>
            <Button variant="primary" onClick={() => setAssigning(true)}>
              Set a target
            </Button>
          </div>
        </div>
      )}

      {assigning && (
        <AssignDialog
          people={chosen}
          periods={(periods.data?.data ?? []).filter((option) => !option.is_locked)}
          onClose={() => setAssigning(false)}
          onDone={(count) => {
            setAssigning(false);
            setChosen(new Map());
            setMessage(`The target is set for ${plural(count, "researcher")}. Each has been notified.`);
          }}
        />
      )}

      {removing && (
        <ConfirmDialog
          title="Remove this target?"
          confirm="Remove the target"
          working="Removing"
          danger
          pending={remove.isPending}
          error={remove.error}
          onClose={() => setRemoving(null)}
          onConfirm={() => remove.mutate(removing)}
        >
          <p>
            {removing.name} will no longer be measured on “{removing.measure}”. Their research records are not affected.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
