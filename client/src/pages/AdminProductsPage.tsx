import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert } from "../components/Alert";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { useLanguage } from "../context/LanguageContext";
import {
  ApiError,
  createProductConfig,
  getAdminProducts,
  updateProductConfig,
} from "../lib/api";
import { translateError } from "../i18n/translations";
import type { AdminProduct } from "../types";

type ProductForm = {
  reference: string;
  name: string;
  imageUrl: string;
  jetonsPerRoll: string;
  rollsPerPalette: string;
  active: boolean;
};

const emptyForm: ProductForm = {
  reference: "",
  name: "",
  imageUrl: "",
  jetonsPerRoll: "",
  rollsPerPalette: "",
  active: true,
};

export function AdminProductsPage() {
  const { messages } = useLanguage();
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
      jetonsPerRoll: product.jetonsPerRollTenths === undefined
        ? ""
        : (product.jetonsPerRollTenths / 10).toFixed(1),
      rollsPerPalette: String(product.rollsPerPalette ?? ""),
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
    <div className="space-y-5">
      <AdminPageHeader
        title={copy.products}
        description={copy.productsDescription}
      />
      {error ? <Alert>{error}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      <form onSubmit={(event) => void submit(event)} className="grid gap-3 rounded-xl border border-sika-yellow/50 bg-gradient-to-br from-white to-sika-yellow-soft/30 p-4 shadow-sm sm:grid-cols-2 sm:gap-4 sm:p-5">
        <label className="text-sm font-medium">{copy.productReference}
          <input required maxLength={64} className={inputClass} value={form.reference} onChange={(event) => setForm((value) => ({ ...value, reference: event.target.value }))} />
        </label>
        <label className="text-sm font-medium">{copy.productName}
          <input required maxLength={160} className={inputClass} value={form.name} onChange={(event) => setForm((value) => ({ ...value, name: event.target.value }))} />
        </label>
        <label className="text-sm font-medium">{copy.jetonsPerRoll}
          <input required type="number" min="0.1" step="0.1" className={inputClass} value={form.jetonsPerRoll} onChange={(event) => setForm((value) => ({ ...value, jetonsPerRoll: event.target.value }))} />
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
        <div className="overflow-x-auto rounded-xl border border-sika-yellow/40 bg-white shadow-sm">
          <table className="min-w-[48rem] w-full text-left text-sm">
            <thead className="border-b border-line bg-canvas text-[11px] uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3">{copy.productReference}</th>
                <th className="px-4 py-3">{copy.productName}</th>
                <th className="px-4 py-3">{copy.productPointsRate}</th>
                <th className="px-4 py-3">{copy.rollsPerPalette}</th>
                <th className="px-4 py-3">{copy.actions}</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id} className="border-b border-line last:border-0 transition-colors hover:bg-canvas/50">
                  <td className="px-3 py-2.5">{product.reference}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{product.name}</span>
                      {product.isTurboBonus ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          {messages.addInvoice.turboBonusColumn}
                        </span>
                      ) : null}
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        product.active ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"
                      }`}>
                        {product.active ? copy.visible : copy.hidden}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    {product.isTurboBonus && product.pointsPerUnitCents !== undefined
                      ? `${product.pointsPerUnitCents / 100} point / seau`
                      : product.jetonsPerRollTenths === undefined
                        ? "—"
                        : `${(product.jetonsPerRollTenths / 10).toFixed(1)} jetons / rouleau`}
                  </td>
                  <td className="px-3 py-2.5">{product.rollsPerPalette ?? "—"}</td>
                  <td className="px-3 py-2.5">
                    {product.isTurboBonus ? "—" : (
                      <button type="button" onClick={() => edit(product)} className="font-semibold text-sika-red-dark hover:underline">
                        {copy.edit}
                      </button>
                    )}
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
