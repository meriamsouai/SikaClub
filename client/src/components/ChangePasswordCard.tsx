import { useState, type FormEvent } from "react";
import { Alert } from "./Alert";
import { PasswordField } from "./PasswordField";
import { useLanguage } from "../context/LanguageContext";
import { translateError } from "../i18n/translations";
import { ApiError, changePassword } from "../lib/api";

type ChangePasswordCardProps = {
  defaultOpen?: boolean;
};

export function ChangePasswordCard({ defaultOpen = false }: ChangePasswordCardProps) {
  const { messages } = useLanguage();
  const [open, setOpen] = useState(defaultOpen);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<ApiError | string | null>(null);
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function closeForm() {
    setOpen(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setError(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);

    if (newPassword.length < 8) {
      setError(messages.errors.passwordTooShort);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(messages.auth.passwordMismatch);
      return;
    }

    setSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      closeForm();
      setSaved(true);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err
          : new ApiError(messages.dashboard.passwordFailed),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
      <div className="flex flex-col justify-between gap-4 border-b border-sika-yellow/40 bg-gradient-to-r from-sika-yellow-soft/70 to-white px-5 py-5 sm:flex-row sm:items-center sm:px-6">
        <div>
          <h2 className="text-lg font-bold text-ink">{messages.dashboard.changePassword}</h2>
          <p className="mt-1 text-sm leading-5 text-muted">{messages.dashboard.passwordDescription}</p>
        </div>
        {!open ? (
          <button
            type="button"
            onClick={() => {
              setSaved(false);
              setError(null);
              setOpen(true);
            }}
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-sika-red/20 bg-white px-4 text-sm font-semibold text-sika-red-dark shadow-sm transition hover:bg-sika-yellow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sika-red/30"
          >
            {messages.dashboard.changePassword}
          </button>
        ) : null}
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        {saved ? <Alert tone="success">{messages.dashboard.passwordSaved}</Alert> : null}
        {open ? (
          <form className="space-y-4" onSubmit={handleSubmit}>
            {error ? (
              <Alert>
                {typeof error === "string"
                  ? error
                  : translateError(error.code, error.message, messages)}
              </Alert>
            ) : null}
            <PasswordField
              label={messages.dashboard.currentPassword}
              name="currentPassword"
              autoComplete="current-password"
              value={currentPassword}
              onChange={setCurrentPassword}
              disabled={submitting}
              required
              requiredMark
              showLabel={messages.auth.showPassword}
              hideLabel={messages.auth.hidePassword}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <PasswordField
                label={messages.auth.newPassword}
                name="newPassword"
                autoComplete="new-password"
                value={newPassword}
                onChange={setNewPassword}
                disabled={!currentPassword || submitting}
                required
                requiredMark
                showLabel={messages.auth.showPassword}
                hideLabel={messages.auth.hidePassword}
              />
              <PasswordField
                label={messages.auth.confirmPassword}
                name="confirmPassword"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                disabled={!currentPassword || submitting}
                required
                requiredMark
                showLabel={messages.auth.showPassword}
                hideLabel={messages.auth.hidePassword}
              />
            </div>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-sika-red px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-sika-red-dark disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? messages.dashboard.savingPassword : messages.dashboard.savePassword}
              </button>
              <button
                type="button"
                onClick={closeForm}
                disabled={submitting}
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink transition hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-60"
              >
                {messages.dashboard.cancel}
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </section>
  );
}
