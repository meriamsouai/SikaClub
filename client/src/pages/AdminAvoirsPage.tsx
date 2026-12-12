import { useCallback, useEffect, useState } from "react";
import { Alert } from "../components/Alert";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useLanguage } from "../context/LanguageContext";
import { ApiError, getPendingAvoirs, getReviewedAvoirs, resolveMediaUrl, reviewAvoir } from "../lib/api";
import { formatPoints } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { PublicAvoir } from "../types";

type AvoirTab = "pending" | "history";
type AvoirAction = { type: "approve" | "reject"; avoir: PublicAvoir };

function statusClass(status: PublicAvoir["status"]) {
  if (status === "approved") return "bg-emerald-50 text-emerald-800";
  if (status === "pending") return "bg-amber-50 text-amber-900";
  return "bg-red-50 text-red-800";
}

export function AdminAvoirsPage() {
  const { locale, messages } = useLanguage();
  const copy = messages.admin;
  const [tab, setTab] = useState<AvoirTab>("pending");
  const [pending, setPending] = useState<PublicAvoir[]>([]);
  const [reviewed, setReviewed] = useState<PublicAvoir[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [action, setAction] = useState<AvoirAction | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pendingResult, reviewedResult] = await Promise.all([getPendingAvoirs(), getReviewedAvoirs()]);
      setPending(pendingResult.avoirs);
      setReviewed(reviewedResult.avoirs);
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [copy.loadFailed, messages]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runAction() {
    if (!action) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await reviewAvoir(action.avoir.id, action.type, note.trim());
      setNotice(result.message);
      setPending((current) => current.filter((item) => item.id !== action.avoir.id));
      setReviewed((current) => [result.avoir, ...current.filter((item) => item.id !== action.avoir.id)]);
      setAction(null);
      setNote("");
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.actionFailed);
    } finally {
      setBusy(false);
    }
  }

  const entries = tab === "pending" ? pending : reviewed;

  return (
    <div className="space-y-5">
      <AdminPageHeader title={copy.avoirs} description={copy.avoirsDescription} />
      <div className="inline-flex gap-1 rounded-xl border border-sika-yellow/50 bg-sika-yellow-soft/70 p-1.5">
        <button
          type="button"
          onClick={() => setTab("pending")}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "pending" ? "bg-white text-[#6C1A1A] shadow-sm" : "text-muted"}`}
        >
          {copy.invoicesPendingTab} {pending.length ? `(${pending.length})` : ""}
        </button>
        <button
          type="button"
          onClick={() => setTab("history")}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "history" ? "bg-white text-[#6C1A1A] shadow-sm" : "text-muted"}`}
        >
          {copy.invoicesHistoryTab}
        </button>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {loading ? (
        <p className="text-sm text-muted">{messages.nav.loading}</p>
      ) : entries.length === 0 ? (
        <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">
          {tab === "pending" ? copy.noPendingAvoirs : copy.noReviewedAvoirs}
        </p>
      ) : (
        <div className="space-y-4">
          {entries.map((avoir) => (
            <article key={avoir.id} className="rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-[#6C1A1A]">{avoir.reference}</p>
                  <h2 className="mt-1 font-semibold text-ink">
                    {avoir.userName} · {avoir.companyName}
                  </h2>
                  <p className="text-sm text-muted">
                    {messages.avoirs.originalInvoice}: {avoir.originalInvoiceReference ?? "—"}
                  </p>
                  <p className="text-xs text-muted">{new Date(avoir.createdAt).toLocaleString("fr-FR")}</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClass(avoir.status)}`}>
                  {messages.avoirs.statusLabels[avoir.status]}
                </span>
              </div>
              <ul className="mt-3 space-y-1 rounded-lg bg-canvas p-3 text-sm text-ink">
                {avoir.products.map((product) => (
                  <li key={`${avoir.id}-${product.productId}`}>
                    {product.productName} · {product.quantity} {product.quantityUnit}
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {avoir.fileUrls.map((url, index) => (
                  <a
                    key={url}
                    href={resolveMediaUrl(url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-semibold text-[#6C1A1A] hover:underline"
                  >
                    {messages.avoirs.file} {index + 1}
                  </a>
                ))}
                {avoir.status === "approved" ? (
                  <span className="text-sm font-semibold text-ink">
                    {messages.avoirs.pointsDeducted}: {formatPoints(avoir.pointsDeducted, locale)}
                  </span>
                ) : null}
              </div>
              {avoir.adminNote ? (
                <p className="mt-2 text-sm text-muted">{messages.avoirs.reviewNote}: {avoir.adminNote}</p>
              ) : null}
              {tab === "pending" ? (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setNote("");
                      setAction({ type: "approve", avoir });
                    }}
                    className="rounded-md bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {copy.approve}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setNote("");
                      setAction({ type: "reject", avoir });
                    }}
                    className="rounded-md border border-line px-3 py-2 text-sm font-semibold text-ink hover:bg-canvas disabled:opacity-60"
                  >
                    {copy.reject}
                  </button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={action?.type === "approve"}
        title={copy.confirmTitle}
        message={copy.approveAvoirConfirm}
        confirmLabel={copy.approve}
        cancelLabel={copy.cancel}
        busy={busy}
        note={{
          label: messages.avoirs.reviewNote,
          placeholder: messages.invoices.adminNotePlaceholder,
          value: note,
          onChange: setNote,
        }}
        onCancel={() => {
          if (!busy) setAction(null);
        }}
        onConfirm={() => void runAction()}
      />
      <ConfirmDialog
        open={action?.type === "reject"}
        title={copy.reject}
        message={copy.rejectAvoirConfirm}
        confirmLabel={copy.reject}
        cancelLabel={copy.cancel}
        busy={busy}
        tone="danger"
        note={{
          label: messages.invoices.rejectReason,
          placeholder: messages.invoices.adminNotePlaceholder,
          value: note,
          onChange: setNote,
        }}
        onCancel={() => {
          if (!busy) setAction(null);
        }}
        onConfirm={() => void runAction()}
      />
    </div>
  );
}
