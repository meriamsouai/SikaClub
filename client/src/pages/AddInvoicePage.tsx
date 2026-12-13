import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Alert } from "../components/Alert";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useLanguage } from "../context/LanguageContext";
import { ApiError, getProducts, previewInvoicePoints, submitInvoice } from "../lib/api";
import { formatPoints } from "../lib/format";
import { translateError } from "../i18n/translations";
import { DISTRIBUTORS } from "../data/distributors";
import type { PublicProduct } from "../types";

type InvoiceLineDraft = {
  key: string;
  productId: string;
  distributor: string;
  quantity: string;
  quantityUnit: "rouleaux" | "palettes";
  igolflexIncluded: boolean;
  igolflexQuantity: string;
};

type LineWizardStep = "product" | "distributor" | "quantity" | "turboBonus";
type IgolflexChoice = "ask" | "yes";
type PageStep = 1 | 2 | 3;

const MAX_INVOICE_FILES = 5;

function emptyLineDraft(): Omit<InvoiceLineDraft, "key"> {
  return {
    productId: "",
    distributor: "",
    quantity: "",
    quantityUnit: "rouleaux",
    igolflexIncluded: false,
    igolflexQuantity: "",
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

function SelectedFilePreview({ file }: { file: File }) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file.type.startsWith("image/")) {
      setPreviewUrl(null);
      return;
    }

    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-white">
      {previewUrl ? (
        <img src={previewUrl} alt={file.name} className="h-full w-full object-cover" />
      ) : (
        <span className="text-xs font-bold uppercase text-[#6C1A1A]">PDF</span>
      )}
    </div>
  );
}

export function AddInvoicePage() {
  const { locale, messages } = useLanguage();
  const copy = messages.addInvoice;
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [turboBonusProduct, setTurboBonusProduct] = useState<PublicProduct | null>(null);
  const [lines, setLines] = useState<InvoiceLineDraft[]>([]);
  const [draft, setDraft] = useState(emptyLineDraft);
  const [wizardStep, setWizardStep] = useState<LineWizardStep>("product");
  const [igolflexChoice, setIgolflexChoice] = useState<IgolflexChoice>("ask");
  const [wizardOpen, setWizardOpen] = useState(true);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [pageStep, setPageStep] = useState<PageStep>(1);
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [lineToRemove, setLineToRemove] = useState<InvoiceLineDraft | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [pointEstimate, setPointEstimate] = useState<{
    rolls: number;
    bonus: number;
    total: number;
  } | null>(null);
  const [hasPendingRequests, setHasPendingRequests] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewRetry, setPreviewRetry] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    getProducts()
      .then((result) => {
        if (active) {
          setProducts(result.products);
          setTurboBonusProduct(result.turboBonusProduct);
        }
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

  useEffect(() => {
    if (pageStep !== 3 || lines.length === 0) {
      setPointEstimate(null);
      setHasPendingRequests(false);
      setPreviewError(null);
      return;
    }

    let active = true;
    setPointEstimate(null);
    setHasPendingRequests(false);
    setPreviewError(null);
    setPreviewLoading(true);
    previewInvoicePoints(
      lines.map(({
        productId,
        quantity,
        quantityUnit,
        igolflexIncluded,
        igolflexQuantity,
      }) => ({
        productId,
        quantity: Number(quantity),
        quantityUnit,
        ...(igolflexIncluded
          ? {
              igolflexQuantity: Number(igolflexQuantity),
            }
          : {}),
      })),
    )
      .then((result) => {
        if (!active) return;
        if (result.canEstimate) {
          setPointEstimate({
            rolls: result.estimatedRollPoints,
            bonus: result.estimatedBonusPoints,
            total: result.estimatedPoints,
          });
        } else {
          setHasPendingRequests(true);
        }
      })
      .catch((err) => {
        if (active) {
          setPreviewError(
            err instanceof ApiError
              ? translateError(err.code, err.message, messages)
              : copy.previewFailed,
          );
        }
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });

    return () => {
      active = false;
    };
  }, [copy.previewFailed, lines, messages, pageStep, previewRetry]);

  const draftProduct = products.find((product) => product.id === draft.productId);
  const wizardTitle =
    wizardStep === "product"
      ? copy.pickProduct
      : wizardStep === "distributor"
        ? copy.pickDistributor
        : wizardStep === "quantity"
          ? copy.pickQuantity
          : copy.igolflexTitle;
  const lineEntryOpen = wizardOpen || lines.length === 0;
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
    setIgolflexChoice("ask");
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
      igolflexIncluded: line.igolflexIncluded,
      igolflexQuantity: line.igolflexQuantity,
    });
    setIgolflexChoice("ask");
    setEditingKey(line.key);
    setWizardStep("product");
    setWizardOpen(true);
  }

  function cancelLine() {
    setDraft(emptyLineDraft());
    setWizardStep("product");
    setIgolflexChoice("ask");
    setEditingKey(null);
    setWizardOpen(false);
    setError(null);
  }

  function goBackInWizard() {
    setError(null);
    if (wizardStep === "turboBonus") {
      setWizardStep("quantity");
      setIgolflexChoice("ask");
    } else if (wizardStep === "quantity") {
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

  function continueFromQuantity() {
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
    if (!turboBonusProduct) {
      finalizeLine(false);
      return;
    }
    setIgolflexChoice("ask");
    setWizardStep("turboBonus");
    setError(null);
  }

  function chooseIgolflexYes() {
    setIgolflexChoice("yes");
    setDraft((current) => ({ ...current, igolflexIncluded: true }));
    setError(null);
  }

  function finalizeLine(igolflexIncluded: boolean) {
    const quantity = Number(draft.quantity);
    const igolflexQuantity = Number(draft.igolflexQuantity);
    if (
      !draft.productId ||
      !draft.distributor ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1
    ) {
      setError(copy.needProduct);
      return;
    }
    if (
      igolflexIncluded &&
      (!Number.isSafeInteger(igolflexQuantity) || igolflexQuantity < 1)
    ) {
      setError(copy.igolflexQuantityLabel);
      return;
    }
    const nextLine: InvoiceLineDraft = {
      ...draft,
      key: editingKey ?? crypto.randomUUID(),
      quantity: String(quantity),
      igolflexIncluded,
      igolflexQuantity: igolflexIncluded ? String(igolflexQuantity) : "",
    };
    setLines((current) =>
      editingKey
        ? current.map((line) => (line.key === editingKey ? nextLine : line))
        : [...current, nextLine],
    );
    setDraft(emptyLineDraft());
    setWizardStep("product");
    setIgolflexChoice("ask");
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

  function continueToRecap() {
    if (files.length === 0) {
      setError(copy.needFile);
      return;
    }
    setError(null);
    setPageStep(3);
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pageStep === 1 && lineEntryOpen && wizardStep === "quantity") {
      continueFromQuantity();
      return;
    }
    if (pageStep === 1 && lineEntryOpen && wizardStep === "turboBonus" && igolflexChoice === "yes") {
      finalizeLine(true);
      return;
    }
    if (pageStep === 3) {
      if (lines.length === 0 || files.length === 0) {
        setError(files.length === 0 ? copy.needFile : copy.needProduct);
        return;
      }
      setConfirmSubmitOpen(true);
    }
  }

  async function submitInvoiceAfterConfirmation() {
    clearNotice();
    if (lines.length === 0 || files.length === 0) {
      setError(files.length === 0 ? copy.needFile : copy.needProduct);
      return;
    }
    const body = new FormData();
    body.append(
      "lines",
      JSON.stringify(
        lines.map((line) => ({
          productId: line.productId,
          distributor: line.distributor,
          quantity: Number(line.quantity),
          quantityUnit: line.quantityUnit,
          ...(line.igolflexIncluded
            ? {
                igolflexQuantity: Number(line.igolflexQuantity),
              }
            : {}),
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
        <h1 className="text-2xl font-semibold tracking-tight text-[#6C1A1A] sm:text-3xl">{copy.catalogTitle}</h1>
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
        <div className="flex items-start gap-4 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-5 text-emerald-900 shadow-sm sm:px-6">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="m5 12 4 4L19 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <p className="pt-1 text-base font-semibold leading-6 sm:text-lg">
            {copy.submitSuccess}{" "}
            <Link to="/historique" className="font-bold underline underline-offset-2">
              {copy.trackRequest}
            </Link>
            .
          </p>
        </div>
      ) : null}

      <form onSubmit={handleFormSubmit} className="space-y-5">
        {pageStep === 1 ? (
          <section className="overflow-hidden rounded-xl border-2 border-[#6C1A1A]/50 bg-white shadow-sm">
            <div className="border-b border-[#6C1A1A]/20 bg-gradient-to-r from-[#6C1A1A]/15 via-orange-50 to-[#D97706]/15 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#6C1A1A] text-sm font-bold text-white">
                  1
                </span>
                <div>
                  <h2 className="text-base font-semibold text-ink sm:text-lg">{copy.productsTitle}</h2>
                  <p className="text-xs text-muted sm:text-sm">{copy.catalogHint}</p>
                </div>
              </div>
              {lineEntryOpen ? (
                <p className="mt-4 text-sm font-semibold text-sika-red">{wizardTitle}</p>
              ) : null}
            </div>

            <div className="space-y-5 p-4 sm:p-5">
              {loading ? <p className="text-sm text-muted">{messages.nav.loading}</p> : null}
              {!loading && products.length === 0 ? <Alert>{copy.loadFailed}</Alert> : null}
              {lineEntryOpen && wizardStep === "product" ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {products.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => selectProduct(product.id)}
                      className={`overflow-hidden rounded-xl border-2 bg-white text-left transition-all hover:border-[#6C1A1A] hover:shadow-md ${
                        draft.productId === product.id ? "border-[#6C1A1A] shadow-md ring-2 ring-[#6C1A1A]/20" : "border-ink/20"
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

              {lineEntryOpen && wizardStep === "distributor" ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {DISTRIBUTORS.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => selectDistributor(item.name)}
                      className={`flex flex-col items-center gap-2 rounded-xl border-2 bg-white p-3 text-center transition-all hover:border-[#6C1A1A] hover:shadow-md ${
                        draft.distributor === item.name ? "border-[#6C1A1A] shadow-md ring-2 ring-[#6C1A1A]/20" : "border-ink/20"
                      }`}
                    >
                      <DistributorLogo name={item.name} logoUrl={item.logoUrl} />
                      <span className="text-xs font-semibold leading-snug text-ink">{item.name}</span>
                    </button>
                  ))}
                </div>
              ) : null}

              {lineEntryOpen && wizardStep === "quantity" ? (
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
                    <span className="font-medium text-[#6C1A1A]">{copy.unitLabel}</span>
                    <select
                      value={draft.quantityUnit}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          quantityUnit: event.target.value as InvoiceLineDraft["quantityUnit"],
                        }))
                      }
                      className={`${inputClass} font-normal text-ink`}
                    >
                      <option value="rouleaux">{copy.quantityRolls}</option>
                      <option value="palettes">
                        {copy.quantityPalettes}
                        {draftProduct ? ` (${draftProduct.rollsPerPalette} ${copy.quantityRolls.toLowerCase()})` : ""}
                      </option>
                    </select>
                  </label>
                  <label className="block text-sm font-medium text-ink">
                    <span className="font-medium text-[#6C1A1A]">{copy.quantity}</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      inputMode="numeric"
                      value={draft.quantity}
                      placeholder={copy.quantityPlaceholder}
                      onChange={(event) => setDraft((current) => ({ ...current, quantity: event.target.value }))}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          continueFromQuantity();
                        }
                      }}
                      className={`${inputClass} font-normal text-ink`}
                      autoFocus
                      required
                    />
                  </label>
                  <button
                    type="button"
                    onClick={continueFromQuantity}
                    className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#6C1A1A] px-4 text-sm font-semibold text-white hover:bg-[#541515]"
                  >
                    {copy.continueWizard}
                  </button>
                </div>
              ) : null}

              {lineEntryOpen && wizardStep === "turboBonus" ? (
                <div className="mx-auto max-w-2xl space-y-4">
                  {igolflexChoice === "ask" ? (
                    <div className="flex flex-col gap-4 rounded-xl border border-line bg-canvas/40 p-4 sm:flex-row sm:items-center sm:gap-5">
                      <div className="min-w-0 flex-1 space-y-3">
                        <p className="text-sm leading-6 text-ink">
                          {copy.igolflexQuestionLead.split("{product}")[0]}
                          <strong className="font-bold text-ink">{copy.igolflexProductName}</strong>
                          {copy.igolflexQuestionLead.split("{product}")[1] ?? ""}
                        </p>
                        <p className="text-sm leading-6 text-muted">{copy.igolflexPromptDescription}</p>
                        <div className="flex flex-wrap gap-3 pt-1">
                          <button
                            type="button"
                            onClick={chooseIgolflexYes}
                            className="inline-flex h-11 flex-1 items-center justify-center rounded-lg bg-[#6C1A1A] px-4 text-sm font-semibold text-white hover:bg-[#541515] sm:flex-none sm:min-w-[7rem]"
                          >
                            {copy.igolflexYes}
                          </button>
                          <button
                            type="button"
                            onClick={() => finalizeLine(false)}
                            className="inline-flex h-11 flex-1 items-center justify-center rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-canvas sm:flex-none sm:min-w-[7rem]"
                          >
                            {copy.igolflexNo}
                          </button>
                        </div>
                      </div>
                      <div className="mx-auto h-28 w-28 shrink-0 overflow-hidden rounded-lg border border-line bg-white p-2 sm:mx-0 sm:h-32 sm:w-32">
                        <img
                          src="/images/igolflex.png"
                          alt={copy.igolflexProductName}
                          className="h-full w-full object-contain"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="mx-auto max-w-md space-y-4">
                      <div className="flex items-center gap-3 rounded-lg border border-line bg-canvas/40 p-3">
                        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-line bg-white p-1">
                          <img
                            src="/images/igolflex.png"
                            alt={copy.igolflexProductName}
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <p className="text-sm font-semibold text-ink">{copy.igolflexProductName}</p>
                      </div>
                      <label className="block text-sm font-medium text-ink">
                        <span className="font-medium text-[#6C1A1A]">{copy.igolflexQuantityLabel}</span>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          inputMode="numeric"
                          value={draft.igolflexQuantity}
                          placeholder={copy.igolflexQuantityPlaceholder}
                          onChange={(event) =>
                            setDraft((current) => ({ ...current, igolflexQuantity: event.target.value }))
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              finalizeLine(true);
                            }
                          }}
                          className={`${inputClass} font-normal text-ink`}
                          autoFocus
                          required
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => finalizeLine(true)}
                        className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#6C1A1A] px-4 text-sm font-semibold text-white hover:bg-[#541515]"
                      >
                        {copy.igolflexConfirm}
                      </button>
                    </div>
                  )}
                </div>
              ) : null}

              {lineEntryOpen ? (
                <div className="flex flex-wrap justify-between gap-2">
                  {wizardStep !== "product" ? (
                    <button
                      type="button"
                      onClick={goBackInWizard}
                      className="inline-flex h-10 items-center justify-center rounded-lg bg-[#F1E2D1] px-4 text-sm font-semibold text-[#4D2A00] hover:brightness-95"
                    >
                      {copy.back}
                    </button>
                  ) : lines.length > 0 || editingKey ? (
                    <button
                      type="button"
                      onClick={cancelLine}
                      className="inline-flex h-10 items-center justify-center rounded-lg bg-[#F1E2D1] px-4 text-sm font-semibold text-[#4D2A00] hover:brightness-95"
                    >
                      {copy.cancel}
                    </button>
                  ) : null}
                </div>
              ) : null}

              {!lineEntryOpen ? (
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
                            {line.igolflexIncluded ? (
                              <p className="mt-1 text-xs font-medium text-[#6C1A1A]">
                                {copy.igolflexBonus}: {line.igolflexQuantity} {copy.igolflexBuckets}
                              </p>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 items-start gap-1">
                            <button
                              type="button"
                              title={copy.editLine}
                              aria-label={copy.editLine}
                              onClick={() => editLine(line)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line bg-white text-ink hover:border-[#6C1A1A] hover:text-[#6C1A1A]"
                            >
                              <span aria-hidden="true">✎</span>
                            </button>
                            <button
                              type="button"
                              title={copy.removeLine}
                              aria-label={copy.removeLine}
                              onClick={() => setLineToRemove(line)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line bg-white text-sika-red hover:border-sika-red/30 hover:bg-red-50"
                            >
                              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                                <path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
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
                      className="inline-flex h-11 items-center justify-center rounded-lg bg-[#F1E2D1] px-4 text-sm font-semibold text-[#4D2A00] hover:brightness-95"
                    >
                      {copy.addAnother}
                    </button>
                    <button
                      type="button"
                      onClick={continueToUpload}
                      disabled={lines.length === 0}
                      className="inline-flex h-11 items-center justify-center rounded-lg bg-[#6C1A1A] px-5 text-sm font-semibold text-white hover:bg-[#541515] disabled:cursor-not-allowed disabled:opacity-50"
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
          <section className="overflow-hidden rounded-xl border-2 border-[#6C1A1A]/50 bg-white shadow-sm">
            <div className="border-b border-[#6C1A1A]/20 bg-gradient-to-r from-[#6C1A1A]/15 via-orange-50 to-[#D97706]/15 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#6C1A1A] text-sm font-bold text-white">2</span>
                <div>
                  <h2 className="text-base font-semibold text-ink sm:text-lg">{copy.step2}</h2>
                  <p className="text-xs text-muted sm:text-sm">{copy.uploadHint}</p>
                </div>
              </div>
            </div>
            <div className="space-y-5 p-5">
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-semibold text-sika-red">{copy.attachmentsPrompt}</p>
                  <p className="mt-1 text-xs text-muted">{copy.uploadHint}</p>
                </div>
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
                  className="inline-flex h-11 items-center justify-center rounded-lg bg-[#6C1A1A] px-4 text-sm font-semibold text-white hover:bg-[#541515] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {files.length ? copy.addMoreFiles : copy.chooseFile}
                </button>
                {files.length ? (
                  <ul className="space-y-2">
                    {files.map((file, index) => (
                      <li
                        key={`${file.name}-${file.lastModified}-${index}`}
                        className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <SelectedFilePreview file={file} />
                          <span className="min-w-0 break-all text-sm text-ink">{file.name}</span>
                        </div>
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
                ) : (
                  <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
                    {copy.needFile}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPageStep(1);
                    setError(null);
                  }}
                  className="inline-flex h-11 items-center justify-center rounded-lg bg-[#F1E2D1] px-4 text-sm font-semibold text-[#4D2A00] hover:brightness-95"
                >
                  {copy.backToProducts}
                </button>
                <button
                  type="button"
                  onClick={continueToRecap}
                  className="inline-flex h-11 items-center justify-center rounded-lg bg-[#6C1A1A] px-6 text-sm font-semibold text-white hover:bg-[#541515]"
                >
                  {copy.continueToUpload}
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {pageStep === 3 ? (
          <section className="overflow-hidden rounded-xl border-2 border-[#6C1A1A]/50 bg-white shadow-sm">
            <div className="border-b border-[#6C1A1A]/20 bg-gradient-to-r from-[#6C1A1A]/15 via-orange-50 to-[#D97706]/15 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#6C1A1A] text-sm font-bold text-white">3</span>
                <div>
                  <h2 className="text-base font-semibold text-ink sm:text-lg">{copy.step3}</h2>
                  <p className="text-xs text-muted sm:text-sm">{copy.recapTable}</p>
                </div>
              </div>
            </div>
            <div className="space-y-5 p-5">
              <section className="space-y-3">
                <h3 className="text-sm font-bold text-[#6C1A1A]">{copy.purchasesRegistered}</h3>
                {lines.map((line) => {
                  const product = products.find((item) => item.id === line.productId);
                  const rolls = Number(line.quantity) *
                    (line.quantityUnit === "palettes" ? product?.rollsPerPalette ?? 0 : 1);
                  return (
                    <div key={line.key} className="flex items-start gap-3 rounded-lg border border-line bg-canvas/40 px-3 py-3">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md border border-line bg-white">
                        {product ? <ProductThumbnail product={product} /> : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold leading-5 text-ink">{product?.name}</p>
                        <p className="mt-0.5 text-xs text-muted">{copy.distributor}: {line.distributor}</p>
                        <p className="mt-1 text-xs text-ink">
                          {line.quantity} {line.quantityUnit === "palettes" ? copy.quantityPalettes : copy.quantityRolls}
                          {line.quantityUnit === "palettes" && product
                            ? ` (${rolls} ${copy.quantityRolls.toLowerCase()})`
                            : ""}
                        </p>
                        {line.igolflexIncluded ? (
                          <p className="mt-1 text-xs font-medium text-[#6C1A1A]">
                            {copy.igolflexBonus}: {line.igolflexQuantity} {copy.igolflexBuckets}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </section>

              <section className="space-y-2 border-t border-line pt-4">
                <h3 className="text-sm font-bold text-[#6C1A1A]">
                  {copy.attachmentsLabel} ({files.length})
                </h3>
                <ul className="space-y-1">
                  {files.map((file, index) => (
                    <li key={`${file.name}-${file.lastModified}-${index}`} className="text-sm text-ink">
                      {index + 1}. {file.name}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setPageStep(2)}
                  className="text-sm font-semibold text-[#6C1A1A] underline underline-offset-2"
                >
                  {copy.changeFile}
                </button>
              </section>

              <div className="rounded-lg border border-[#6C1A1A]/20 bg-[#F1E2D1]/40 px-4 py-3">
                {previewLoading ? (
                  <p className="text-sm text-muted">{messages.nav.loading}</p>
                ) : hasPendingRequests ? (
                  <p className="text-sm leading-5 text-muted">{copy.pendingRequestsEstimate}</p>
                ) : pointEstimate ? (
                  <>
                    <h3 className="text-sm font-semibold text-[#6C1A1A]">{copy.estimatedPoints}</h3>
                    <dl className="mt-2 space-y-1 text-sm">
                      <div className="flex justify-between gap-3">
                        <dt>{copy.rollPointsEstimate}</dt>
                        <dd className="font-semibold tabular-nums">{formatPoints(pointEstimate.rolls, locale)}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt>{copy.bonusPointsEstimate}</dt>
                        <dd className="font-semibold tabular-nums">{formatPoints(pointEstimate.bonus, locale)}</dd>
                      </div>
                      <div className="flex justify-between gap-3 border-t border-[#6C1A1A]/20 pt-2 text-base font-bold">
                        <dt>{copy.totalPointsEstimate}</dt>
                        <dd className="tabular-nums">{formatPoints(pointEstimate.total, locale)} {messages.points.eyebrow.toLowerCase()}</dd>
                      </div>
                    </dl>
                    <p className="mt-2 text-xs leading-5 text-muted">{copy.estimatedHint}</p>
                  </>
                ) : null}
                {previewError ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <p className="text-sm text-red-700">{previewError}</p>
                    <button
                      type="button"
                      onClick={() => setPreviewRetry((current) => current + 1)}
                      className="text-sm font-semibold text-[#6C1A1A] underline"
                    >
                      {copy.retryEstimate}
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPageStep(2);
                    setError(null);
                  }}
                  className="inline-flex h-11 items-center justify-center rounded-lg bg-[#F1E2D1] px-4 text-sm font-semibold text-[#4D2A00] hover:brightness-95"
                >
                  {copy.back}
                </button>
                <button
                  type="submit"
                  disabled={submitting || loading || previewLoading}
                  className="inline-flex h-11 items-center justify-center rounded-lg bg-[#6C1A1A] px-6 text-sm font-semibold text-white hover:bg-[#541515] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? copy.submitting : copy.submit}
                </button>
              </div>
            </div>
          </section>
        ) : null}
      </form>
      <ConfirmDialog
        open={lineToRemove !== null}
        title={copy.removeLine}
        message={copy.removeLineConfirm}
        confirmLabel={copy.removeLineConfirmYes}
        cancelLabel={copy.removeLineConfirmNo}
        tone="danger"
        onCancel={() => setLineToRemove(null)}
        onConfirm={() => {
          if (lineToRemove) removeLine(lineToRemove.key);
          setLineToRemove(null);
        }}
      />
      <ConfirmDialog
        open={confirmSubmitOpen}
        title={copy.confirmSubmitTitle}
        message={copy.confirmSubmitMessage}
        confirmLabel={copy.confirmSubmitLabel}
        cancelLabel={copy.removeLineConfirmNo}
        busy={submitting}
        onCancel={() => setConfirmSubmitOpen(false)}
        onConfirm={() => {
          setConfirmSubmitOpen(false);
          void submitInvoiceAfterConfirmation();
        }}
      />
    </div>
  );
}
