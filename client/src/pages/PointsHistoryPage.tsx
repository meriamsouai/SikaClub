import { useEffect, useState } from "react";
import { Alert } from "../components/Alert";
import { PointsBalanceChart } from "../components/PointsBalanceChart";
import { TierLadder } from "../components/TierLadder";
import { useLanguage } from "../context/LanguageContext";
import { ApiError, getMyInvoices, getMyPoints } from "../lib/api";
import { formatPoints } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { PointsSummary, PublicPointEntry } from "../types";

export function PointsHistoryPage() {
  const { locale, messages } = useLanguage();
  const copy = messages.points;
  const [summary, setSummary] = useState<PointsSummary | null>(null);
  const [entries, setEntries] = useState<PublicPointEntry[]>([]);
  const [invoiceReferences, setInvoiceReferences] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([getMyPoints(), getMyInvoices()])
      .then(([result, invoiceResult]) => {
        if (active) {
          setSummary(result.summary);
          setEntries(result.entries);
          const references: Record<string, string> = {};
          for (const invoice of invoiceResult.invoices) references[invoice.id] = invoice.reference;
          setInvoiceReferences(references);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.empty);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [copy.empty, messages]);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium uppercase tracking-[0.14em] text-muted">{copy.eyebrow}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{messages.nav.points}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{copy.description}</p>
      </header>
      {error ? <Alert>{error}</Alert> : null}
      {!summary && loading ? <p className="text-sm text-muted">{messages.nav.loading}</p> : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(14rem,0.75fr)_minmax(0,1.25fr)]">
        <section className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
          <div className="h-1.5 bg-sika-red" />
          <div className="px-5 py-5">
            <p className="text-sm font-medium text-muted">{copy.total}</p>
            <p className="mt-2 text-4xl font-bold tabular-nums text-ink">
              {summary ? formatPoints(summary.balance, locale) : "—"}
            </p>
          </div>
        </section>
        {summary ? (
          <TierLadder
            currentPalier={summary.currentPalier}
            nextPalier={summary.nextPalier}
            rollsRemaining={summary.rollsRemaining}
            tiers={summary.tiers}
            tierResetDaysRemaining={summary.tierResetDaysRemaining}
          />
        ) : null}
      </div>
      <section className="rounded-xl border border-line bg-white p-5 shadow-sm">
        <h2 className="font-semibold">{copy.expiryByYear}</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {summary?.expiryByYear.length ? summary.expiryByYear.map((item) => (
            <li key={item.year} className="flex items-center justify-between gap-3 rounded-lg bg-canvas px-4 py-3">
              <span className="text-sm font-medium text-ink">
                {item.year}
                <span className="mt-0.5 block text-xs text-muted">
                  {new Date(`${item.expiresOn}T12:00:00`).toLocaleDateString("fr-FR")}
                  <span className="mt-0.5 block text-xs text-muted">
                    {item.daysRemaining === 0
                      ? copy.expiresToday
                      : item.daysRemaining === 1
                        ? copy.expiresTomorrow
                        : copy.expiresInDays.replace("{days}", String(item.daysRemaining))}
                  </span>
                </span>
              </span>
              <strong className="text-lg tabular-nums text-sika-red">{formatPoints(item.jetons, locale)}</strong>
            </li>
          )) : <li className="rounded-lg bg-canvas px-4 py-3 text-sm text-muted">{copy.empty}</li>}
        </ul>
      </section>
      {entries.length ? (
        <PointsBalanceChart
          entries={entries}
          locale={locale}
          title={copy.chartTitle}
          peakLabel={copy.chartPeak}
          emptyLabel={copy.chartEmpty}
          hoverHint={copy.chartHoverHint}
        />
      ) : null}
      <section className="overflow-hidden rounded-lg border border-line bg-white">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-line bg-canvas text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">{copy.invoice}</th>
                <th className="px-4 py-3 font-medium">{copy.eyebrow}</th>
                <th className="px-4 py-3 font-medium">{messages.invoices.date}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={3} className="px-4 py-12 text-center text-muted">{messages.nav.loading}</td></tr>
              ) : entries.length === 0 ? (
                <tr><td colSpan={3} className="px-4 py-12 text-center text-muted">{copy.empty}</td></tr>
              ) : entries.map((entry) => (
                <tr key={entry.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    {entry.type === "invoice" && entry.invoiceId && invoiceReferences[entry.invoiceId] ? (
                      <>
                        <span className="font-semibold text-[#8B4A32]">{invoiceReferences[entry.invoiceId]}</span>
                        <span className="text-ink"> — {entry.label}</span>
                      </>
                    ) : entry.type === "redemption" || entry.type === "redemption_refund" ? (
                      <>
                        <span className="font-semibold text-[#8B4A32]">{entry.label.split(" — ")[0]}</span>
                        {entry.label.includes(" — ") ? <span className="text-ink"> — {entry.label.split(" — ").slice(1).join(" — ")}</span> : null}
                      </>
                    ) : entry.label}
                  </td>
                  <td className={`px-4 py-3 font-semibold tabular-nums ${
                    entry.points < 0 ? "text-red-600" : entry.points > 0 ? "text-emerald-600" : "text-ink"
                  }`}>
                    {entry.points > 0 ? "+" : ""}{formatPoints(entry.points, locale)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{new Date(entry.createdAt).toLocaleDateString("fr-FR")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
