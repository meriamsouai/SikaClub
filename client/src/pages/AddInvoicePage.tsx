import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Alert } from "../components/Alert";
import { useLanguage } from "../context/LanguageContext";
import { ApiError, getProducts, submitInvoice } from "../lib/api";
import { translateError } from "../i18n/translations";
import { DISTRIBUTORS } from "../data/distributors";
import type { PublicProduct } from "../types";

type InvoiceLineDraft = {
  key: string;
  productId: string;
  distributor: string;
  quantity: string;
  quantityUnit: "rouleaux" | "palettes";
};

type LineWizardStep = "product" | "distributor" | "quantity";
type PageStep = 1 | 2 | 3;

const MAX_INVOICE_FILES = 5;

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

function emptyLineDraft(): Omit<InvoiceLineDraft, "key"> {
  return {
    productId: "",
    distributor: "",
    quantity: "",
    quantityUnit: "rouleaux",
  };
}

function ProductThumbnail({ product }: { product: PublicProduct }) {
  const [failed, setFailed] = useState(!product.imageUrl);
  useEffect(() => {
    setFailed(!product.imageUrl);
  }, [product.id, product.imageUrl]);
  if (failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-sika-yellow-soft to-white text-4xl" aria-hidden="true">
        📦
      </div>
    );
  }
  return (
    <img
      src={product.imageUrl}
      alt={product.name}
      className="h-full w-full object-contain p-3"
      onError={() => setFailed(true)}
    />
  );
}

function DistributorLogo({ name, logoUrl }: { name: string; logoUrl: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    const initials = name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase();
    return (
      <div className="flex h-16 w-full items-center justify-center rounded-md bg-sika-yellow-soft text-sm font-bold text-sika-red-dark">
        {initials}
      </div>
    );
  }
  return (
    <div className="flex h-16 w-full items-center justify-center rounded-md bg-white px-2">
      <img
        src={logoUrl}
        alt={name}
        className="max-h-14 w-auto max-w-full object-contain"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

export function AddInvoicePage() {
  const { messages } = useLanguage();
  const copy = messages.addInvoice;
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [lines, setLines] = useState<InvoiceLineDraft[]>([]);
  const [draft, setDraft] = useState(emptyLineDraft);
  const [wizardStep, setWizardStep] = useState<LineWizardStep>("product");
  const [wizardOpen, setWizardOpen] = useState(true);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [pageStep, setPageStep] = useState<PageStep>(1);
  const [invoiceDate, setInvoiceDate] = useState(todayDate);
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const draftProduct = products.find((product) => product.id === draft.productId);
  const wizardSteps = [
    { id: "product" as const, label: copy.substepProduct },
    { id: "distributor" as const, label: copy.substepDistributor },
    { id: "quantity" as const, label: copy.substepQuantity },
  ];
  const activeWizardStep = wizardSteps.findIndex((step) => step.id === wizardStep);
  const wizardTitle =
    wizardStep === "product"
      ? copy.pickProduct
      : wizardStep === "distributor"
        ? copy.pickDistributor
        : copy.pickQuantity;
  const pageSteps = [
    { number: 1, label: copy.step1 },
    { number: 2, label: copy.step2 },
    { number: 3, label: copy.step3 },
  ];
  const inputClass =
    "mt-1.5 h-11 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-sika-red focus:ring-2 focus:ring-sika-red/20";

  function clearNotice() {
    setError(null);
    setSuccess(false);
  }

  function startLine() {
    clearNotice();
    setDraft(emptyLineDraft());
    setWizardStep("product");
    setEditingKey(null);
    setWizardOpen(true);
  }

  function editLine(line: InvoiceLineDraft) {
    clearNotice();
    setDraft({
      productId: line.productId,
      distributor: line.distributor,
      quantity: line.quantity,
      quantityUnit: line.quantityUnit,
    });
    setEditingKey(line.key);
    setWizardStep("product");
    setWizardOpen(true);
  }

  function cancelLine() {
    setDraft(emptyLineDraft());
    setWizardStep("product");
    setEditingKey(null);
    setWizardOpen(false);
    setError(null);
  }

  function goBackInWizard() {
    setError(null);
    if (wizardStep === "quantity") {
      setWizardStep("distributor");
    } else if (wizardStep === "distributor") {
      setWizardStep("product");
    } else {
      cancelLine();
    }
  }

  function selectProduct(productId: string) {
    setDraft((current) => ({ ...current, productId }));
    setWizardStep("distributor");
    setError(null);
  }

  function selectDistributor(distributor: string) {
    setDraft((current) => ({ ...current, distributor }));
    setWizardStep("quantity");
    setError(null);
  }

  function addOrUpdateLine() {
    const quantity = Number(draft.quantity);
    if (
      !draft.productId ||
      !draft.distributor ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1
    ) {
      setError(copy.needProduct);
      return;
    }
    const nextLine: InvoiceLineDraft = {
      ...draft,
      key: editingKey ?? crypto.randomUUID(),
      quantity: String(quantity),
    };
    setLines((current) =>
      editingKey
        ? current.map((line) => (line.key === editingKey ? nextLine : line))
        : [...current, nextLine],
    );
    setDraft(emptyLineDraft());
    setWizardStep("product");
    setEditingKey(null);
    setWizardOpen(false);
    setError(null);
  }

  function removeLine(key: string) {
    setLines((current) => current.filter((line) => line.key !== key));
    if (editingKey === key) cancelLine();
  }

  function addFiles(incoming: FileList | null) {
    if (!incoming || incoming.length === 0) return;
    const selected = Array.from(incoming);
    const availableSlots = MAX_INVOICE_FILES - files.length;
    if (selected.length > availableSlots) setError(copy.maxFilesReached);
    setFiles((current) => [...current, ...selected.slice(0, Math.max(0, availableSlots))]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function removeFile(index: number) {
    setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index));
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function continueToUpload() {
    if (lines.length === 0 || wizardOpen) {
      setError(copy.needProduct);
      return;
    }
    setError(null);
    setPageStep(2);
  }

  function continueToReview() {
    if (!invoiceDate) {
      setError(copy.needInvoiceDate);
      return;
    }
    if (files.length === 0) {
      setError(copy.needFile);
      return;
    }
    setError(null);
    setPageStep(3);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearNotice();
    if (!invoiceDate || lines.length === 0 || files.length === 0) {
      setError(!invoiceDate ? copy.needInvoiceDate : files.length === 0 ? copy.needFile : copy.needProduct);
      return;
    }
    const body = new FormData();
    body.append("invoiceDate", invoiceDate);
    body.append(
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
    files.forEach((file) => body.append("files", file));
    setSubmitting(true);
    try {
      await submitInvoice(body);
      setSuccess(true);
      setLines([]);
      setFiles([]);
      setInvoiceDate(todayDate());
      setPageStep(1);
      setWizardOpen(true);
      setDraft(emptyLineDraft());
      setWizardStep("product");
      setEditingKey(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.submitFailed);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="text-center">
        <p className="text-sm font-medium uppercase tracking-wide text-muted">{copy.eyebrow}</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{copy.catalogTitle}</h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-muted">{copy.description}</p>
      </header>

      <ol className="mx-auto flex w-full max-w-2xl items-start justify-center gap-0 px-2">
        {pageSteps.map((step, index) => {
          const done = pageStep > step.number;
          const active = pageStep === step.number;
          return (
            <li key={step.number} className="flex flex-1 items-start">
              <div className="flex w-full flex-col items-center text-center">
                <div className="flex w-full items-center">
                  {index > 0 ? (
                    <div className={`h-0.5 flex-1 ${done ? "bg-sika-red" : "bg-line"}`} aria-hidden="true" />
                  ) : (
                    <div className="flex-1" aria-hidden="true" />
                  )}
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${
                      done
                        ? "border-sika-red bg-sika-red text-white"
                        : active
                          ? "border-sika-red bg-sika-yellow text-ink"
                          : "border-line bg-white text-muted"
                    }`}
                  >
                    {done ? "✓" : step.number}
                  </span>
                  {index < pageSteps.length - 1 ? (
                    <div className={`h-0.5 flex-1 ${done ? "bg-sika-red" : "bg-line"}`} aria-hidden="true" />
                  ) : (
                    <div className="flex-1" aria-hidden="true" />
                  )}
                </div>
                <p className={`mt-2 max-w-[8rem] text-xs font-semibold leading-4 sm:text-sm ${active || done ? "text-ink" : "text-muted"}`}>
                  {step.label}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      {error ? <Alert>{error}</Alert> : null}
      {success ? (
        <Alert tone="info">
          {copy.submitSuccess}{" "}
          <Link to="/historique" className="font-semibold underline">
            {copy.trackRequest}
          </Link>
        </Alert>
      ) : null}

      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-5">
        {pageStep === 1 ? (
          <section className="overflow-hidden rounded-xl border-2 border-sika-yellow bg-white shadow-sm">
            <div className="border-b border-line bg-canvas/80 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sika-yellow text-sm font-bold text-ink">
                  1
                </span>
                <div>
                  <h2 className="text-base font-semibold text-ink sm:text-lg">{copy.productsTitle}</h2>
                  <p className="text-xs text-muted sm:text-sm">{copy.catalogHint}</p>
                </div>
              </div>
              {wizardOpen ? (
                <>
                  <p className="mt-4 text-sm font-semibold text-sika-red">{wizardTitle}</p>
                  <ol className="mt-3 flex items-start">
                    {wizardSteps.map((step, index) => {
                      const done = index < activeWizardStep;
                      const active = index === activeWizardStep;
                      return (
                        <li key={step.id} className="flex min-w-0 flex-1 items-start">
                          <div className="flex w-full flex-col items-center text-center">
                            <div className="flex w-full items-center">
                              {index > 0 ? (
                                <div className={`h-0.5 flex-1 ${done || active ? "bg-sika-red" : "bg-line"}`} />
                              ) : (
                                <div className="flex-1" />
                              )}
                              <span
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-bold ${
                                  done
                                    ? "border-sika-red bg-sika-red text-white"
                                    : active
                                      ? "border-sika-red bg-sika-yellow text-ink"
                                      : "border-line bg-white text-muted"
                                }`}
                              >
                                {done ? "✓" : index + 1}
                              </span>
                              {index < wizardSteps.length - 1 ? (
                                <div className={`h-0.5 flex-1 ${done ? "bg-sika-red" : "bg-line"}`} />
                              ) : (
                                <div className="flex-1" />
                              )}
                            </div>
                            <p className={`mt-1.5 px-1 text-[10px] font-semibold leading-tight sm:text-xs ${done || active ? "text-ink" : "text-muted"}`}>
                              {step.label}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </>
              ) : null}
            </div>

            <div className="space-y-5 p-4 sm:p-5">
              {loading ? <p className="text-sm text-muted">{messages.nav.loading}</p> : null}
              {!loading && products.length === 0 ? <Alert>{copy.loadFailed}</Alert> : null}
              {wizardOpen && wizardStep === "product" ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {products.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => selectProduct(product.id)}
                      className={`overflow-hidden rounded-xl border-2 bg-white text-left transition-all hover:border-sika-red hover:shadow-md ${
                        draft.productId === product.id ? "border-sika-red shadow-md ring-2 ring-sika-red/20" : "border-ink/20"
                      }`}
                    >
                      <div className="aspect-[4/3] bg-canvas">
                        <ProductThumbnail product={product} />
                      </div>
                      <p className="px-2 py-3 text-center text-sm font-semibold leading-snug text-ink">{product.name}</p>
                    </button>
                  ))}
                </div>
              ) : null}

              {wizardOpen && wizardStep === "distributor" ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {DISTRIBUTORS.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => selectDistributor(item.name)}
                      className={`flex flex-col items-center gap-2 rounded-xl border-2 bg-white p-3 text-center transition-all hover:border-sika-red hover:shadow-md ${
                        draft.distributor === item.name ? "border-sika-red shadow-md ring-2 ring-sika-red/20" : "border-ink/20"
                      }`}
                    >
                      <DistributorLogo name={item.name} logoUrl={item.logoUrl} />
                      <span className="text-xs font-semibold leading-snug text-ink">{item.name}</span>
                    </button>
                  ))}
                </div>
              ) : null}

              {wizardOpen && wizardStep === "quantity" ? (
                <div className="mx-auto max-w-md space-y-4">
                  {draftProduct ? (
                    <div className="flex items-center gap-3 rounded-lg border border-line bg-canvas/40 p-3">
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-line bg-white">
                        <ProductThumbnail product={draftProduct} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink">{draftProduct.name}</p>
                        <p className="text-xs text-muted">{draft.distributor}</p>
                      </div>
                    </div>
                  ) : null}
                  <label className="block text-sm font-medium text-ink">
                    {copy.quantity}
                    <input
                      type="number"
                      min="1"
                      step="1"
                      inputMode="numeric"
                      value={draft.quantity}
                      placeholder={copy.quantityPlaceholder}
                      onChange={(event) => setDraft((current) => ({ ...current, quantity: event.target.value }))}
                      className={inputClass}
                      autoFocus
                      required
                    />
                  </label>
                  <label className="block text-sm font-medium text-ink">
                    {copy.unitLabel}
                    <select
                      value={draft.quantityUnit}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          quantityUnit: event.target.value as InvoiceLineDraft["quantityUnit"],
                        }))
                      }
                      className={inputClass}
                    >
                      <option value="rouleaux">{copy.quantityRolls}</option>
                      <option value="palettes">
                        {copy.quantityPalettes}
                        {draftProduct ? ` (${draftProduct.rollsPerPalette} ${copy.quantityRolls.toLowerCase()})` : ""}
                      </option>
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={addOrUpdateLine}
                    className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-sika-red px-4 text-sm font-semibold text-white hover:bg-sika-red-dark"
                  >
                    {editingKey ? copy.confirmLine : copy.addProduct}
                  </button>
                </div>
              ) : null}

              {wizardOpen ? (
                <div className="flex flex-wrap justify-between gap-2">
                  <button
                    type="button"
                    onClick={goBackInWizard}
                    className="inline-flex h-10 items-center justify-center rounded-lg border border-line px-4 text-sm font-semibold text-ink hover:bg-canvas"
                  >
                    {wizardStep === "product" ? copy.cancel : copy.back}
                  </button>
                  {editingKey ? (
                    <button
                      type="button"
                      onClick={cancelLine}
                      className="inline-flex h-10 items-center justify-center rounded-lg border border-line px-4 text-sm font-semibold text-ink hover:bg-canvas"
                    >
                      {copy.cancel}
                    </button>
                  ) : null}
                </div>
              ) : null}

              {!wizardOpen ? (
                <div className="space-y-3">
                  {lines.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
                      {copy.noLinesYet}
                    </p>
                  ) : (
                    lines.map((line) => {
                      const product = products.find((item) => item.id === line.productId);
                      const rolls = Number(line.quantity) * (line.quantityUnit === "palettes" ? product?.rollsPerPalette ?? 0 : 1);
                      return (
                        <div key={line.key} className="flex items-start gap-3 rounded-lg border border-line bg-canvas/40 px-3 py-3">
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md border border-line bg-white">
                            {product ? <ProductThumbnail product={product} /> : null}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold leading-5 text-ink">{product?.name ?? "—"}</p>
                            <p className="mt-0.5 text-xs text-muted">{line.distributor}</p>
                            <p className="mt-1 text-xs text-ink">
                              {line.quantity} {line.quantityUnit === "palettes" ? copy.quantityPalettes : copy.quantityRolls}
                              {line.quantityUnit === "palettes" && product
                                ? ` (${rolls} ${copy.quantityRolls.toLowerCase()})`
                                : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-start gap-1">
                            <button
                              type="button"
                              title={copy.editLine}
                              aria-label={copy.editLine}
                              onClick={() => editLine(line)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line bg-white text-ink hover:border-sika-red hover:text-sika-red"
                            >
                              <span aria-hidden="true">✎</span>
                            </button>
                            <button
                              type="button"
                              title={copy.removeLine}
                              aria-label={copy.removeLine}
                              onClick={() => removeLine(line.key)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line bg-white text-sika-red hover:border-sika-red hover:bg-sika-yellow-soft"
                            >
                              <span aria-hidden="true">×</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div className="flex flex-wrap justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={startLine}
                      className="inline-flex h-11 items-center justify-center rounded-lg border border-line px-4 text-sm font-semibold text-ink hover:bg-canvas"
                    >
                      {copy.addAnother}
                    </button>
                    <button
                      type="button"
                      onClick={continueToUpload}
                      disabled={lines.length === 0}
                      className="inline-flex h-11 items-center justify-center rounded-lg bg-sika-red px-5 text-sm font-semibold text-white hover:bg-sika-red-dark disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {copy.continueToUpload}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {pageStep === 2 ? (
          <section className="overflow-hidden rounded-xl border-2 border-sika-yellow bg-white shadow-sm">
            <div className="flex items-center gap-3 border-b border-line bg-canvas/80 px-5 py-4">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sika-yellow text-sm font-bold text-ink">2</span>
              <div>
                <h2 className="text-base font-semibold text-ink sm:text-lg">{copy.uploadLabel}</h2>
                <p className="text-xs text-muted sm:text-sm">{copy.uploadHint}</p>
              </div>
            </div>
            <div className="space-y-5 p-5">
              <label className="block max-w-xs text-sm font-medium text-ink">
                {copy.invoiceDate}
                <input
                  type="date"
                  value={invoiceDate}
                  max={todayDate()}
                  onChange={(event) => setInvoiceDate(event.target.value)}
                  className={inputClass}
                  required
                />
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,application/pdf"
                multiple
                className="sr-only"
                onChange={(event) => addFiles(event.target.files)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={files.length >= MAX_INVOICE_FILES}
                className="inline-flex h-11 items-center justify-center rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink hover:border-sika-red disabled:cursor-not-allowed disabled:opacity-50"
              >
                {files.length ? copy.addMoreFiles : copy.chooseFile}
              </button>
              {files.length === 0 ? (
                <p className="text-sm text-muted">{copy.needFile}</p>
              ) : (
                <ul className="space-y-2">
                  {files.map((file, index) => (
                    <li key={`${file.name}-${file.lastModified}-${index}`} className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
                      <span className="min-w-0 truncate text-sm text-ink">{file.name}</span>
                      <button
                        type="button"
                        onClick={() => removeFile(index)}
                        className="shrink-0 text-sm font-semibold text-sika-red hover:underline"
                      >
                        {copy.removeFile}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPageStep(1);
                    setError(null);
                  }}
                  className="inline-flex h-11 items-center justify-center rounded-lg border border-line px-4 text-sm font-semibold text-ink hover:bg-canvas"
                >
                  {copy.backToProducts}
                </button>
                <button
                  type="button"
                  onClick={continueToReview}
                  className="inline-flex h-11 items-center justify-center rounded-lg bg-sika-red px-5 text-sm font-semibold text-white hover:bg-sika-red-dark"
                >
                  {copy.continueToSubmit}
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {pageStep === 3 ? (
          <section className="overflow-hidden rounded-xl border-2 border-sika-yellow bg-white shadow-sm">
            <div className="border-b border-line bg-canvas/80 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sika-yellow text-sm font-bold text-ink">3</span>
                <div>
                  <h2 className="text-base font-semibold text-ink sm:text-lg">{copy.step3}</h2>
                  <p className="text-xs text-muted sm:text-sm">{copy.recapTable}</p>
                </div>
              </div>
            </div>
            <div className="space-y-5 p-5">
              <p className="text-sm text-muted">
                {copy.invoiceDate}: <span className="font-semibold text-ink">{invoiceDate}</span>
              </p>
              <div className="space-y-2">
                {lines.map((line) => {
                  const product = products.find((item) => item.id === line.productId);
                  return (
                    <div key={line.key} className="flex items-center gap-3 rounded-lg border border-line px-3 py-3">
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded border border-line bg-white">
                        {product ? <ProductThumbnail product={product} /> : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink">{product?.name}</p>
                        <p className="truncate text-xs text-muted">{line.distributor}</p>
                      </div>
                      <p className="shrink-0 text-right text-sm tabular-nums text-ink">
                        {line.quantity} {line.quantityUnit === "palettes" ? copy.quantityPalettes : copy.quantityRolls}
                      </p>
                    </div>
                  );
                })}
              </div>
              <p className="text-sm text-muted">
                {files.length} {files.length === 1 ? copy.selectedFile : copy.selectedFiles}
              </p>
              <div className="flex flex-wrap justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPageStep(2);
                    setError(null);
                  }}
                  className="inline-flex h-11 items-center justify-center rounded-lg border border-line px-4 text-sm font-semibold text-ink hover:bg-canvas"
                >
                  {copy.backToUpload}
                </button>
                <button
                  type="submit"
                  disabled={submitting || loading}
                  className="inline-flex h-11 items-center justify-center rounded-lg bg-sika-red px-6 text-sm font-semibold text-white hover:bg-sika-red-dark disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? copy.submitting : copy.submit}
                </button>
              </div>
            </div>
          </section>
        ) : null}
      </form>
    </div>
  );
}
