import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AdminPageTabs } from "../components/AdminPageTabs";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { Alert } from "../components/Alert";
import { ImageUploadField } from "../components/ImageUploadField";
import { TextField } from "../components/TextField";
import { useLanguage } from "../context/LanguageContext";
import {
  ApiError,
  createGift,
  getAdminGifts,
  hideGift,
  restoreGift,
  updateGift,
} from "../lib/api";
import { formatPoints, formatTnd } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { AdminGift } from "../types";

const emptyForm = {
  name: "",
  valueTnd: "",
  pointsRequired: "",
};

const API_URL = import.meta.env.VITE_API_URL ?? "";

function giftImageSrc(imageUrl: string) {
  if (!imageUrl) return "";
  if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://") || imageUrl.startsWith("/images/")) {
    return imageUrl;
  }
  return `${API_URL}${imageUrl}`;
}

export function AdminGiftsPage() {
  const { locale, messages } = useLanguage();
  const copy = messages.admin;
  const [tab, setTab] = useState<"form" | "list">("form");
  const [gifts, setGifts] = useState<AdminGift[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingImageUrl, setEditingImageUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const activeGifts = useMemo(() => gifts.filter((gift) => gift.active), [gifts]);
  const hiddenGifts = useMemo(() => gifts.filter((gift) => !gift.active), [gifts]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getAdminGifts();
      setGifts(result.gifts);
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [copy.loadFailed, messages]);

  useEffect(() => {
    void load();
  }, [load]);

  function startEdit(gift: AdminGift) {
    setEditingId(gift.id);
    setForm({
      name: gift.name,
      valueTnd: String(gift.valueTnd),
      pointsRequired: String(gift.pointsRequired),
    });
    setImageFile(null);
    setEditingImageUrl(giftImageSrc(gift.imageUrl));
    setMessage(null);
    setError(null);
    setTab("form");
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm);
    setImageFile(null);
    setEditingImageUrl("");
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const body = new FormData();
      body.set("name", form.name.trim());
      body.set("valueTnd", form.valueTnd);
      body.set("pointsRequired", form.pointsRequired);
      if (imageFile) body.set("image", imageFile);

      if (editingId) {
        await updateGift(editingId, body);
        setMessage(copy.giftUpdated);
      } else {
        await createGift(body);
        setMessage(copy.giftCreated);
      }
      resetForm();
      await load();
      setTab("list");
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.actionFailed);
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(gift: AdminGift) {
    setError(null);
    setMessage(null);
    try {
      if (gift.active) {
        await hideGift(gift.id);
        setMessage(copy.giftHidden);
      } else {
        await restoreGift(gift.id);
        setMessage(copy.giftRestored);
      }
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.actionFailed);
    }
  }

  function renderGiftCard(gift: AdminGift) {
    return (
      <article
        key={gift.id}
        className={`rounded-xl border p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${
          gift.active ? "border-emerald-200 bg-white" : "border-dashed border-slate-300 bg-slate-50/80 opacity-80"
        }`}
      >
        <div className="mb-3 aspect-[4/3] overflow-hidden rounded-md bg-sika-yellow-soft p-3">
          <img
            src={giftImageSrc(gift.imageUrl) || "/images/gifts-temp.jpg"}
            alt=""
            className="h-full w-full object-contain"
          />
        </div>
        <h3 className="text-sm font-semibold text-ink">{gift.name}</h3>
        <p className="mt-2 text-xs text-muted">
          {formatTnd(gift.valueTnd, locale)} · {formatPoints(gift.pointsRequired, locale)} {copy.pointsShort}
        </p>
        <p className="mt-1 text-xs font-medium text-ink">{gift.active ? copy.visible : copy.hidden}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => startEdit(gift)}
            className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold hover:bg-canvas"
          >
            {copy.edit}
          </button>
          <button
            type="button"
            onClick={() => void toggleActive(gift)}
            className="rounded-md bg-sika-yellow px-3 py-1.5 text-xs font-semibold text-ink hover:bg-sika-yellow/80"
          >
            {gift.active ? copy.hide : copy.restore}
          </button>
        </div>
      </article>
    );
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={copy.gifts}
        description={copy.giftsDescription}
        backTo="/admin"
        backLabel={copy.backToDashboard}
      />

      <AdminPageTabs
        formLabel={copy.tabForm}
        listLabel={copy.tabList}
        active={tab}
        onChange={setTab}
      />

      {error ? <Alert>{error}</Alert> : null}
      {message ? <Alert tone="warning">{message}</Alert> : null}

      {tab === "form" ? (
        <form className="space-y-4 rounded-xl border border-sika-yellow/50 bg-gradient-to-br from-white to-sika-yellow-soft/30 p-4 shadow-sm sm:p-5" onSubmit={handleSubmit}>
          <h2 className="text-base font-semibold text-ink">{editingId ? copy.editGift : copy.addGift}</h2>
          <TextField
            label={copy.giftName}
            name="name"
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            required
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={copy.giftValue}
              name="valueTnd"
              type="number"
              min={0}
              value={form.valueTnd}
              onChange={(event) => setForm((current) => ({ ...current, valueTnd: event.target.value }))}
              required
            />
            <TextField
              label={copy.giftPoints}
              name="pointsRequired"
              type="number"
              min={0}
              value={form.pointsRequired}
              onChange={(event) => setForm((current) => ({ ...current, pointsRequired: event.target.value }))}
              required
            />
          </div>
          <div className="max-w-sm">
            <ImageUploadField
              label={copy.giftImage}
              chooseLabel={copy.imageChoose}
              clearLabel={copy.imageClear}
              file={imageFile}
              onFileChange={setImageFile}
              existingUrl={editingImageUrl}
              previewAspectClassName="aspect-[4/3]"
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 items-center rounded-md bg-sika-red px-4 text-sm font-semibold text-white hover:bg-sika-red-dark disabled:opacity-60"
            >
              {submitting ? copy.saving : editingId ? copy.saveGift : copy.createGift}
            </button>
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex h-10 items-center rounded-md border border-line px-4 text-sm font-semibold text-ink hover:bg-canvas"
              >
                {messages.dashboard.cancel}
              </button>
            ) : null}
          </div>
        </form>
      ) : loading ? (
        <p className="text-sm text-muted">{messages.nav.loading}</p>
      ) : gifts.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
          —
        </p>
      ) : (
        <div className="space-y-8">
          <section className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/35 p-4 sm:p-5">
            <header className="flex items-center justify-between gap-3">
              <h2 className="font-semibold text-emerald-900">{copy.sectionActive}</h2>
              <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold tabular-nums text-emerald-800">{activeGifts.length}</span>
            </header>
            {activeGifts.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line px-4 py-5 text-sm text-muted">—</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{activeGifts.map(renderGiftCard)}</div>
            )}
          </section>
          <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-100/70 p-4 sm:p-5">
            <header className="flex items-center justify-between gap-3">
              <h2 className="font-semibold text-slate-700">{copy.sectionHidden}</h2>
              <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold tabular-nums text-slate-600">{hiddenGifts.length}</span>
            </header>
            {hiddenGifts.length === 0 ? (
              <p className="text-sm text-muted">—</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{hiddenGifts.map(renderGiftCard)}</div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
