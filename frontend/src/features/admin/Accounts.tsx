import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/Dialog";
import { Field, Select } from "../../components/Form";
import { Section } from "../../components/Page";
import { Pager, SearchInput, useListParams } from "../../components/Pager";
import { Empty, Loaded } from "../../components/States";
import { api } from "../../lib/api";
import { plural } from "../../lib/format";
import type { Paged, Role } from "../../types/api";

type Account = {
  id: number;
  email: string;
  role: Role;
  is_active: boolean;
  full_name: string | null;
  staff_no: string | null;
  is_archived: boolean;
};

type Change = { account: Account; role: Role } | { account: Account; active: boolean };

const ROLES: Role[] = ["Lecturer", "TDPP", "Admin"];

export function Accounts({ ownId }: { ownId: number }) {
  const queryClient = useQueryClient();
  const { get, page, set } = useListParams();
  const search = get("search");
  const role = get("role");
  const [change, setChange] = useState<Change | null>(null);
  const [message, setMessage] = useState("");

  const accounts = useQuery({
    queryKey: ["admin", "users", { search, role, page }],
    queryFn: () => api.get<Paged<Account>>("/admin/users", { search, role, page }),
    placeholderData: keepPreviousData,
  });

  const save = useMutation({
    mutationFn: (next: Change) =>
      "role" in next
        ? api.put(`/admin/users/${next.account.id}/role`, { role: next.role })
        : api.put(`/admin/users/${next.account.id}/activation`, { is_active: next.active }),
    onSuccess: (_, next) => {
      void queryClient.invalidateQueries();
      const name = nameOf(next.account);
      setMessage(
        "role" in next
          ? `${name} now has the ${next.role} role.`
          : next.active
            ? `${name} can sign in again.`
            : `${name} can no longer sign in.`,
      );
      setChange(null);
    },
  });

  function ask(next: Change) {
    save.reset();
    setChange(next);
  }

  return (
    <Section title="Accounts">
      <div className="grid gap-4 pt-5 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <Field label="Search by name or email" optional className="[&_label>span]:sr-only">
          <SearchInput value={search} onSearch={(value) => set({ search: value })} />
        </Field>
        <Field label="Role" optional className="[&_label>span]:sr-only">
          <Select value={role} onChange={(event) => set({ role: event.target.value })}>
            <option value="">Every role</option>
            {ROLES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
      </div>

      <p role="status" className={message ? "mt-4 rounded-ctl bg-brand-soft px-4 py-3 font-semibold text-brand-deep" : "sr-only"}>
        {message}
      </p>

      <Loaded query={accounts} loading="Loading the accounts">
        {({ data, meta }) =>
          data.length === 0 ? (
            <Empty
              title="No account matches"
              action={<Button onClick={() => set({ search: null, role: null })}>Clear the search</Button>}
            />
          ) : (
            <div aria-busy={accounts.isPlaceholderData}>
              <p className="pt-4 text-ink-2">{plural(meta.total, "account")}</p>
              <ul>
                {data.map((account) => (
                  <li
                    key={account.id}
                    className="grid items-center gap-x-6 gap-y-2 border-b border-rule py-3 md:grid-cols-[minmax(0,1fr)_10rem_9rem]"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {nameOf(account)}
                        {!account.is_active && <span className="text-alert">, cannot sign in</span>}
                        {account.is_archived && <span className="font-normal text-ink-3">, left the university</span>}
                      </p>
                      {account.full_name && <p className="break-words text-ink-3">{account.email}</p>}
                    </div>
                    {account.id === ownId ? (
                      <p className="text-ink-3 md:col-span-2">Your own account ({account.role})</p>
                    ) : (
                      <>
                        <Select
                          aria-label={`Role of ${nameOf(account)}`}
                          value={account.role}
                          onChange={(event) => ask({ account, role: event.target.value as Role })}
                        >
                          {ROLES.map((option) => (
                            <option key={option}>{option}</option>
                          ))}
                        </Select>
                        <Button
                          size="sm"
                          aria-label={`${account.is_active ? "Deactivate" : "Activate"} ${nameOf(account)}`}
                          onClick={() => ask({ account, active: !account.is_active })}
                        >
                          {account.is_active ? "Deactivate" : "Activate"}
                        </Button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
              <Pager meta={meta} onPage={(next) => set({ page: String(next) })} />
            </div>
          )
        }
      </Loaded>

      {change && (
        <ConfirmDialog
          {...wording(change)}
          pending={save.isPending}
          error={save.error}
          onClose={() => setChange(null)}
          onConfirm={() => save.mutate(change)}
        >
          <Consequences change={change} />
        </ConfirmDialog>
      )}
    </Section>
  );
}

const nameOf = (account: Account) => account.full_name ?? account.email;

function wording(change: Change) {
  const name = nameOf(change.account);

  if ("role" in change) {
    return { title: `Make ${name} ${change.role === "Admin" ? "an" : "a"} ${change.role}?`, confirm: "Change the role", working: "Changing" };
  }
  return change.active
    ? { title: `Let ${name} sign in again?`, confirm: "Activate", working: "Activating" }
    : { title: `Stop ${name} from signing in?`, confirm: "Deactivate", working: "Deactivating", danger: true };
}

function Consequences({ change }: { change: Change }) {
  if (!("role" in change)) {
    return change.active ? (
      <p>They keep the role and the records they had.</p>
    ) : (
      <p>They will be signed out now. Their research records stay, and still count.</p>
    );
  }

  return (
    <>
      <p>They will be signed out, and will see the new role when they sign in again.</p>
      {change.role === "TDPP" && <p>The role alone does not let them validate. Appoint them to a unit afterwards.</p>}
      {change.role === "Admin" && <p>They will be able to change every account, but not to approve or reject research.</p>}
      {change.account.role === "TDPP" && (
        <p className="font-semibold text-alert">Any unit they are appointed to will lose them as its TDPP.</p>
      )}
    </>
  );
}
