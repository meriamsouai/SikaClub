import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert } from "../components/Alert";
import { useLanguage } from "../context/LanguageContext";
import {
  ApiError,
  createProductConfig,
  getAdminProducts,
  updateProductConfig,
} from "../lib/api";
import { formatTnd } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { AdminProduct } from "../types";

type ProductForm = {
  reference: string;
  name: string;
  imageUrl: string;
  indicativePriceTnd: string;
  coefficient: string;
  rollsPerPalette: string;
  active: boolean;
};

const emptyForm: ProductForm = {
  reference: "",
  name: "",
  imageUrl: "",
  indicativePriceTnd: "",
  coefficient: "1",
  rollsPerPalette: "",
  active: true,
};

export function AdminProductsPage() {
  const { locale, messages } = useLanguage();
  const copy = messages.admin;
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getAdminProducts();
      setProducts(result.products);
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [copy.loadFailed, messages]);

  useEffect(() => {
    void load();
  }, [load]);

  function edit(product: AdminProduct) {
    setEditingId(product.id);
    setForm({
      reference: product.reference,
      name: product.name,
      imageUrl: product.imageUrl,
      indicativePriceTnd: (product.indicativePriceCents / 100).toFixed(2),
      coefficient: (product.coefficientBps / 10_000).toString(),
      rollsPerPalette: String(product.rollsPerPalette),
      active: product.active,
    });
    setNotice(null);
    setError(null);
  }

  function reset() {
    setEditingId(null);
    setForm(emptyForm);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (editingId) {
        await updateProductConfig(editingId, form);
      } else {
        await createProductConfig(form);
      }
      setNotice(copy.productSaved);
      reset();
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.actionFailed);
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "mt-1 h-10 w-full rounded-md border border-line bg-white px-3 text-sm focus:border-sika-red focus:outline-none focus:ring-2 focus:ring-sika-red/15";

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-ink">{copy.products}</h1>
        <p className="mt-2 text-sm text-muted">{copy.productsDescription}</p>
      </header>
      {error ? <Alert>{error}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      <form onSubmit={(event) => void submit(event)} className="grid gap-4 rounded-lg border border-line bg-white p-5 sm:grid-cols-2">
        <label className="text-sm font-medium">{copy.productReference}
          <input required maxLength={64} className={inputClass} value={form.reference} onChange={(event) => setForm((value) => ({ ...value, reference: event.target.value }))} />
        </label>
        <label className="text-sm font-medium">{copy.productName}
          <input required maxLength={160} className={inputClass} value={form.name} onChange={(event) => setForm((value) => ({ ...value, name: event.target.value }))} />
        </label>
        <label className="text-sm font-medium">{copy.productPrice}
          <input required type="number" min="0.01" step="0.01" className={inputClass} value={form.indicativePriceTnd} onChange={(event) => setForm((value) => ({ ...value, indicativePriceTnd: event.target.value }))} />
        </label>
        <label className="text-sm font-medium">{copy.productCoefficient}
          <input required type="number" min="0.0001" max="1.2" step="0.0001" className={inputClass} value={form.coefficient} onChange={(event) => setForm((value) => ({ ...value, coefficient: event.target.value }))} />
        </label>
        <label className="text-sm font-medium">{copy.rollsPerPalette}
          <input required type="number" min="1" step="1" className={inputClass} value={form.rollsPerPalette} onChange={(event) => setForm((value) => ({ ...value, rollsPerPalette: event.target.value }))} />
        </label>
        <label className="text-sm font-medium">{copy.productImage}
          <input type="text" className={inputClass} value={form.imageUrl} onChange={(event) => setForm((value) => ({ ...value, imageUrl: event.target.value }))} />
        </label>
        {editingId ? (
          <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
            <input type="checkbox" checked={form.active} onChange={(event) => setForm((value) => ({ ...value, active: event.target.checked }))} />
            {copy.productActive}
          </label>
        ) : null}
        <div className="flex gap-2 sm:col-span-2">
          <button type="submit" disabled={saving} className="h-10 rounded-md bg-sika-red px-4 text-sm font-semibold text-white disabled:opacity-60">
            {saving ? copy.saving : editingId ? copy.saveProduct : copy.addProduct}
          </button>
          {editingId ? (
            <button type="button" onClick={reset} className="h-10 rounded-md border border-line px-4 text-sm font-semibold">
              {copy.cancel}
            </button>
          ) : null}
        </div>
      </form>

      {loading ? <p className="text-sm text-muted">{messages.nav.loading}</p> : (
        <div className="overflow-x-auto rounded-lg border border-line bg-white">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-line bg-canvas text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3">{copy.productReference}</th>
                <th className="px-4 py-3">{copy.productName}</th>
                <th className="px-4 py-3">{copy.productPrice}</th>
                <th className="px-4 py-3">{copy.productCoefficient}</th>
                <th className="px-4 py-3">{copy.rollsPerPalette}</th>
                <th className="px-4 py-3">{copy.actions}</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">{product.reference}</td>
                  <td className="px-4 py-3">{product.name}{product.active ? "" : ` · ${copy.hidden}`}</td>
                  <td className="px-4 py-3">{formatTnd(product.indicativePriceCents / 100, locale)}</td>
                  <td className="px-4 py-3">{(product.coefficientBps / 10_000).toFixed(4)}</td>
                  <td className="px-4 py-3">{product.rollsPerPalette}</td>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => edit(product)} className="font-semibold text-sika-red-dark hover:underline">
                      {copy.edit}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
