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
          {loading ? (
            <p className="text-sm text-muted">{messages.nav.loading}</p>
          ) : invoices.length === 0 ? (
            <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">{invoicesCopy.empty}</p>
          ) : (
            <div className="overflow-hidden rounded-lg border border-line bg-white">
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="border-b border-line bg-canvas text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-3 font-medium">{invoicesCopy.reference}</th>
                      <th className="px-4 py-3 font-medium">{invoicesCopy.submittedAt}</th>
                      <th className="px-4 py-3 font-medium">{invoicesCopy.invoiceDate}</th>
                      <th className="px-4 py-3 font-medium">{invoicesCopy.products}</th>
                      <th className="px-4 py-3 font-medium">{invoicesCopy.points}</th>
                      <th className="px-4 py-3 font-medium">{invoicesCopy.status}</th>
                      <th className="px-4 py-3 font-medium">{invoicesCopy.adminNote}</th>
                      <th className="px-4 py-3 font-medium">{invoicesCopy.file}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((invoice) => {
                      const points = invoice.status === "approved" ? invoice.pointsAwarded : null;
                      const files = invoice.fileUrls?.length ? invoice.fileUrls : [invoice.fileUrl];

                      return (
                        <tr key={invoice.id} className="border-b border-line align-top last:border-0">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-sika-red">{invoice.reference}</p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-ink">
                            {new Date(invoice.createdAt).toLocaleString("fr-FR")}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-ink">
                            {invoice.invoiceDate
                              ? new Date(`${invoice.invoiceDate}T12:00:00`).toLocaleDateString("fr-FR")
                              : messages.invoices.datePending}
                          </td>
                          <td className="px-4 py-3">
                            <ul className="min-w-[12rem] space-y-3 text-ink">
                              {invoice.products.map((line) => (
                                <li key={`${invoice.id}-${line.productId}-${line.distributor}-${line.quantity}`}>
                                  <p className="font-medium leading-5">{line.productName}</p>
                                  <p className="text-sm text-muted">
                                    {line.distributor} · {line.quantity} {line.quantityUnit === "seaux" ? invoicesCopy.igolflexBuckets : invoicesCopy.rolls}
                                  </p>
                                </li>
                              ))}
                            </ul>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap font-semibold tabular-nums text-sika-red">
                            {points === null ? "—" : formatPoints(points, locale)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="inline-flex items-center gap-2 font-medium text-ink">
                              <span
                                className={`h-2.5 w-2.5 shrink-0 rounded-full ${statusBulletClass(invoice.status)}`}
                                aria-hidden="true"
                              />
                              {invoicesCopy.statusLabels[invoice.status]}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {invoice.adminNote?.trim() ? (
                              <p className="max-w-[16rem] text-sm leading-5 text-ink">{invoice.adminNote}</p>
                            ) : (
                              <span className="text-muted">{invoicesCopy.adminNoteEmpty}</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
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
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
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
