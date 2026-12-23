import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../components/Button";
import { Dialog, DialogActions } from "../../components/Dialog";
import { Field, FormError, Select } from "../../components/Form";
import { Loaded } from "../../components/States";
import { api, ApiError } from "../../lib/api";
import type { Envelope } from "../../types/api";
import type { Unit } from "./AdminPage";

type Candidate = { id: number; full_name: string; staff_no: string; serving: number[] };

export function AppointDialog({
  unit,
  onClose,
  onDone,
}: {
  unit: Unit;
  onClose: () => void;
  onDone: (name: string) => void;
}) {
  const [staffId, setStaffId] = useState("");

  const staff = useQuery({
    queryKey: ["admin", "appointable-staff"],
    queryFn: () => api.get<Envelope<Candidate[]>>("/admin/appointable-staff"),
  });

  const appoint = useMutation({
    mutationFn: () => api.post(`/admin/faculties/${unit.id}/leaders`, { staff_profile_id: Number(staffId) }),
    onSuccess: () =>
      onDone(staff.data?.data.find((person) => String(person.id) === staffId)?.full_name ?? "The new TDPP"),
  });

  const error = appoint.error instanceof ApiError ? appoint.error : null;

  return (
    <Dialog title={`Appoint a TDPP for ${unit.code}`} onClose={onClose}>
      <Loaded query={staff} loading="Finding who can be appointed">
        {({ data }) => {
          const candidates = data.filter((person) => !person.serving.includes(unit.id));

          return candidates.length === 0 ? (
            <>
              <p className="text-ink-2">
                Nobody else holds the TDPP role. Find the person under Accounts, change their role to TDPP, then appoint them
                here.
              </p>
              <DialogActions>
                <Button onClick={onClose}>Close</Button>
              </DialogActions>
            </>
          ) : (
            <form
              className="flex flex-col gap-5"
              onSubmit={(event) => {
                event.preventDefault();
                appoint.mutate();
              }}
            >
              <p className="text-ink-2">
                They will be able to validate every submission from {unit.name}. Only people who hold the TDPP role are listed.
              </p>
              <Field label="Person" error={error?.fieldError("staff_profile_id")}>
                <Select value={staffId} onChange={(event) => setStaffId(event.target.value)}>
                  <option value="">Choose one</option>
                  {candidates.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.full_name} ({person.staff_no}){person.serving.length > 0 ? ", already serving another unit" : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <FormError error={appoint.error} />
              <DialogActions>
                <Button onClick={onClose}>Cancel</Button>
                <Button type="submit" variant="primary" disabled={appoint.isPending}>
                  {appoint.isPending ? "Appointing" : "Appoint"}
                </Button>
              </DialogActions>
            </form>
          );
        }}
      </Loaded>
    </Dialog>
  );
}
