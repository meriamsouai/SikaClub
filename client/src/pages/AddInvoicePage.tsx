import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Alert } from "../components/Alert";
import { useLanguage } from "../context/LanguageContext";
import { ApiError, getProducts, submitInvoice } from "../lib/api";
import { translateError } from "../i18n/translations";
import { DISTRIBUTORS } from "../data/distributors";
import type { PublicProduct } from "../types";

type InvoiceLineDraft = {
  key: number;
  productId: string;
  distributor: string;
  quantity: string;
  quantityUnit: "rouleaux" | "palettes";
};

function todayDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Tunis",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function emptyLine(key: number): InvoiceLineDraft {
  return { key, productId: "", distributor: "", quantity: "", quantityUnit: "rouleaux" };
}

export function AddInvoicePage() {
  const { messages } = useLanguage();
  const copy = messages.addInvoice;
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [lines, setLines] = useState<InvoiceLineDraft[]>([emptyLine(0)]);
  const [invoiceDate, setInvoiceDate] = useState(todayDate);
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let active = true;
    getProducts()
      .then((result) => {
        if (active) setProducts(result.products);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.loadFailed);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [copy.loadFailed, messages]);

  function updateLine(key: number, patch: Partial<InvoiceLineDraft>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(false);
    if (!invoiceDate || lines.length === 0 || lines.some((line) => {
      const quantity = Number(line.quantity);
      return !line.productId || !line.distributor || !Number.isSafeInteger(quantity) || quantity < 1;
    })) {
      setError(copy.needProduct);
      return;
    }
    if (files.length === 0 || files.length > 5) {
      setError(copy.needFile);
      return;
    }

    const formData = new FormData();
    formData.append("invoiceDate", invoiceDate);
    formData.append(
      "lines",
      JSON.stringify(
        lines.map((line) => ({
          productId: line.productId,
          distributor: line.distributor,
          quantity: Number(line.quantity),
          quantityUnit: line.quantityUnit,
        })),
      ),
    );
    files.forEach((file) => formData.append("files", file));
    setSubmitting(true);
    try {
      await submitInvoice(formData);
      setSuccess(true);
      setLines([emptyLine(Date.now())]);
      setFiles([]);
      setInvoiceDate(todayDate());
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.submitFailed);
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    "mt-1 h-11 w-full rounded-md border border-line bg-white px-3 text-sm text-ink focus:border-sika-red focus:outline-none focus:ring-2 focus:ring-sika-red/15";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <p className="text-sm font-medium uppercase tracking-wide text-muted">{copy.eyebrow}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink">{copy.catalogTitle}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{copy.description}</p>
      </header>

      {error ? <Alert>{error}</Alert> : null}
      {success ? (
        <Alert tone="info">
          {copy.submitSuccess}{" "}
          <Link to="/historique" className="font-semibold underline">
            {copy.trackRequest}
          </Link>
        </Alert>
      ) : null}

      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-6 rounded-lg border border-line bg-white p-5 sm:p-7">
        <label className="block max-w-xs text-sm font-medium text-ink">
          {copy.invoiceDate}
          <input
            type="date"
            className={inputClass}
            value={invoiceDate}
            max={todayDate()}
            onChange={(event) => setInvoiceDate(event.target.value)}
            required
          />
        </label>

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-ink">{copy.productsTitle}</h2>
              <p className="mt-1 text-sm text-muted">{copy.estimatedHint}</p>
            </div>
            <button
              type="button"
              onClick={() => setLines((current) => [...current, emptyLine(Date.now())])}
              className="inline-flex h-10 items-center rounded-md border border-line px-3 text-sm font-semibold text-ink hover:bg-canvas"
            >
              {copy.addProduct}
            </button>
          </div>

          {loading ? <p className="text-sm text-muted">{messages.nav.loading}</p> : null}
          {lines.map((line, index) => {
            const product = products.find((item) => item.id === line.productId);
            return (
              <div key={line.key} className="grid gap-3 rounded-md border border-line p-4 md:grid-cols-2">
                <label className="block text-sm font-medium text-ink">
                  {copy.product}
                  <select
                    className={inputClass}
                    value={line.productId}
                    onChange={(event) => updateLine(line.key, { productId: event.target.value })}
                    required
                  >
                    <option value="">{copy.selectProduct}</option>
                    {products.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm font-medium text-ink">
                  {copy.distributor}
                  <select
                    className={inputClass}
                    value={line.distributor}
                    onChange={(event) => updateLine(line.key, { distributor: event.target.value })}
                    required
                  >
                    <option value="">{copy.selectDistributor}</option>
                    {DISTRIBUTORS.map((distributor) => (
                      <option key={distributor.name} value={distributor.name}>
                        {distributor.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm font-medium text-ink">
                  {copy.quantity}
                  <input
                    type="number"
                    min="1"
                    step="1"
                    className={inputClass}
                    value={line.quantity}
                    onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                    placeholder={copy.quantityPlaceholder}
                    required
                  />
                </label>
                <label className="block text-sm font-medium text-ink">
                  {copy.unitLabel}
                  <select
                    className={inputClass}
                    value={line.quantityUnit}
                    onChange={(event) =>
                      updateLine(line.key, { quantityUnit: event.target.value as InvoiceLineDraft["quantityUnit"] })
                    }
                  >
                    <option value="rouleaux">{copy.quantityRolls}</option>
                    <option value="palettes">
                      {copy.quantityPalettes}
                      {product ? ` (${product.rollsPerPalette} ${copy.quantityRolls.toLowerCase()})` : ""}
                    </option>
                  </select>
                </label>
                {lines.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                    className="justify-self-start text-sm font-semibold text-sika-red-dark hover:underline md:col-span-2"
                  >
                    {copy.removeLine}
                  </button>
                ) : null}
                <span className="sr-only">{index + 1}</span>
              </div>
            );
          })}
        </section>

        <label className="block text-sm font-medium text-ink">
          {copy.uploadLabel}
          <input
            type="file"
            accept="image/*,application/pdf"
            multiple
            className="mt-2 block w-full text-sm text-muted file:mr-3 file:rounded-md file:border-0 file:bg-sika-yellow-soft file:px-4 file:py-2 file:font-semibold file:text-ink"
            onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, 5))}
          />
          <span className="mt-1 block text-xs text-muted">{copy.uploadHint}</span>
          {files.length ? (
            <span className="mt-2 block text-xs text-muted">{files.map((file) => file.name).join(", ")}</span>
          ) : null}
        </label>

        <button
          type="submit"
          disabled={submitting || loading || products.length === 0}
          className="inline-flex h-11 items-center justify-center rounded-md bg-sika-red px-6 text-sm font-semibold text-white hover:bg-sika-red-dark disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? copy.submitting : copy.submit}
        </button>
      </form>
    </div>
  );
}
