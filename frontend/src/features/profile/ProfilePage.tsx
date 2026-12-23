import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/Dialog";
import { Field, FormError, Input } from "../../components/Form";
import { Facts, FormSection, Page } from "../../components/Page";
import { Loaded, LoadError, Loading } from "../../components/States";
import { api, ApiError } from "../../lib/api";
import { formatDate } from "../../lib/format";
import type { Envelope } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import {
  ChoiceField,
  numberOrNull,
  TextField,
  textOrNull,
  type FormProps,
  type References,
  type Values,
} from "../research/fields";

type Profile = {
  staff_no: string;
  full_name: string;
  title: string | null;
  phone: string | null;
  specialisation: string | null;
  cv_url: string | null;
  has_photo: boolean;
  position_id: number | null;
  researcher_status_id: number | null;
  faculty: { code: string; name: string; since: string | null } | null;
  external_ids: { provider_id: number; value: string }[];
};

export function ProfilePage() {
  const { user } = useAuth();

  return (
    <Page title="My profile" lead={user?.email}>
      {user?.staff ? (
        <StaffProfile />
      ) : (
        <p className="max-w-prose">This account has no staff profile, so there is only a password to manage.</p>
      )}
      <Password />
    </Page>
  );
}

function StaffProfile() {
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => api.get<Envelope<Profile>>("/profile") });
  const references = useQuery({
    queryKey: ["reference-data"],
    queryFn: () => api.get<Envelope<References>>("/reference-data"),
    staleTime: 10 * 60_000,
  });

  return (
    <Loaded query={profile} loading="Loading your profile">
      {({ data }) => (
        <>
          {references.isError && <LoadError error={references.error} onRetry={() => references.refetch()} />}
          {references.isPending && <Loading label="Loading the form" />}
          {references.data && (
            <>
              <Details profile={data} references={references.data.data} />
              <Identifiers profile={data} references={references.data.data} />
            </>
          )}
          <Photo hasPhoto={data.has_photo} />
          <FormSection title="Appointment" note="An administrator keeps these up to date.">
            <Facts
              items={[
                { label: "Staff number", value: data.staff_no },
                { label: "Faculty", value: data.faculty && `${data.faculty.name} (${data.faculty.code})` },
                { label: "Since", value: data.faculty?.since ? formatDate(data.faculty.since) : null },
              ]}
            />
          </FormSection>
        </>
      )}
    </Loaded>
  );
}

function SaveRow({ children, saved }: { children: ReactNode; saved: string | false }) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      {children}
      <p role="status" className="font-semibold text-brand">
        {saved}
      </p>
    </div>
  );
}

function Details({ profile, references }: { profile: Profile; references: References }) {
  const queryClient = useQueryClient();
  const { refresh } = useAuth();
  const [values, setValues] = useState<Values>({
    full_name: profile.full_name,
    title: profile.title ?? "",
    phone: profile.phone ?? "",
    specialisation: profile.specialisation ?? "",
    cv_url: profile.cv_url ?? "",
    position_id: String(profile.position_id ?? ""),
    researcher_status_id: String(profile.researcher_status_id ?? ""),
  });

  const save = useMutation({
    mutationFn: () =>
      api.put("/profile", {
        full_name: values.full_name,
        title: textOrNull(values.title),
        phone: textOrNull(values.phone),
        specialisation: textOrNull(values.specialisation),
        cv_url: textOrNull(values.cv_url),
        position_id: numberOrNull(values.position_id),
        researcher_status_id: numberOrNull(values.researcher_status_id),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      // The name is also shown in the page header.
      return refresh();
    },
  });

  const form: FormProps = {
    values,
    set: (name, value) => {
      save.reset();
      setValues((v) => ({ ...v, [name]: value }));
    },
    error: save.error instanceof ApiError ? save.error : null,
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <FormSection title="About you" note="Your name appears on every record you submit.">
        <div className="grid gap-5 sm:grid-cols-[9rem_minmax(0,1fr)]">
          <TextField form={form} name="title" label="Title" maxLength={50} optional />
          <TextField form={form} name="full_name" label="Full name" maxLength={191} autoComplete="name" />
        </div>
        <TextField form={form} name="specialisation" label="Field of expertise" maxLength={255} optional />
        <div className="grid gap-5 sm:grid-cols-2">
          <ChoiceField form={form} name="position_id" label="Position" options={references.positions} optional />
          <ChoiceField
            form={form}
            name="researcher_status_id"
            label="Researcher status"
            options={references.researcher_statuses}
            optional
          />
          <TextField form={form} name="phone" label="Phone" type="tel" autoComplete="tel" maxLength={30} optional />
          <TextField form={form} name="cv_url" label="Link to your CV" type="url" maxLength={255} optional />
        </div>
        <FormError error={save.error} />
        <SaveRow saved={save.isSuccess && "Saved"}>
          <Button type="submit" variant="primary" disabled={save.isPending}>
            {save.isPending ? "Saving" : "Save your details"}
          </Button>
        </SaveRow>
      </FormSection>
    </form>
  );
}

function Identifiers({ profile, references }: { profile: Profile; references: References }) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Values>(() =>
    Object.fromEntries(profile.external_ids.map((id) => [String(id.provider_id), id.value])),
  );

  const save = useMutation({
    mutationFn: () =>
      api.put("/profile/external-ids", {
        ids: Object.entries(values)
          .filter(([, value]) => value.trim() !== "")
          .map(([provider, value]) => ({ provider_id: Number(provider), value: value.trim() })),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["profile"] }),
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <FormSection
        title="Researcher identifiers"
        note="These tell your work apart from that of others with a similar name. Each belongs to one person only."
      >
        <div className="grid gap-5 sm:grid-cols-2">
          {references.external_id_providers.map((provider) => (
            <Field key={provider.id} label={provider.label} optional>
              <Input
                maxLength={191}
                value={values[provider.id] ?? ""}
                onChange={(event) => {
                  save.reset();
                  setValues((v) => ({ ...v, [provider.id]: event.target.value }));
                }}
              />
            </Field>
          ))}
        </div>
        {/* The server names the field by its place in the list, so its own sentence is clearer. */}
        <FormError error={save.error && new Error(save.error.message)} />
        <SaveRow saved={save.isSuccess && "Saved"}>
          <Button type="submit" variant="primary" disabled={save.isPending}>
            {save.isPending ? "Saving" : "Save the identifiers"}
          </Button>
        </SaveRow>
      </FormSection>
    </form>
  );
}

function Photo({ hasPhoto }: { hasPhoto: boolean }) {
  const queryClient = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const [removing, setRemoving] = useState(false);

  // The photo needs the session token, so it cannot be a plain image address.
  const photo = useQuery({
    queryKey: ["profile", "photo"],
    queryFn: () => api.download("/profile/photo"),
    enabled: hasPhoto,
  });

  const changed = () => queryClient.invalidateQueries({ queryKey: ["profile"] });

  const upload = useMutation({
    mutationFn: (chosen: File) => {
      const body = new FormData();
      body.append("photo", chosen);
      return api.post("/profile/photo", body);
    },
    onSuccess: changed,
  });
  const remove = useMutation({
    mutationFn: () => api.delete("/profile/photo"),
    onSuccess: () => {
      setRemoving(false);
      return changed();
    },
  });

  const problem =
    upload.error instanceof ApiError ? new Error(upload.error.fieldError("photo") ?? upload.error.detail) : upload.error;

  return (
    <FormSection title="Photo" note="JPG, PNG or WebP, up to 2 MB.">
      <div className="flex flex-wrap items-center gap-6">
        {hasPhoto && photo.data ? (
          <BlobImage blob={photo.data} />
        ) : (
          <div className="flex size-32 items-center justify-center rounded-ctl bg-mist text-ink-3">
            {hasPhoto && photo.isPending ? "Loading" : "No photo"}
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <input
            ref={file}
            type="file"
            aria-label="Photo file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              if (chosen) upload.mutate(chosen);
              event.target.value = "";
            }}
          />
          <Button disabled={upload.isPending} onClick={() => file.current?.click()}>
            {upload.isPending ? "Uploading" : hasPhoto ? "Change the photo" : "Upload a photo"}
          </Button>
          {hasPhoto && (
            <Button variant="quiet" onClick={() => setRemoving(true)}>
              Remove
            </Button>
          )}
        </div>
      </div>
      <FormError error={problem} />
      {removing && (
        <ConfirmDialog
          title="Remove your photo?"
          confirm="Remove the photo"
          working="Removing"
          danger
          pending={remove.isPending}
          error={remove.error}
          onClose={() => setRemoving(false)}
          onConfirm={() => remove.mutate()}
        >
          <p>You can upload another at any time.</p>
        </ConfirmDialog>
      )}
    </FormSection>
  );
}

function BlobImage({ blob }: { blob: Blob }) {
  const image = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  return <img ref={image} alt="You" width="128" height="128" className="size-32 rounded-ctl object-cover" />;
}

const NO_PASSWORD: Values = { current_password: "", password: "", password_confirmation: "" };

function Password() {
  const [values, setValues] = useState(NO_PASSWORD);

  const save = useMutation({
    mutationFn: () => api.put("/auth/password", values),
    onSuccess: () => setValues(NO_PASSWORD),
  });

  const form: FormProps = {
    values,
    set: (name, value) => {
      save.reset();
      setValues((v) => ({ ...v, [name]: value }));
    },
    error: save.error instanceof ApiError ? save.error : null,
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <FormSection title="Password" note="Changing it signs you out everywhere except here.">
        <TextField
          form={form}
          name="current_password"
          label="Current password"
          type="password"
          autoComplete="current-password"
        />
        <TextField
          form={form}
          name="password"
          label="New password"
          hint="At least 12 characters."
          type="password"
          autoComplete="new-password"
          minLength={12}
        />
        <TextField
          form={form}
          name="password_confirmation"
          label="New password again"
          type="password"
          autoComplete="new-password"
        />
        <FormError error={save.error} />
        <SaveRow saved={save.isSuccess && "Your password is changed"}>
          <Button type="submit" variant="primary" disabled={save.isPending}>
            {save.isPending ? "Changing" : "Change the password"}
          </Button>
        </SaveRow>
      </FormSection>
    </form>
  );
}
