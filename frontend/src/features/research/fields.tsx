import type { ReactElement } from "react";
import { Field, Input, Select } from "../../components/Form";
import type { ApiError } from "../../lib/api";

export type Option = { id: number; code: string; label: string };

export type References = Record<
  | "levels"
  | "roles"
  | "funders"
  | "income_categories"
  | "ip_types"
  | "ip_registration_statuses"
  | "publication_types"
  | "author_roles"
  | "indexings"
  | "award_types"
  | "award_levels"
  | "external_id_providers"
  | "positions"
  | "researcher_statuses",
  Option[]
>;

/** Form values as typed. They become numbers and nulls only when sent. */
export type Values = Record<string, string>;

export type FormProps = {
  values: Values;
  set: (name: string, value: string) => void;
  error: ApiError | null;
};

type Common = {
  form: FormProps;
  name: string;
  label: string;
  hint?: string;
  optional?: boolean;
  className?: string;
};

export function TextField({
  form,
  name,
  label,
  hint,
  optional,
  className,
  ...input
}: Common & Omit<React.InputHTMLAttributes<HTMLInputElement>, "form" | "name" | "value" | "onChange">) {
  return (
    <Field label={label} hint={hint} optional={optional} className={className} error={form.error?.fieldError(name)}>
      <Input {...input} name={name} value={form.values[name] ?? ""} onChange={(e) => form.set(name, e.target.value)} />
    </Field>
  );
}

export function ChoiceField({
  form,
  name,
  label,
  hint,
  optional,
  className,
  options,
}: Common & { options: Option[] }): ReactElement {
  return (
    <Field label={label} hint={hint} optional={optional} className={className} error={form.error?.fieldError(name)}>
      <Select name={name} value={form.values[name] ?? ""} onChange={(e) => form.set(name, e.target.value)}>
        <option value="">{optional ? "Not given" : "Choose one"}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export const numberOrNull = (value: string | undefined) => (value ? Number(value) : null);
export const textOrNull = (value: string | undefined) => value?.trim() || null;
