import { useState, type FormEvent } from "react";
import { Alert } from "./Alert";
import { PasswordField } from "./PasswordField";
import { useLanguage } from "../context/LanguageContext";
import { translateError } from "../i18n/translations";
import { ApiError, changePassword } from "../lib/api";

export function ChangePasswordCard() {
  const { messages } = useLanguage();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<ApiError | string | null>(null);
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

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
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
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
      <div className="border-b border-line bg-slate-50 px-5 py-5 sm:px-6">
        <div>
          <h2 className="text-lg font-bold text-ink">{messages.dashboard.changePassword}</h2>
          <p className="mt-1 text-sm leading-5 text-muted">{messages.dashboard.passwordDescription}</p>
        </div>
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        {saved ? <Alert tone="success">{messages.dashboard.passwordSaved}</Alert> : null}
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
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[#8B4A32] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#6C1A1A] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? messages.dashboard.savingPassword : messages.dashboard.savePassword}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
