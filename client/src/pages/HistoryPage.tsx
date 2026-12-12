import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert } from "../components/Alert";
import { PointsBalanceChart } from "../components/PointsBalanceChart";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import {
  ApiError,
  getMyAvoirs,
  getMyInvoices,
  getMyPoints,
  getMyRedemptions,
  resolveMediaUrl,
  submitAvoir,
} from "../lib/api";
import { formatPoints } from "../lib/format";
import { translateError } from "../i18n/translations";
import type {
  InvoiceStatus,
  PointsSummary,
  PublicAvoir,
  PublicGiftRedemption,
  PublicInvoice,
  PublicPointEntry,
} from "../types";

type HistoryTab = "factures" | "points" | "echanges" | "avoirs";

function statusBulletClass(status: InvoiceStatus) {
  if (status === "approved") return "bg-emerald-500";
  if (status === "pending") return "bg-amber-500";
  return "bg-red-500";
}

export function HistoryPage() {
  const { refreshUser } = useAuth();
  const { locale, messages } = useLanguage();
  const invoicesCopy = messages.invoices;
  const pointsCopy = messages.points;
  const giftsCopy = messages.gifts;
  const avoirsCopy = messages.avoirs;
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: HistoryTab =
    tabParam === "points"
      ? "points"
      : tabParam === "echanges"
        ? "echanges"
        : tabParam === "avoirs"
          ? "avoirs"
          : "factures";

  const [invoices, setInvoices] = useState<PublicInvoice[]>([]);
  const [pointEntries, setPointEntries] = useState<PublicPointEntry[]>([]);
  const [redemptions, setRedemptions] = useState<PublicGiftRedemption[]>([]);
  const [avoirs, setAvoirs] = useState<PublicAvoir[]>([]);
  const [pointsSummary, setPointsSummary] = useState<PointsSummary | null>(null);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");
  const [avoirFiles, setAvoirFiles] = useState<File[]>([]);
  const [avoirMessage, setAvoirMessage] = useState<string | null>(null);
  const [avoirSubmitting, setAvoirSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [invoiceResult, pointsResult, redemptionsResult, avoirResult] = await Promise.all([
        getMyInvoices(),
        getMyPoints(),
        getMyRedemptions(),
        getMyAvoirs(),
      ]);
      setInvoices(invoiceResult.invoices);
      setPointEntries(pointsResult.entries);
      setRedemptions(redemptionsResult.redemptions);
      setAvoirs(avoirResult.avoirs);
      setPointsSummary(pointsResult.summary);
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

  function entryLabel(entry: PublicPointEntry) {
    return entry.label;
  }

  async function submitCreditNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedInvoiceId || avoirFiles.length === 0) return;
    const formData = new FormData();
    formData.append("originalInvoiceId", selectedInvoiceId);
    avoirFiles.forEach((file) => formData.append("files", file));
    setAvoirSubmitting(true);
    setError(null);
    setAvoirMessage(null);
    try {
      const result = await submitAvoir(formData);
      setAvoirMessage(result.message);
      setAvoirFiles([]);
      setSelectedInvoiceId("");
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError ? translateError(err.code, err.message, messages) : avoirsCopy.submitFailed,
      );
    } finally {
      setAvoirSubmitting(false);
    }
  }

  const tabDescription =
    tab === "factures"
      ? invoicesCopy.description
      : tab === "points"
        ? pointsCopy.description
        : tab === "echanges"
          ? giftsCopy.redemptionsTabDescription
          : avoirsCopy.description;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="mt-2 text-3xl uppercase font-semibold tracking-tight">{messages.nav.history}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{tabDescription}</p>
      </div>

      <div className="rounded-lg border border-sika-yellow/60 bg-sika-yellow-soft/40 px-4 py-3 text-sm leading-6 text-ink">
        {messages.history.supportNote}{" "}
        <a href="mailto:souai.walid@tn.sika.com" className="font-semibold text-sika-red-dark hover:underline">
        souai.walid@tn.sika.com
        </a>
        .
      </div>

      <div className="flex flex-wrap gap-2 border-b border-line">
        <button
          type="button"
          onClick={() => setTab("factures")}
          className={`border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === "factures"
              ? "border-sika-red text-sika-red-dark"
              : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {messages.nav.invoices}
        </button>
        <button
          type="button"
          onClick={() => setTab("points")}
          className={`border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === "points"
              ? "border-sika-red text-sika-red-dark"
              : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {messages.nav.points}
        </button>
        <button
          type="button"
          onClick={() => setTab("echanges")}
          className={`border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === "echanges"
              ? "border-sika-red text-sika-red-dark"
              : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {giftsCopy.myRedemptions}
        </button>
        <button
          type="button"
          onClick={() => setTab("avoirs")}
          className={`border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === "avoirs"
              ? "border-sika-red text-sika-red-dark"
              : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {avoirsCopy.tab}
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
                      <th className="px-4 py-3 font-medium">{invoicesCopy.date}</th>
                      <th className="px-4 py-3 font-medium">{invoicesCopy.distributor}</th>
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
                            {new Date(`${invoice.invoiceDate}T12:00:00`).toLocaleDateString(
                              locale === "fr" ? "fr-FR" : "en-GB",
                            )}
                          </td>
                          <td className="px-4 py-3 text-ink">{invoice.distributor}</td>
                          <td className="px-4 py-3">
                            <ul className="min-w-[12rem] space-y-3 text-ink">
                              {invoice.products.map((line) => (
                                <li key={`${invoice.id}-${line.productId}-${line.distributor}-${line.quantity}`}>
                                  <p className="font-medium leading-5">{line.productName}</p>
                                  <p className="text-sm text-muted">
                                    {line.quantity} {invoicesCopy.rolls}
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

      {tab === "points" ? (
        <div className="space-y-6">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
            <section className="overflow-hidden rounded-lg border border-line bg-white">
              <div className="h-1 bg-sika-red" />
              <div className="px-6 py-6">
                <p className="text-sm font-medium text-muted">{pointsCopy.total}</p>
                <p className="mt-2 text-4xl font-semibold tabular-nums">
                  {formatPoints(pointsSummary?.balance ?? 0, locale)}
                </p>
              </div>
            </section>

            <section className="grid gap-3 rounded-lg border border-line bg-white p-5 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted">{pointsCopy.currentPalier}</p>
                <p className="mt-1 text-lg font-semibold">{pointsSummary?.currentPalier ?? "Bronze"}</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted">{pointsCopy.nextPalier}</p>
                <p className="mt-1 text-lg font-semibold">
                  {pointsSummary?.nextPalier ?? pointsCopy.noNextPalier}
                </p>
              </div>
              {pointsSummary?.rollsRemaining !== null && pointsSummary?.rollsRemaining !== undefined ? (
                <p className="text-sm text-muted sm:col-span-2">
                  {pointsCopy.rollsRemaining}: <strong className="text-ink">{pointsSummary.rollsRemaining}</strong>
                </p>
              ) : null}
            </section>
          </div>

          <section className="rounded-lg border border-line bg-white p-5">
            <h2 className="text-sm font-semibold text-ink">{pointsCopy.expiryByYear}</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {pointsSummary?.expiryByYear.length ? (
                pointsSummary.expiryByYear.map((item) => (
                  <li key={item.year} className="flex justify-between gap-4">
                    <span>{item.year} · {new Date(`${item.expiresOn}T12:00:00`).toLocaleDateString(locale === "fr" ? "fr-FR" : "en-GB")}</span>
                    <strong className="tabular-nums">{formatPoints(item.jetons, locale)}</strong>
                  </li>
                ))
              ) : (
                <li className="text-muted">{pointsCopy.empty}</li>
              )}
            </ul>
          </section>

          {!loading && pointEntries.length > 0 ? (
            <PointsBalanceChart
              entries={pointEntries}
              locale={locale}
              title={pointsCopy.chartTitle}
              peakLabel={pointsCopy.chartPeak}
              emptyLabel={pointsCopy.chartEmpty}
              hoverHint={pointsCopy.chartHoverHint}
            />
          ) : null}

          <div className="overflow-hidden rounded-lg border border-line bg-white">
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-line bg-canvas text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">{pointsCopy.invoice}</th>
                    <th className="px-4 py-3 font-medium">{pointsCopy.eyebrow}</th>
                    <th className="px-4 py-3 font-medium">{invoicesCopy.date}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-12 text-center text-muted">
                        {messages.nav.loading}
                      </td>
                    </tr>
                  ) : pointEntries.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-12 text-center text-muted">
                        {pointsCopy.empty}
                      </td>
                    </tr>
                  ) : (
                    pointEntries.map((entry) => (
                      <tr key={entry.id} className="border-b border-line last:border-0">
                        <td className="px-4 py-3">{entryLabel(entry)}</td>
                        <td
                          className={`px-4 py-3 font-semibold tabular-nums ${
                            entry.points < 0 ? "text-ink" : "text-sika-red"
                          }`}
                        >
                          {entry.points > 0 ? "+" : ""}
                          {formatPoints(entry.points, locale)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {new Date(entry.createdAt).toLocaleDateString(locale === "fr" ? "fr-FR" : "en-GB")}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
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
                        {new Date(item.createdAt).toLocaleDateString(locale === "fr" ? "fr-FR" : "en-GB")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {tab === "avoirs" ? (
        <div className="space-y-5">
          {avoirMessage ?           <Alert tone="info">{avoirMessage}</Alert> : null}
          <form onSubmit={(event) => void submitCreditNote(event)} className="grid gap-3 rounded-lg border border-line bg-white p-5 sm:grid-cols-2">
            <label className="text-sm font-medium text-ink">
              {avoirsCopy.originalInvoice}
              <select
                className="mt-1 h-11 w-full rounded-md border border-line bg-white px-3"
                value={selectedInvoiceId}
                onChange={(event) => setSelectedInvoiceId(event.target.value)}
                required
              >
                <option value="">{avoirsCopy.selectInvoice}</option>
                {invoices.filter((invoice) => invoice.status === "approved").map((invoice) => (
                  <option key={invoice.id} value={invoice.id}>
                    {invoice.reference} · {invoice.invoiceDate}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium text-ink">
              {avoirsCopy.upload}
              <input
                type="file"
                accept="image/*,application/pdf"
                multiple
                required
                className="mt-1 block w-full text-sm"
                onChange={(event) => setAvoirFiles(Array.from(event.target.files ?? []).slice(0, 5))}
              />
            </label>
            <button
              type="submit"
              disabled={avoirSubmitting || !selectedInvoiceId || avoirFiles.length === 0}
              className="h-10 rounded-md bg-sika-red px-4 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2 sm:justify-self-start"
            >
              {avoirSubmitting ? messages.addInvoice.submitting : avoirsCopy.submit}
            </button>
          </form>

          {loading ? (
            <p className="text-sm text-muted">{messages.nav.loading}</p>
          ) : avoirs.length === 0 ? (
            <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">{avoirsCopy.empty}</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-line bg-white">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-line bg-canvas text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3">{giftsCopy.redemptionReference}</th>
                    <th className="px-4 py-3">{avoirsCopy.originalInvoice}</th>
                    <th className="px-4 py-3">{invoicesCopy.status}</th>
                    <th className="px-4 py-3">{invoicesCopy.points}</th>
                  </tr>
                </thead>
                <tbody>
                  {avoirs.map((avoir) => (
                    <tr key={avoir.id} className="border-b border-line last:border-0">
                      <td className="px-4 py-3 font-semibold">{avoir.reference}</td>
                      <td className="px-4 py-3">{avoir.originalInvoiceReference}</td>
                      <td className="px-4 py-3">{invoicesCopy.statusLabels[avoir.status]}</td>
                      <td className="px-4 py-3 tabular-nums">{formatPoints(avoir.pointsAdjustment, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
