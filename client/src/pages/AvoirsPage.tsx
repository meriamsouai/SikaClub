import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Alert } from "../components/Alert";
import { useLanguage } from "../context/LanguageContext";
import {
  ApiError,
  getMyAvoirs,
  getMyInvoices,
  resolveMediaUrl,
  submitAvoir,
} from "../lib/api";
import { formatPoints } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { PublicAvoir, PublicInvoice } from "../types";

type AvoirProduct = {
  productId: string;
  productName: string;
  productReference: string;
  quantity: number;
  quantityUnit: "rouleaux" | "seaux";
};

function invoiceProducts(invoice: PublicInvoice | undefined): AvoirProduct[] {
  if (!invoice) return [];
  const grouped = new Map<string, AvoirProduct>();
  for (const line of invoice.products) {
    const current = grouped.get(line.productId);
    if (current) current.quantity += line.quantity;
    else {
      grouped.set(line.productId, {
        productId: line.productId,
        productName: line.productName,
        productReference: line.productReference,
        quantity: line.quantity,
        quantityUnit: line.quantityUnit,
      });
    }
  }
  return [...grouped.values()];
}

export function AvoirsPage() {
  const { locale, messages } = useLanguage();
  const copy = messages.avoirs;
  const [invoices, setInvoices] = useState<PublicInvoice[]>([]);
  const [avoirs, setAvoirs] = useState<PublicAvoir[]>([]);
  const [invoiceId, setInvoiceId] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [invoiceResult, avoirResult] = await Promise.all([getMyInvoices(), getMyAvoirs()]);
      setInvoices(invoiceResult.invoices.filter((invoice) => invoice.status === "approved"));
      setAvoirs(avoirResult.avoirs);
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [copy.loadFailed, messages]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedInvoice = invoices.find((invoice) => invoice.id === invoiceId);
  const products = useMemo(() => invoiceProducts(selectedInvoice), [selectedInvoice]);
  const usedQuantities = useMemo(() => {
    const used = new Map<string, number>();
    for (const avoir of avoirs) {
      if (avoir.originalInvoiceId !== invoiceId || avoir.status === "rejected") continue;
      for (const line of avoir.products) {
        used.set(line.productId, (used.get(line.productId) ?? 0) + line.quantity);
      }
    }
    return used;
  }, [avoirs, invoiceId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedInvoice) return;
    const lines = products
      .map((product) => ({
        productId: product.productId,
        quantity: Number(quantities[product.productId] ?? 0),
        quantityUnit: product.quantityUnit,
      }))
      .filter((line) => line.quantity > 0);
    if (lines.length === 0) {
      setError(copy.submitFailed);
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await submitAvoir({ originalInvoiceId: selectedInvoice.id, lines, files });
      setNotice(result.message);
      setInvoiceId("");
      setQuantities({});
      setFiles([]);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.submitFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="rounded-xl border border-sika-yellow/50 bg-gradient-to-r from-sika-yellow-soft/60 via-white to-white p-5">
        <h2 className="text-xl font-bold text-ink">{copy.title}</h2>
        <p className="mt-1 text-sm text-muted">{copy.description}</p>
      </header>

      {error ? <Alert>{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {!loading && invoices.length === 0 ? (
        <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">
          {copy.noEligibleInvoice}
        </p>
      ) : (
        <form onSubmit={(event) => void submit(event)} className="space-y-4 rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
          <label className="block text-sm font-semibold text-ink">
            {copy.invoice}
            <select
              required
              value={invoiceId}
              onChange={(event) => {
                setInvoiceId(event.target.value);
                setQuantities({});
              }}
              className="mt-1.5 h-11 w-full rounded-md border border-line bg-white px-3 font-normal"
              disabled={loading || invoices.length === 0}
            >
              <option value="">{copy.selectInvoice}</option>
              {invoices.map((invoice) => (
                <option key={invoice.id} value={invoice.id}>
                  {invoice.reference} · {invoice.invoiceDate}
                </option>
              ))}
            </select>
          </label>

          {products.length ? (
            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold text-ink">{copy.products}</legend>
              {products.map((product) => {
                const available = Math.max(0, product.quantity - (usedQuantities.get(product.productId) ?? 0));
                return (
                  <label key={product.productId} className="grid items-center gap-2 rounded-lg bg-canvas p-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
                    <span className="min-w-0">
                      <span className="block font-medium text-ink">{product.productName}</span>
                      <span className="block text-xs text-muted">
                        {copy.availableQuantity}: {available} {product.quantityUnit}
                      </span>
                    </span>
                    <span className="text-xs font-medium text-ink">
                      {copy.quantity}
                      <input
                        type="number"
                        min="0"
                        max={available}
                        step="1"
                        value={quantities[product.productId] ?? ""}
                        onChange={(event) =>
                          setQuantities((current) => ({ ...current, [product.productId]: event.target.value }))
                        }
                        className="mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm"
                        disabled={available === 0}
                      />
                    </span>
                  </label>
                );
              })}
            </fieldset>
          ) : null}

          <label className="block text-sm font-semibold text-ink">
            {copy.files}
            <input
              type="file"
              accept="image/*,application/pdf"
              multiple
              required
              onChange={(event) => {
                const selected = Array.from(event.target.files ?? []);
                if (selected.length > 5) {
                  setError(copy.fileHint);
                  setFiles([]);
                  return;
                }
                const unsupported = selected.some(
                  (file) =>
                    (file.type && !file.type.startsWith("image/") && file.type !== "application/pdf") ||
                    file.size > 8 * 1024 * 1024,
                );
                if (unsupported) {
                  setError(copy.fileHint);
                  setFiles([]);
                  return;
                }
                setError(null);
                setFiles(selected);
              }}
              className="mt-1.5 block w-full rounded-md border border-line bg-white p-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-[#F1E2D1] file:px-3 file:py-2 file:font-semibold file:text-[#6C1A1A]"
            />
            <span className="mt-1 block text-xs font-normal text-muted">{copy.fileHint}</span>
            {files.length ? (
              <span className="mt-1 block text-xs font-normal text-muted">
                {files.map((file) => file.name).join(" · ")}
              </span>
            ) : null}
          </label>
          <button
            type="submit"
            disabled={saving || loading || !selectedInvoice || files.length === 0}
            className="inline-flex min-h-11 items-center rounded-md bg-[#6C1A1A] px-4 text-sm font-semibold text-white hover:bg-[#541515] disabled:opacity-60"
          >
            {saving ? copy.submitting : copy.submit}
          </button>
        </form>
      )}

      <section className="space-y-3">
        <h3 className="text-lg font-semibold text-ink">{copy.title}</h3>
        {loading ? (
          <p className="text-sm text-muted">{messages.nav.loading}</p>
        ) : avoirs.length === 0 ? (
          <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">{copy.empty}</p>
        ) : (
          <div className="space-y-3">
            {avoirs.map((avoir) => (
              <article key={avoir.id} className="rounded-lg border border-line bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#6C1A1A]">{avoir.reference}</p>
                    <p className="text-sm text-muted">
                      {copy.originalInvoice}: {avoir.originalInvoiceReference ?? "—"}
                    </p>
                  </div>
                  <span className="rounded-full bg-canvas px-3 py-1 text-xs font-semibold text-ink">
                    {copy.statusLabels[avoir.status]}
                  </span>
                </div>
                <ul className="mt-3 space-y-1 text-sm text-ink">
                  {avoir.products.map((product) => (
                    <li key={`${avoir.id}-${product.productId}`}>
                      {product.productName} · {product.quantity} {product.quantityUnit}
                    </li>
                  ))}
                </ul>
                {avoir.status === "approved" ? (
                  <p className="mt-2 text-sm font-semibold text-ink">
                    {copy.pointsDeducted}: {formatPoints(avoir.pointsDeducted, locale)}
                  </p>
                ) : null}
                {avoir.adminNote ? <p className="mt-2 text-sm text-muted">{copy.reviewNote}: {avoir.adminNote}</p> : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  {avoir.fileUrls.map((url, index) => (
                    <a
                      key={url}
                      href={resolveMediaUrl(url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-semibold text-[#6C1A1A] hover:underline"
                    >
                      {copy.file} {index + 1}
                    </a>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
