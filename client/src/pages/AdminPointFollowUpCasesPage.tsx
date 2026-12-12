import { useCallback, useEffect, useState } from "react";
import { Alert } from "../components/Alert";
import { useLanguage } from "../context/LanguageContext";
import { ApiError, getAdminPointFollowUpCases, resolvePointFollowUpCase } from "../lib/api";
import { formatPoints } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { AdminPointFollowUpCase } from "../types";

type Resolution = "deduct" | "recovered" | "waived";

export function AdminPointFollowUpCasesPage() {
  const { locale, messages } = useLanguage();
  const copy = messages.admin;
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [cases, setCases] = useState<AdminPointFollowUpCase[]>([]);
  const [resolutions, setResolutions] = useState<Record<string, Resolution>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getAdminPointFollowUpCases(status);
      setCases(result.cases);
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [copy.loadFailed, messages, status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function resolve(item: AdminPointFollowUpCase) {
    const resolution = resolutions[item.id] ?? "deduct";
    const note = notes[item.id] ?? "";
    if (resolution === "waived" && !note.trim()) {
      setError(copy.followUpReason);
      return;
    }
    setBusyId(item.id);
    setError(null);
    setNotice(null);
    try {
      const result = await resolvePointFollowUpCase(item.id, resolution, note);
      setNotice(result.message);
      setCases((current) => current.filter((entry) => entry.id !== item.id));
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.actionFailed);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{copy.pointFollowUps}</h1>
        <p className="mt-1 text-sm text-muted">{copy.pointFollowUpsDescription}</p>
      </header>
      <div className="flex gap-1 overflow-x-auto border-b border-line">
        {(["open", "resolved"] as const).map((nextStatus) => (
          <button
            key={nextStatus}
            type="button"
            onClick={() => setStatus(nextStatus)}
            className={`shrink-0 border-b-2 px-3 py-2 text-sm font-semibold ${
              status === nextStatus ? "border-sika-red text-sika-red-dark" : "border-transparent text-muted"
            }`}
          >
            {nextStatus === "open" ? copy.openCases : copy.resolvedCases}
          </button>
        ))}
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}
      {loading ? <p className="text-sm text-muted">{messages.nav.loading}</p> : cases.length === 0 ? (
        <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">{copy.noFollowUpCases}</p>
      ) : (
        <div className="space-y-4">
          {cases.map((item) => {
            const resolution = resolutions[item.id] ?? "deduct";
            return (
              <article key={item.id} className="space-y-4 rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted">{copy.followUpPartner}</p>
                    <p className="font-semibold">{item.partnerName} · {item.companyName}</p>
                    <p className="text-sm text-muted">{item.email}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted">{copy.followUpMissingPoints}</p>
                    <p className="font-semibold tabular-nums">{formatPoints(item.missingPoints, locale)}</p>
                  </div>
                  <p className="text-sm"><strong>{copy.followUpAvoir}:</strong> {item.avoirReference}</p>
                  <p className="text-sm"><strong>{copy.followUpInvoice}:</strong> {item.originalInvoiceReference}</p>
                  <div className="text-sm sm:col-span-2 lg:col-span-3">
                    <p className="font-semibold">{copy.followUpRedemptions}</p>
                    {item.redemptions.length ? (
                      <ul className="mt-1 list-inside list-disc text-muted">
                        {item.redemptions.map((redemption) => (
                          <li key={redemption.id}>{redemption.reference} · {redemption.giftName}</li>
                        ))}
                      </ul>
                    ) : <p className="text-muted">—</p>}
                  </div>
                </div>
                <p className="text-xs text-muted">
                  {new Date(item.createdAt).toLocaleString(locale === "fr" ? "fr-FR" : "en-GB")}
                </p>
                {item.status === "open" ? (
                  <div className="grid gap-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-3">
                    <label className="text-sm font-medium">
                      {copy.followUpAction}
                      <select
                        value={resolution}
                        onChange={(event) => setResolutions((current) => ({
                          ...current,
                          [item.id]: event.target.value as Resolution,
                        }))}
                        className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3"
                      >
                        <option value="deduct">{copy.followUpDeduct}</option>
                        <option value="recovered">{copy.followUpRecovered}</option>
                        <option value="waived">{copy.followUpWaive}</option>
                      </select>
                    </label>
                    <label className="text-sm font-medium">
                      {resolution === "waived" ? copy.followUpReason : copy.followUpNote}
                      <input
                        value={notes[item.id] ?? ""}
                        required={resolution === "waived"}
                        onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))}
                        className="mt-1 h-10 w-full rounded-md border border-line px-3"
                        placeholder={copy.followUpNotePlaceholder}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void resolve(item)}
                      className="h-10 rounded-md bg-sika-red px-4 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2 sm:justify-self-start lg:col-span-1"
                    >
                      {busyId === item.id ? copy.saving : copy.followUpResolve}
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
