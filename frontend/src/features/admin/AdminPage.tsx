import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button, ButtonLink } from "../../components/Button";
import { ConfirmDialog } from "../../components/Dialog";
import { Entries, Entry, Page, Section } from "../../components/Page";
import { useListParams } from "../../components/Pager";
import { Empty, Loaded } from "../../components/States";
import { api } from "../../lib/api";
import { formatDate, plural } from "../../lib/format";
import type { Envelope } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import { Accounts } from "./Accounts";
import { AppointDialog } from "./AppointDialog";

export type Unit = {
  id: number;
  code: string;
  name: string;
  staff_count: number;
  leaders: { id: number; staff_id: number; name: string | null; valid_from: string | null }[];
  needs_tdpp: boolean;
};

type DataQuality = {
  total_missing: number;
  approvals_without_approver: number;
  archived_staff: number;
};

export function AdminPage() {
  const { user } = useAuth();

  if (user?.role !== "Admin") {
    return (
      <Page title="Administration">
        <Empty title="Only an administrator can open this page">
          Ask an ARAMS administrator if you need an account or an appointment changed.
        </Empty>
      </Page>
    );
  }

  return (
    <Page title="Administration" lead="Who validates for each unit, who can sign in, and what the data still lacks.">
      <Units />
      <Accounts ownId={user.id} />
      <Quality />
    </Page>
  );
}

function Units() {
  const queryClient = useQueryClient();
  const { get, set } = useListParams();
  const [ending, setEnding] = useState<{ id: number; name: string; unit: string; last: boolean } | null>(null);
  const [message, setMessage] = useState("");

  const units = useQuery({
    queryKey: ["admin", "faculties"],
    queryFn: () => api.get<Envelope<Unit[]>>("/admin/faculties"),
  });

  const end = useMutation({
    mutationFn: (id: number) => api.delete(`/admin/faculty-leaders/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      setMessage(`${ending?.name} no longer validates for ${ending?.unit}.`);
      setEnding(null);
    },
  });

  const appointing = units.data?.data.find((unit) => String(unit.id) === get("appoint"));

  return (
    <Section title="Units and their TDPP" note="Only a TDPP appointed to a unit can validate its submissions.">
      <p role="status" className={message ? "mt-4 rounded-ctl bg-brand-soft px-4 py-3 font-semibold text-brand-deep" : "sr-only"}>
        {message}
      </p>
      <Loaded query={units} loading="Loading the units">
        {({ data }) => (
          <Entries label="Units">
            {/* A unit that nobody can validate for is the reason to be here. */}
            {[...data]
              .sort((a, b) => Number(b.needs_tdpp) - Number(a.needs_tdpp) || a.code.localeCompare(b.code))
              .map((unit) => (
                <Entry key={unit.id} margin={<span className="font-semibold text-ink">{unit.code}</span>}>
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                    <div className="min-w-0 max-w-2xl">
                      <p>
                        {unit.name} <span className="text-ink-3">({plural(unit.staff_count, "person", "people")})</span>
                      </p>
                      {unit.needs_tdpp && <p className="font-semibold text-alert">Nobody can validate its submissions</p>}
                      {unit.leaders.length > 0 && (
                        <ul>
                          {unit.leaders.map((leader) => (
                            <li key={leader.id} className="flex flex-wrap items-center gap-x-3">
                              <span>
                                <strong>{leader.name}</strong>
                                {leader.valid_from && (
                                  <span className="text-ink-3">, since {formatDate(leader.valid_from)}</span>
                                )}
                              </span>
                              <Button
                                size="sm"
                                variant="quiet"
                                aria-label={`End the appointment of ${leader.name} to ${unit.code}`}
                                onClick={() => {
                                  end.reset();
                                  setEnding({
                                    id: leader.id,
                                    name: leader.name ?? "This person",
                                    unit: unit.code,
                                    last: unit.leaders.length === 1,
                                  });
                                }}
                              >
                                End appointment
                              </Button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <Button
                      size="sm"
                      aria-label={`Appoint a TDPP for ${unit.code}`}
                      onClick={() => set({ appoint: String(unit.id) })}
                    >
                      Appoint a TDPP
                    </Button>
                  </div>
                </Entry>
              ))}
          </Entries>
        )}
      </Loaded>

      {appointing && (
        <AppointDialog
          unit={appointing}
          onClose={() => set({ appoint: null })}
          onDone={(name) => {
            void queryClient.invalidateQueries();
            setMessage(`${name} can now validate for ${appointing.code}.`);
            set({ appoint: null });
          }}
        />
      )}

      {ending && (
        <ConfirmDialog
          title="End this appointment?"
          confirm="End the appointment"
          working="Ending"
          danger
          pending={end.isPending}
          error={end.error}
          onClose={() => setEnding(null)}
          onConfirm={() => end.mutate(ending.id)}
        >
          <p>
            {ending.name} will no longer be able to validate submissions from {ending.unit}. Decisions already made stay as
            they are.
          </p>
          {ending.last && (
            <p className="font-semibold text-alert">
              Nobody else is appointed to {ending.unit}, so its submissions will wait until you appoint someone.
            </p>
          )}
        </ConfirmDialog>
      )}
    </Section>
  );
}

function Quality() {
  const quality = useQuery({
    queryKey: ["admin", "data-quality"],
    queryFn: () => api.get<Envelope<DataQuality>>("/admin/data-quality"),
  });

  return (
    <Section title="What the data still lacks">
      <Loaded query={quality} loading="Checking the data">
        {({ data }) => (
          <Entries>
            <Entry margin="No date">
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <p className="max-w-prose">
                  {plural(data.total_missing, "record has", "records have")} no date. Such a record counts in totals, but
                  not toward a KPI period.
                </p>
                {data.total_missing > 0 && (
                  <ButtonLink to="/research?view=all&needs_date=1" size="sm">
                    Show {data.total_missing === 1 ? "it" : "them"}
                  </ButtonLink>
                )}
              </div>
            </Entry>
            <Entry margin="No approver">
              <p className="max-w-prose">
                {plural(data.approvals_without_approver, "approval does", "approvals do")} not say who approved. ARAMS 1.0
                did not record it, and it cannot be recovered.
              </p>
            </Entry>
          </Entries>
        )}
      </Loaded>
    </Section>
  );
}
