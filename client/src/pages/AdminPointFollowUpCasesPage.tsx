import { useCallback, useEffect, useState } from "react";
import { Alert } from "../components/Alert";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useLanguage } from "../context/LanguageContext";
import { ApiError, getAdminPointFollowUpCases, resolvePointFollowUpCase } from "../lib/api";
import { formatPoints } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { AdminPointFollowUpCase } from "../types";

type CaseTab = "open" | "resolved";
type CaseAction = {
  pointCase: AdminPointFollowUpCase;
  resolution: "deduct" | "outside" | "waived";
};

export function AdminPointFollowUpCasesPage() {
  const { locale, messages } = useLanguage();
  const copy = messages.admin;
  const [tab, setTab] = useState<CaseTab>("open");
  const [openCases, setOpenCases] = useState<AdminPointFollowUpCase[]>([]);
  const [resolvedCases, setResolvedCases] = useState<AdminPointFollowUpCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [action, setAction] = useState<CaseAction | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [openResult, resolvedResult] = await Promise.all([
        getAdminPointFollowUpCases("open"),
        getAdminPointFollowUpCases("resolved"),
      ]);
      setOpenCases(openResult.cases);
      setResolvedCases(resolvedResult.cases);
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.followUpLoadFailed);
    } finally {
      setLoading(false);
    }
  }, [copy.followUpLoadFailed, messages]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runAction() {
    if (!action) return;
    if (action.resolution === "waived" && reason.trim().length === 0) {
      setError(copy.reasonRequired);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await resolvePointFollowUpCase(action.pointCase.id, action.resolution, reason.trim());
      setNotice(result.message);
      setAction(null);
      setReason("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.followUpActionFailed);
    } finally {
      setBusy(false);
    }
  }

  function actionCopy(resolution: CaseAction["resolution"]) {
    if (resolution === "deduct") return copy.deductCaseConfirm;
    if (resolution === "outside") return copy.outsideRecoveryConfirm;
    return copy.waiveCaseConfirm;
  }

  const entries = tab === "open" ? openCases : resolvedCases;

  return (
    <div className="space-y-5">
      <AdminPageHeader title={copy.pointFollowUps} description={copy.pointFollowUpsDescription} />
      <div className="inline-flex gap-1 rounded-xl border border-sika-yellow/50 bg-sika-yellow-soft/70 p-1.5">
        <button
          type="button"
          onClick={() => setTab("open")}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "open" ? "bg-white text-[#6C1A1A] shadow-sm" : "text-muted"}`}
        >
          {copy.pointFollowUps} {openCases.length ? `(${openCases.length})` : ""}
        </button>
        <button
          type="button"
          onClick={() => setTab("resolved")}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "resolved" ? "bg-white text-[#6C1A1A] shadow-sm" : "text-muted"}`}
        >
          {messages.admin.invoicesHistoryTab}
        </button>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {loading ? (
        <p className="text-sm text-muted">{messages.nav.loading}</p>
      ) : entries.length === 0 ? (
        <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">
          {tab === "open" ? copy.noOpenPointFollowUps : copy.noResolvedPointFollowUps}
        </p>
      ) : (
        <div className="space-y-4">
          {entries.map((pointCase) => (
            <article key={pointCase.id} className="rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-[#6C1A1A]">{pointCase.avoirReference}</p>
                  <h2 className="mt-1 font-semibold text-ink">
                    {pointCase.userName} · {pointCase.companyName}
                  </h2>
                  <p className="text-sm text-muted">
                    {messages.avoirs.originalInvoice}: {pointCase.originalInvoiceReference}
                  </p>
                  <p className="text-xs text-muted">{new Date(pointCase.createdAt).toLocaleString("fr-FR")}</p>
                </div>
                {pointCase.status === "open" ? (
                  <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
                    {formatPoints(pointCase.remainingPoints, locale)} {copy.remainingShortfall}
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                    {copy.statusLabels.resolved}
                  </span>
                )}
              </div>

              <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <p className="rounded-lg bg-canvas p-3">
                  <span className="block text-xs text-muted">{copy.initialShortfall}</span>
                  <strong>{formatPoints(pointCase.initialShortfallPoints, locale)}</strong>
                </p>
                <p className="rounded-lg bg-canvas p-3">
                  <span className="block text-xs text-muted">{copy.remainingShortfall}</span>
                  <strong>{formatPoints(pointCase.remainingPoints, locale)}</strong>
                </p>
              </div>

              {pointCase.affectedRedemptions.length ? (
                <div className="mt-3 rounded-lg border border-line p-3">
                  <p className="text-sm font-semibold text-ink">{copy.affectedRedemptions}</p>
                  <ul className="mt-1 space-y-1 text-sm text-muted">
                    {pointCase.affectedRedemptions.map((redemption) => (
                      <li key={redemption.id}>{redemption.reference} · {redemption.giftName}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {pointCase.resolutionReason ? (
                <p className="mt-3 text-sm text-muted">{copy.resolutionReason}: {pointCase.resolutionReason}</p>
              ) : null}
              {pointCase.status === "open" ? (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                  {(["deduct", "outside", "waived"] as const).map((resolution) => (
                    <button
                      key={resolution}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setReason("");
                        setError(null);
                        setAction({ pointCase, resolution });
                      }}
                      className="rounded-md border border-[#6C1A1A]/20 bg-[#F1E2D1] px-3 py-2 text-sm font-semibold text-[#6C1A1A] hover:bg-[#E8D3BB] disabled:opacity-60"
                    >
                      {resolution === "deduct"
                        ? copy.deductAvailable
                        : resolution === "outside"
                          ? copy.outsideRecovery
                          : copy.waiveRemainder}
                    </button>
                  ))}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={Boolean(action)}
        title={copy.followUpConfirmTitle}
        message={action ? actionCopy(action.resolution) : ""}
        confirmLabel={copy.confirm}
        cancelLabel={copy.cancel}
        busy={busy}
        note={action?.resolution === "outside" || action?.resolution === "waived" ? {
          label: copy.resolutionReason,
          placeholder: copy.resolutionReasonPlaceholder,
          value: reason,
          onChange: setReason,
        } : undefined}
        onCancel={() => {
          if (!busy) setAction(null);
        }}
        onConfirm={() => void runAction()}
      />
    </div>
  );
}
