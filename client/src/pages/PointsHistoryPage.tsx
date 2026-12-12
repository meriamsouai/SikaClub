import { useEffect, useState } from "react";
import { Alert } from "../components/Alert";
import { useLanguage } from "../context/LanguageContext";
import { ApiError, getMyPoints } from "../lib/api";
import { formatPoints } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { PointsSummary } from "../types";

export function PointsHistoryPage() {
  const { locale, messages } = useLanguage();
  const copy = messages.points;
  const [summary, setSummary] = useState<PointsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getMyPoints()
      .then((result) => {
        if (active) setSummary(result.summary);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.empty);
        }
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
      <section className="grid gap-4 rounded-lg border border-line bg-white p-6 sm:grid-cols-2">
        <div>
          <p className="text-sm font-medium text-muted">{copy.total}</p>
          <p className="mt-2 text-4xl font-semibold tabular-nums">{formatPoints(summary?.balance ?? 0, locale)}</p>
        </div>
        <div>
          <p className="text-sm font-medium text-muted">{copy.currentPalier}</p>
          <p className="mt-2 text-2xl font-semibold">{summary?.currentPalier ?? "Bronze"}</p>
        </div>
        <div>
          <p className="text-sm font-medium text-muted">{copy.nextPalier}</p>
          <p className="mt-2 text-lg font-semibold">{summary?.nextPalier ?? copy.noNextPalier}</p>
        </div>
        {summary?.rollsRemaining !== null && summary?.rollsRemaining !== undefined ? (
          <div>
            <p className="text-sm font-medium text-muted">{copy.rollsRemaining}</p>
            <p className="mt-2 text-lg font-semibold">{summary.rollsRemaining}</p>
          </div>
        ) : null}
      </section>
      <section className="rounded-lg border border-line bg-white p-6">
        <h2 className="font-semibold">{copy.expiryByYear}</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {summary?.expiryByYear.length ? summary.expiryByYear.map((item) => (
            <li key={item.year} className="flex justify-between gap-4">
              <span>{item.year} · {new Date(`${item.expiresOn}T12:00:00`).toLocaleDateString(locale === "fr" ? "fr-FR" : "en-GB")}</span>
              <strong>{formatPoints(item.jetons, locale)}</strong>
            </li>
          )) : <li className="text-muted">{copy.empty}</li>}
        </ul>
      </section>
    </div>
  );
}
