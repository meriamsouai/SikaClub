import { useCallback, useEffect, useState } from "react";
import { Alert } from "../components/Alert";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useLanguage } from "../context/LanguageContext";
import {
  ApiError,
  approveInvoice,
  getPendingInvoices,
  getReviewedInvoices,
  rejectInvoice,
  resolveMediaUrl,
} from "../lib/api";
import { formatPoints, formatTnd } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { AdminInvoice, InvoiceStatus } from "../types";

type AdminInvoiceTab = "pending" | "history";
type PendingAction =
  | { type: "approve"; invoice: AdminInvoice }
  | { type: "reject"; invoice: AdminInvoice };

function statusBadgeClass(status: InvoiceStatus) {
  if (status === "approved") return "bg-emerald-50 text-emerald-800";
  if (status === "pending") return "bg-amber-50 text-amber-900";
  return "bg-red-50 text-red-800";
}

export function AdminInvoicesPage() {
  const { locale, messages } = useLanguage();
  const [tab, setTab] = useState<AdminInvoiceTab>("pending");
  const [pending, setPending] = useState<AdminInvoice[]>([]);
  const [reviewed, setReviewed] = useState<AdminInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [invoiceAmounts, setInvoiceAmounts] = useState<Record<string, string>>({});
  const [invoiceDates, setInvoiceDates] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pendingResult, reviewedResult] = await Promise.all([
        getPendingInvoices(),
        getReviewedInvoices(),
      ]);
      setPending(pendingResult.invoices);
      setInvoiceDates(
        Object.fromEntries(pendingResult.invoices.map((invoice) => [invoice.id, invoice.invoiceDate ?? ""])),
      );
      setReviewed(reviewedResult.invoices);
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : messages.admin.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [messages]);

  useEffect(() => {
    void load();
  }, [load]);

  function closeDialog() {
    if (busy) return;
    setPendingAction(null);
    setRejectNote("");
  }

  async function runPendingAction() {
    if (!pendingAction) return;
    const { invoice, type } = pendingAction;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result =
        type === "approve"
          ? await approveInvoice(
              invoice.id,
              invoiceAmounts[invoice.id] ?? "",
              invoiceDates[invoice.id] ?? "",
            )
          : await rejectInvoice(invoice.id, rejectNote.trim());
      setMessage(result.message);
      setPending((current) => current.filter((item) => item.id !== invoice.id));
      setReviewed((current) => [result.invoice, ...current.filter((item) => item.id !== invoice.id)]);
      setPendingAction(null);
      setRejectNote("");
      setInvoiceAmounts((current) => {
        const next = { ...current };
        delete next[invoice.id];
        return next;
      });
      setInvoiceDates((current) => {
        const next = { ...current };
        delete next[invoice.id];
        return next;
      });
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : messages.admin.actionFailed);
    } finally {
      setBusy(false);
    }
  }

  const dateLocale = "fr-FR";

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={messages.admin.invoices}
        description={tab === "pending" ? messages.admin.invoicesDescription : messages.admin.invoicesHistoryDescription}
      />

      <div className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-sika-yellow/50 bg-sika-yellow-soft/70 p-1.5 shadow-sm" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "pending"}
          onClick={() => setTab("pending")}
          className={`shrink-0 rounded-lg px-4 py-2.5 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C1A1A]/30 ${
            tab === "pending"
              ? "bg-white text-[#6C1A1A] shadow-sm ring-1 ring-[#6C1A1A]/20"
              : "text-muted hover:bg-white/70 hover:text-[#6C1A1A]"
          }`}
        >
          {messages.admin.invoicesPendingTab}
          {pending.length > 0 ? ` (${pending.length})` : ""}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "history"}
          onClick={() => setTab("history")}
          className={`shrink-0 rounded-lg px-4 py-2.5 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C1A1A]/30 ${
            tab === "history"
              ? "bg-white text-[#6C1A1A] shadow-sm ring-1 ring-[#6C1A1A]/20"
              : "text-muted hover:bg-white/70 hover:text-[#6C1A1A]"
          }`}
        >
          {messages.admin.invoicesHistoryTab}
          {reviewed.length > 0 ? ` (${reviewed.length})` : ""}
        </button>
      </div>

      {error ? <Alert>{error}</Alert> : null}
      {message ? <Alert tone="warning">{message}</Alert> : null}
      {loading ? (
        <p className="text-sm text-muted">{messages.nav.loading}</p>
      ) : tab === "pending" ? (
        pending.length === 0 ? (
          <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">
            {messages.admin.noPendingInvoices}
          </p>
        ) : (
          <div className="space-y-4">
            {pending.map((invoice) => (
              <article key={invoice.id} className="rounded-xl border border-sika-yellow/50 bg-gradient-to-br from-white to-sika-yellow-soft/25 p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-sm font-bold text-sika-red">{invoice.reference}</p>
                    <h2 className="mt-1 text-lg font-semibold text-ink">
                      {invoice.userName} · {invoice.companyName}
                    </h2>
                    <p className="text-sm text-muted">
                      {invoice.invoiceDate || messages.invoices.datePending}
                    </p>
                    <p className="mt-1 text-sm font-medium text-ink">
                      {messages.invoices.distributor}: {invoice.distributor}
                    </p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-medium text-ink">
                      {messages.invoices.date}
                      <input
                        type="date"
                        required
                        value={invoiceDates[invoice.id] ?? ""}
                        onChange={(event) =>
                          setInvoiceDates((current) => ({ ...current, [invoice.id]: event.target.value }))
                        }
                        className="mt-1 h-10 w-full rounded-md border border-line px-3"
                      />
                    </label>
                    <label className="block text-sm font-medium text-ink">
                      {messages.admin.invoiceAmount}
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        value={invoiceAmounts[invoice.id] ?? ""}
                        onChange={(event) =>
                          setInvoiceAmounts((current) => ({ ...current, [invoice.id]: event.target.value }))
                        }
                        className="mt-1 h-10 w-full rounded-md border border-line px-3 text-right tabular-nums"
                      />
                    </label>
                  </div>
                </div>
                <ul className="mt-3 space-y-1 rounded-lg bg-canvas/70 px-3 py-2.5 text-sm">
                  {invoice.products.map((line) => (
                    <li key={`${invoice.id}-${line.productId}-${line.distributor}-${line.quantity}`}>
                      {line.productName} · {line.distributor} · {line.quantity} {line.quantityUnit}
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  {(invoice.fileUrls?.length ? invoice.fileUrls : [invoice.fileUrl]).map(
                    (url, index, list) => (
                      <a
                        key={url}
                        href={resolveMediaUrl(url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center rounded-md border border-line px-3 text-sm font-semibold hover:bg-canvas"
                      >
                        {list.length > 1
                          ? messages.invoices.viewFileN.replace("{n}", String(index + 1))
                          : messages.invoices.viewFile}
                      </a>
                    ),
                  )}
                  <button
                    type="button"
                    disabled={
                      busy ||
                      !invoiceDates[invoice.id] ||
                      !invoiceAmounts[invoice.id] ||
                      Number(invoiceAmounts[invoice.id]) <= 0
                    }
                    onClick={() => setPendingAction({ type: "approve", invoice })}
                    className="inline-flex h-9 items-center rounded-md bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {messages.admin.approve}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setRejectNote("");
                      setPendingAction({ type: "reject", invoice });
                    }}
                    className="inline-flex h-9 items-center rounded-md border border-line px-3 text-sm font-semibold hover:bg-canvas disabled:opacity-60"
                  >
                    {messages.admin.reject}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )
      ) : reviewed.length === 0 ? (
        <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">
          {messages.admin.noReviewedInvoices}
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-sika-yellow/40 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-[76rem] w-full text-left text-sm">
              <thead className="border-b border-line text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{messages.invoices.reference}</th>
                  <th className="px-4 py-3 font-medium">{messages.admin.name}</th>
                  <th className="px-4 py-3 font-medium">{messages.invoices.date}</th>
                  <th className="px-4 py-3 font-medium">{messages.admin.reviewedAt}</th>
                  <th className="px-4 py-3 font-medium">{messages.invoices.distributor}</th>
                  <th className="px-4 py-3 font-medium">{messages.invoices.products}</th>
                  <th className="px-4 py-3 font-medium">{messages.admin.pointsAwarded}</th>
                  <th className="px-4 py-3 font-medium">{messages.admin.invoiceAmount}</th>
                  <th className="px-4 py-3 font-medium">{messages.invoices.status}</th>
                  <th className="px-4 py-3 font-medium">{messages.invoices.adminNote}</th>
                  <th className="px-4 py-3 font-medium">{messages.invoices.file}</th>
                </tr>
              </thead>
              <tbody>
                {reviewed.map((invoice) => {
                  const files = invoice.fileUrls?.length ? invoice.fileUrls : [invoice.fileUrl];
                  return (
                    <tr key={invoice.id} className="border-b border-line align-top transition-colors last:border-0 hover:bg-sika-yellow-soft/50">
                        <td className="px-3 py-2.5 font-semibold text-sika-red">{invoice.reference}</td>
                        <td className="px-3 py-2.5">
                        <p className="font-medium text-ink">{invoice.userName}</p>
                        <p className="text-xs text-muted">{invoice.companyName}</p>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {invoice.invoiceDate || messages.invoices.datePending}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {new Date(invoice.updatedAt).toLocaleString(dateLocale)}
                      </td>
                      <td className="px-3 py-2.5">{invoice.distributor}</td>
                      <td className="px-3 py-2.5">
                        <ul className="min-w-[14rem] space-y-1">
                          {invoice.products.map((line) => (
                            <li key={`${invoice.id}-${line.productId}-${line.distributor}-${line.quantity}`}>
                              <span className="font-medium">{line.productName}</span>
                              <span className="text-muted"> · {line.quantity} {line.quantityUnit}</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap font-semibold tabular-nums text-sika-red">
                        {formatPoints(
                          invoice.status === "approved" ? invoice.pointsAwarded : 0,
                          locale,
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                        {invoice.billedAmountCents === undefined
                          ? "—"
                          : formatTnd(invoice.billedAmountCents / 100, locale)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusBadgeClass(invoice.status)}`}>
                          {messages.invoices.statusLabels[invoice.status]}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        {invoice.adminNote?.trim() ? (
                          <p className="max-w-[14rem] leading-5">{invoice.adminNote}</p>
                        ) : (
                          <span className="text-muted">{messages.invoices.adminNoteEmpty}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-col gap-1">
                          {files.map((url, index) => (
                            <a
                              key={url}
                              href={resolveMediaUrl(url)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-sika-red-dark hover:underline"
                            >
                              {files.length > 1
                                ? messages.invoices.viewFileN.replace("{n}", String(index + 1))
                                : messages.invoices.viewFile}
                            </a>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={pendingAction?.type === "approve"}
        title={messages.admin.confirmTitle}
        message={messages.admin.approveInvoiceConfirm}
        confirmLabel={messages.admin.approve}
        cancelLabel={messages.admin.cancel}
        busy={busy}
        onCancel={closeDialog}
        onConfirm={() => void runPendingAction()}
      />
      <ConfirmDialog
        open={pendingAction?.type === "reject"}
        title={messages.admin.reject}
        message={messages.admin.rejectInvoiceConfirm}
        confirmLabel={messages.invoices.confirmReject}
        cancelLabel={messages.admin.cancel}
        busy={busy}
        tone="danger"
        note={{
          label: messages.invoices.rejectReason,
          placeholder: messages.invoices.adminNotePlaceholder,
          value: rejectNote,
          onChange: setRejectNote,
        }}
        onCancel={closeDialog}
        onConfirm={() => void runPendingAction()}
      />
    </div>
  );
}
