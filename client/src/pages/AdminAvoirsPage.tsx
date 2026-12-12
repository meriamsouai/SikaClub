import { useCallback, useEffect, useState } from "react";
import { Alert } from "../components/Alert";
import { useLanguage } from "../context/LanguageContext";
import { ApiError, approveAvoir, getPendingAvoirs, rejectAvoir, resolveMediaUrl } from "../lib/api";
import { formatTnd } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { AdminAvoir } from "../types";

export function AdminAvoirsPage() {
  const { locale, messages } = useLanguage();
  const copy = messages.admin;
  const [avoirs, setAvoirs] = useState<AdminAvoir[]>([]);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [quantities, setQuantities] = useState<Record<string, Record<string, string>>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getPendingAvoirs();
      setAvoirs(result.avoirs);
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [copy.loadFailed, messages]);

  useEffect(() => {
    void load();
  }, [load]);

  async function approve(avoir: AdminAvoir) {
    setBusyId(avoir.id);
    setError(null);
    setNotice(null);
    const lines = Object.entries(quantities[avoir.id] ?? {})
      .map(([productId, quantity]) => ({ productId, quantityRolls: Number(quantity) }))
      .filter((line) => Number.isSafeInteger(line.quantityRolls) && line.quantityRolls > 0);
    try {
      const result = await approveAvoir(avoir.id, {
        creditedAmountTnd: amounts[avoir.id] ?? "",
        lines,
        note: notes[avoir.id] ?? "",
      });
      setNotice(result.message);
      setAvoirs((current) => current.filter((item) => item.id !== avoir.id));
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.actionFailed);
    } finally {
      setBusyId(null);
    }
  }

  async function reject(avoir: AdminAvoir) {
    setBusyId(avoir.id);
    setError(null);
    setNotice(null);
    try {
      const result = await rejectAvoir(avoir.id, notes[avoir.id] ?? "");
      setNotice(result.message);
      setAvoirs((current) => current.filter((item) => item.id !== avoir.id));
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.actionFailed);
    } finally {
      setBusyId(null);
    }
  }

  const dateLocale = locale === "fr" ? "fr-FR" : "en-GB";
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{copy.avoirs}</h1>
        <p className="mt-1 text-sm text-muted">{copy.avoirsDescription}</p>
      </header>
      {error ? <Alert>{error}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}
      {loading ? <p className="text-sm text-muted">{messages.nav.loading}</p> : avoirs.length === 0 ? (
        <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">{copy.noPendingAvoirs}</p>
      ) : (
        <div className="space-y-4">
          {avoirs.map((avoir) => (
            <article key={avoir.id} className="space-y-4 rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-semibold text-ink">{avoir.reference}</h2>
                  <p className="text-sm font-medium text-ink">{avoir.userName} · {avoir.companyName}</p>
                  <p className="text-sm text-muted">
                    {copy.followUpInvoice}: {avoir.originalInvoiceReference} · {new Date(avoir.createdAt).toLocaleString(dateLocale)}
                  </p>
                </div>
                {avoir.originalBilledAmountCents !== undefined ? (
                  <p className="text-sm text-muted">
                    {copy.invoiceAmount}: {formatTnd(avoir.originalBilledAmountCents / 100, locale)}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {avoir.fileUrls.map((url, index) => (
                  <a key={url} href={resolveMediaUrl(url)} target="_blank" rel="noopener noreferrer" className="rounded border border-line px-3 py-2 text-sm font-semibold text-sika-red-dark">
                    {messages.invoices.viewFileN.replace("{n}", String(index + 1))}
                  </a>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {avoir.originalProducts.map((product) => (
                  <label key={product.productId} className="text-sm font-medium text-ink">
                    {product.productName} · {product.quantityRolls} {messages.invoices.rolls}
                    <input
                      type="number"
                      min="0"
                      max={product.quantityRolls}
                      step="1"
                      value={quantities[avoir.id]?.[product.productId] ?? ""}
                      onChange={(event) =>
                        setQuantities((current) => ({
                          ...current,
                          [avoir.id]: { ...current[avoir.id], [product.productId]: event.target.value },
                        }))
                      }
                      className="mt-1 h-10 w-full rounded-md border border-line px-3"
                    />
                  </label>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium text-ink">
                  {copy.creditedAmount}
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={amounts[avoir.id] ?? ""}
                    onChange={(event) => setAmounts((current) => ({ ...current, [avoir.id]: event.target.value }))}
                    className="mt-1 h-10 w-full rounded-md border border-line px-3"
                  />
                </label>
                <label className="text-sm font-medium text-ink">
                  {copy.followUpNote}
                  <input
                    value={notes[avoir.id] ?? ""}
                    onChange={(event) => setNotes((current) => ({ ...current, [avoir.id]: event.target.value }))}
                    className="mt-1 h-10 w-full rounded-md border border-line px-3"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                <button type="button" disabled={busyId === avoir.id} onClick={() => void approve(avoir)} className="h-10 rounded-md bg-sika-red px-4 text-sm font-semibold text-white disabled:opacity-60">
                  {busyId === avoir.id ? copy.saving : copy.approveAvoir}
                </button>
                <button type="button" disabled={busyId === avoir.id} onClick={() => void reject(avoir)} className="h-10 rounded-md border border-line px-4 text-sm font-semibold disabled:opacity-60">
                  {copy.rejectAvoir}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
