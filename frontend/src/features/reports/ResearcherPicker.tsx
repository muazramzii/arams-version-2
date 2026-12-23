import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../components/Button";
import { Field } from "../../components/Form";
import { SearchInput } from "../../components/Pager";
import { LoadError } from "../../components/States";
import { api } from "../../lib/api";
import type { Paged } from "../../types/api";

export type Person = { id: number; full_name: string; staff_no: string };

/** Search for one researcher among those the signed-in person may report on. */
export function ResearcherPicker({
  selected,
  onSelect,
  optional,
  error,
}: {
  selected: Person | null;
  onSelect: (person: Person | null) => void;
  /** Left empty, the report is about the person making it. */
  optional: boolean;
  error?: string;
}) {
  const [search, setSearch] = useState("");
  const people = useQuery({
    queryKey: ["reports", "researchers", search],
    queryFn: () => api.get<Paged<Person>>("/kpi/assignable-staff", { search, per_page: 6 }),
    enabled: !selected && search.length >= 2,
  });

  if (selected) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-ctl bg-mist px-4 py-3">
        <p>
          <span className="font-semibold">{selected.full_name}</span>{" "}
          <span className="text-ink-3">{selected.staff_no}</span>
        </p>
        <Button size="sm" onClick={() => onSelect(null)}>
          Choose someone else
        </Button>
      </div>
    );
  }

  const results = people.data?.data ?? [];

  return (
    <div className="flex flex-col gap-3">
      <Field
        label="Researcher"
        optional={optional}
        error={error}
        hint={
          optional
            ? "Type a name or staff number. Leave it empty for your own research."
            : "Type a name or staff number, then choose the person."
        }
      >
        <SearchInput value={search} onSearch={setSearch} required={false} />
      </Field>
      {people.isError && <LoadError error={people.error} onRetry={() => people.refetch()} />}
      {people.data && (
        <div role="status">
          {results.length === 0 ? (
            <p className="text-ink-2">Nobody matches “{search}”.</p>
          ) : (
            <ul className="border-t border-rule">
              {results.map((person) => (
                <li key={person.id} className="border-b border-rule">
                  <button
                    type="button"
                    onClick={() => onSelect(person)}
                    className="flex w-full flex-wrap gap-x-2 px-3 py-3 text-left hover:bg-mist active:bg-brand-soft"
                  >
                    <span className="font-semibold text-brand">{person.full_name}</span>
                    <span className="text-ink-3">{person.staff_no}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
