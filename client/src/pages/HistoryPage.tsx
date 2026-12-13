import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert } from "../components/Alert";
import { AvoirsPage } from "./AvoirsPage";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import {
  ApiError,
  getMyInvoices,
  getMyRedemptions,
  resolveMediaUrl,
} from "../lib/api";
import { formatPoints } from "../lib/format";
import { translateError } from "../i18n/translations";
import type {
  InvoiceStatus,
  PublicGiftRedemption,
  PublicInvoice,
} from "../types";

type HistoryTab = "factures" | "echanges" | "avoirs";

function statusBulletClass(status: InvoiceStatus) {
  if (status === "approved") return "bg-emerald-500";
  if (status === "pending") return "bg-amber-500";
  return "bg-red-500";
}

export function HistoryPage() {
  const { refreshUser } = useAuth();
  const { locale, messages } = useLanguage();
  const invoicesCopy = messages.invoices;
  const giftsCopy = messages.gifts;
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: HistoryTab =
    tabParam === "echanges" ? "echanges" : tabParam === "avoirs" ? "avoirs" : "factures";

  const [invoices, setInvoices] = useState<PublicInvoice[]>([]);
  const [redemptions, setRedemptions] = useState<PublicGiftRedemption[]>([]);
  const [referenceSearch, setReferenceSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [invoiceResult, redemptionsResult] = await Promise.all([
        getMyInvoices(),
        getMyRedemptions(),
      ]);
      setInvoices(
        [...invoiceResult.invoices].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        ),
      );
      setRedemptions(redemptionsResult.redemptions);
      await refreshUser();
    } catch (err) {
      setError(
        err instanceof ApiError ? translateError(err.code, err.message, messages) : invoicesCopy.loadFailed,
      );
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function setTab(next: HistoryTab) {
    setSearchParams(next === "factures" ? {} : { tab: next }, { replace: true });
  }

  const tabDescription =
    tab === "factures"
      ? invoicesCopy.description
      : tab === "avoirs"
        ? messages.avoirs.description
        : giftsCopy.redemptionsTabDescription;
  const filteredInvoices = invoices.filter((invoice) =>
    invoice.reference.toLowerCase().includes(referenceSearch.trim().toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink">{messages.nav.history}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">{tabDescription}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 rounded-xl border border-line bg-white p-2 shadow-sm">
        <button
          type="button"
          onClick={() => setTab("factures")}
          className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === "factures"
              ? "bg-[#6C1A1A] text-white"
              : "text-muted hover:bg-canvas hover:text-[#6C1A1A]"
          }`}
        >
          {messages.nav.invoices}
        </button>
        <button
          type="button"
          onClick={() => setTab("echanges")}
          className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === "echanges"
              ? "bg-[#6C1A1A] text-white"
              : "text-muted hover:bg-canvas hover:text-[#6C1A1A]"
          }`}
        >
          {giftsCopy.myRedemptions}
        </button>
        <button
          type="button"
          onClick={() => setTab("avoirs")}
          className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === "avoirs"
              ? "bg-[#6C1A1A] text-white"
              : "text-muted hover:bg-canvas hover:text-[#6C1A1A]"
          }`}
        >
          {messages.avoirs.tab}
        </button>
      </div>

      {error ? <Alert>{error}</Alert> : null}

      {tab === "factures" ? (
        <div className="space-y-4">
          {!loading && invoices.length > 0 ? (
            <label className="block max-w-sm">
              <span className="sr-only">{invoicesCopy.searchReference}</span>
              <input
                type="search"
                value={referenceSearch}
                onChange={(event) => setReferenceSearch(event.target.value)}
                placeholder={invoicesCopy.searchReference}
                aria-label={invoicesCopy.searchReference}
                className="h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink shadow-sm outline-none transition focus:border-[#8B4A32] focus:ring-2 focus:ring-[#8B4A32]/15"
              />
            </label>
          ) : null}
          {loading ? (
            <p className="text-sm text-muted">{messages.nav.loading}</p>
          ) : invoices.length === 0 ? (
            <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">{invoicesCopy.empty}</p>
          ) : filteredInvoices.length === 0 ? (
            <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">
              {invoicesCopy.noReferenceMatch}
            </p>
          ) : (
            <div className="overflow-hidden rounded-lg border border-line bg-white">
              <table className="w-full table-fixed text-left text-xs">
                  <thead className="border-b border-line bg-canvas text-[10px] uppercase tracking-wide text-muted sm:text-[11px]">
                    <tr>
                      <th className="w-[14%] break-words px-2 py-3 font-medium sm:px-3">{invoicesCopy.submittedAt}</th>
                      <th className="w-[10%] break-words px-2 py-3 font-medium sm:px-3">{invoicesCopy.reference}</th>
                      <th className="w-[11%] break-words px-2 py-3 font-medium sm:px-3">{invoicesCopy.status}</th>
                      <th className="w-[7%] break-words px-2 py-3 font-medium sm:px-3">{invoicesCopy.points}</th>
                      <th className="w-[24%] break-words px-2 py-3 font-medium sm:px-3">{invoicesCopy.products}</th>
                      <th className="w-[11%] break-words px-2 py-3 font-medium sm:px-3">{invoicesCopy.invoiceDate}</th>
                      <th className="w-[9%] break-words px-2 py-3 font-medium sm:px-3">{invoicesCopy.file}</th>
                      <th className="w-[14%] break-words px-2 py-3 font-medium sm:px-3">{invoicesCopy.adminNote}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInvoices.map((invoice) => {
                      const points = invoice.status === "approved" ? invoice.pointsAwarded : null;
                      const files = invoice.fileUrls?.length ? invoice.fileUrls : [invoice.fileUrl];

                      return (
                        <tr key={invoice.id} className="border-b border-line align-top last:border-0">
                          <td className="break-words px-2 py-3 text-ink sm:px-3">
                            {new Date(invoice.createdAt).toLocaleString("fr-FR")}
                          </td>
                          <td className="break-all px-2 py-3 font-semibold text-[#8B4A32] sm:px-3">{invoice.reference}</td>
                          <td className="break-words px-2 py-3 sm:px-3">
                            <span className="inline-flex items-start gap-1.5 font-medium text-ink">
                              <span
                                className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${statusBulletClass(invoice.status)}`}
                                aria-hidden="true"
                              />
                              {invoicesCopy.statusLabels[invoice.status]}
                            </span>
                          </td>
                          <td className="break-words px-2 py-3 font-semibold tabular-nums text-sika-red sm:px-3">
                            {points === null ? "—" : formatPoints(points, locale)}
                          </td>
                          <td className="break-words px-2 py-3 sm:px-3">
                            <ul className="space-y-3 text-ink">
                              {invoice.products.map((line) => (
                                <li key={`${invoice.id}-${line.productId}-${line.distributor}-${line.quantity}`}>
                                  <p className="font-medium leading-4">{line.productName}</p>
                                  <p className="mt-1 text-[11px] leading-4 text-muted">{line.distributor}</p>
                                  <p className="text-[11px] leading-4 text-muted">
                                    {line.quantity} {line.quantityUnit === "seaux" ? invoicesCopy.igolflexBuckets : invoicesCopy.rolls}
                                  </p>
                                </li>
                              ))}
                            </ul>
                          </td>
                          <td className="break-words px-2 py-3 text-ink sm:px-3">
                            {invoice.invoiceDate
                              ? new Date(`${invoice.invoiceDate}T12:00:00`).toLocaleDateString("fr-FR")
                              : invoicesCopy.datePendingClient}
                          </td>
                          <td className="break-words px-2 py-3 sm:px-3">
                            <div className="flex flex-col gap-1">
                              {files.map((url) => (
                                <a
                                  key={url}
                                  href={resolveMediaUrl(url)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold text-sika-red-dark hover:underline"
                                >
                                  {files.length > 1
                                    ? invoicesCopy.viewFileN.replace(
                                        "{n}",
                                        String(files.indexOf(url) + 1),
                                      )
                                    : invoicesCopy.viewFile}
                                </a>
                              ))}
                            </div>
                          </td>
                          <td className="break-words px-2 py-3 sm:px-3">
                            {invoice.adminNote?.trim() ? (
                              <p className="leading-4 text-ink">{invoice.adminNote}</p>
                            ) : (
                              <span className="text-muted">{invoicesCopy.adminNoteEmpty}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
            </div>
          )}
        </div>
      ) : null}

      {tab === "echanges" ? (
        <div className="space-y-4">
          {loading ? (
            <p className="text-sm text-muted">{messages.nav.loading}</p>
          ) : redemptions.length === 0 ? (
            <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">
              {giftsCopy.noRedemptions}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-line bg-white">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-line bg-canvas text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">{giftsCopy.redemptionReference}</th>
                    <th className="px-4 py-3 font-medium">{giftsCopy.redemptionGift}</th>
                    <th className="px-4 py-3 font-medium">{giftsCopy.redemptionPoints}</th>
                    <th className="px-4 py-3 font-medium">{giftsCopy.redemptionStatus}</th>
                    <th className="px-4 py-3 font-medium">{invoicesCopy.date}</th>
                  </tr>
                </thead>
                <tbody>
                  {redemptions.map((item) => (
                    <tr key={item.id} className="border-b border-line last:border-0">
                      <td className="px-4 py-3 font-semibold text-sika-red">{item.reference}</td>
                      <td className="px-4 py-3">{item.giftName}</td>
                      <td className="px-4 py-3 tabular-nums">{formatPoints(item.pointsSpent, locale)}</td>
                      <td className="px-4 py-3 font-medium">
                        <span className="inline-flex items-center gap-2">
                          <span className={`h-2.5 w-2.5 rounded-full ${item.status === "claimed" ? "bg-emerald-500" : item.status === "cancelled" ? "bg-red-600" : "bg-orange-400"}`} />
                          {giftsCopy.statusLabels[item.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {new Date(item.createdAt).toLocaleDateString("fr-FR")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {tab === "avoirs" ? <AvoirsPage /> : null}

    </div>
  );
}
