import { useEffect, useState, type FormEvent } from "react";
import { Alert } from "../components/Alert";
import { ChangePasswordCard } from "../components/ChangePasswordCard";
import { TextField } from "../components/TextField";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { translateError, translateText } from "../i18n/translations";
import { ApiError } from "../lib/api";
import type { PublicUser, SignupInput } from "../types";

function profileInput(user: PublicUser): SignupInput {
  return {
    firstName: user.firstName,
    surname: user.surname,
    email: user.email,
    phone: user.phone,
    companyName: user.companyName,
  };
}

export function DashboardPage() {
  const { user, updateProfile } = useAuth();
  const { messages } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<SignupInput>(() =>
    user ? profileInput(user) : { firstName: "", surname: "", email: "", phone: "", companyName: "" },
  );
  const [error, setError] = useState<ApiError | string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]> | undefined>();
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) setForm(profileInput(user));
  }, [user]);

  if (!user) return null;
  const currentUser = user;

  function startEditing() {
    setForm(profileInput(currentUser));
    setError(null);
    setFieldErrors(undefined);
    setSaved(false);
    setEditing(true);
  }

  function cancelEditing() {
    setEditing(false);
    setForm(profileInput(currentUser));
    setError(null);
    setFieldErrors(undefined);
  }

  function updateField(field: keyof SignupInput, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      if (!current?.[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setFieldErrors(undefined);
    setSaved(false);

    setSubmitting(true);
    try {
      await updateProfile({
        firstName: form.firstName.trim(),
        surname: form.surname.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        companyName: form.companyName.trim(),
      });
      setEditing(false);
      setSaved(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err);
        setFieldErrors(err.fieldErrors);
      } else {
        setError(new ApiError(messages.dashboard.profileFailed));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="relative overflow-hidden rounded-2xl border border-sika-yellow/60 bg-gradient-to-r from-sika-yellow-soft via-white to-white px-5 py-6 shadow-sm sm:px-7">
        <div aria-hidden="true" className="absolute -right-8 -top-14 h-44 w-44 rounded-full bg-sika-red/5 blur-2xl" />
        <div className="relative">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-sika-red-dark">
            {messages.dashboard.profile}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {user.firstName} {user.surname}
          </h1>
          <p className="mt-1 text-sm text-muted">{user.companyName || user.email}</p>
        </div>
      </header>

      <section className="overflow-hidden rounded-2xl border border-sika-yellow/50 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-4 border-b border-sika-yellow/40 bg-gradient-to-r from-sika-yellow-soft/70 to-white px-5 py-5 sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sika-red text-sm font-bold uppercase text-white">
              {user.firstName.slice(0, 1)}{user.surname.slice(0, 1)}
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-ink">{messages.dashboard.profile}</h2>
              <p className="truncate text-sm text-muted">{user.email}</p>
            </div>
          </div>
          {!editing ? (
            <button
              type="button"
              onClick={startEditing}
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-sika-red/20 bg-white px-4 text-sm font-semibold text-sika-red-dark shadow-sm transition hover:bg-sika-yellow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sika-red/30"
            >
              {messages.dashboard.editProfile}
            </button>
          ) : null}
        </div>

        <div className="p-5 sm:p-6">
          {saved ? (
            <div className="mb-4">
              <Alert tone="success">{messages.dashboard.profileSaved}</Alert>
            </div>
          ) : null}
          {editing ? (
            <form className="space-y-5" onSubmit={handleSubmit}>
              {error ? (
                <Alert>
                  {typeof error === "string"
                    ? error
                    : translateError(error.code, error.message, messages)}
                </Alert>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label={messages.auth.firstName}
                  name="firstName"
                  autoComplete="given-name"
                  value={form.firstName}
                  required
                  requiredMark
                  onChange={(event) => updateField("firstName", event.target.value)}
                  error={fieldErrors?.firstName?.[0] ? translateText(fieldErrors.firstName[0], messages) : undefined}
                />
                <TextField
                  label={messages.auth.surname}
                  name="surname"
                  autoComplete="family-name"
                  value={form.surname}
                  required
                  requiredMark
                  onChange={(event) => updateField("surname", event.target.value)}
                  error={fieldErrors?.surname?.[0] ? translateText(fieldErrors.surname[0], messages) : undefined}
                />
                <TextField
                  label={messages.auth.email}
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  required
                  requiredMark
                  onChange={(event) => updateField("email", event.target.value)}
                  error={fieldErrors?.email?.[0] ? translateText(fieldErrors.email[0], messages) : undefined}
                />
                <TextField
                  label={messages.dashboard.phone}
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  value={form.phone}
                  required
                  requiredMark
                  onChange={(event) => updateField("phone", event.target.value)}
                  error={fieldErrors?.phone?.[0] ? translateText(fieldErrors.phone[0], messages) : undefined}
                />
                <TextField
                  className="sm:col-span-2"
                  label={`${messages.auth.company} (${messages.auth.optional})`}
                  name="companyName"
                  autoComplete="organization"
                  value={form.companyName}
                  onChange={(event) => updateField("companyName", event.target.value)}
                  error={fieldErrors?.companyName?.[0] ? translateText(fieldErrors.companyName[0], messages) : undefined}
                />
              </div>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg bg-sika-red px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-sika-red-dark disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? messages.dashboard.savingProfile : messages.dashboard.saveProfile}
                </button>
                <button
                  type="button"
                  onClick={cancelEditing}
                  disabled={submitting}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {messages.dashboard.cancel}
                </button>
              </div>
            </form>
          ) : (
            <dl className="grid gap-3 sm:grid-cols-2">
              {[
                [messages.auth.firstName, user.firstName],
                [messages.auth.surname, user.surname],
                [messages.auth.email, user.email],
                [messages.dashboard.phone, user.phone],
                [messages.auth.company, user.companyName || "—"],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-line/80 bg-canvas/60 px-4 py-3">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
                  <dd className="mt-1 break-words text-sm font-medium text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </section>

      <ChangePasswordCard />
    </div>
  );
}
