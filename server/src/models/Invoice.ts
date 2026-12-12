import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";
import type { Rational } from "../lib/points";

export const INVOICE_STATUSES = ["pending", "approved", "rejected"] as const;

const invoiceLineSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    productName: { type: String, required: true, trim: true },
    productReference: { type: String, required: true, trim: true },
    distributor: { type: String, required: true, trim: true, maxlength: 120 },
    quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
  },
  { _id: false },
);

const calculationProductSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    productName: { type: String, required: true },
    productReference: { type: String, required: true },
    rolls: { type: Number, required: true, min: 1 },
    indicativePriceCents: { type: Number, required: true, min: 1 },
    coefficientBps: { type: Number, required: true, min: 0, max: 12_000 },
  },
  { _id: false },
);

const calculationSnapshotSchema = new Schema(
  {
    products: { type: [calculationProductSchema], required: true },
    kNumerator: { type: String, required: true },
    kDenominator: { type: String, required: true },
    weightedRevenueNumerator: { type: String, required: true },
    weightedRevenueDenominator: { type: String, required: true },
    k: { type: Number, required: true },
    weightedRevenueTnd: { type: Number, required: true },
  },
  { _id: false },
);

const invoiceSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    distributor: { type: String, required: true, trim: true, maxlength: 120 },
    invoiceDate: {
      type: String,
      default: "",
      validate: (value: string) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value),
    },
    products: { type: [invoiceLineSchema], required: true, default: [] },
    fileUrl: { type: String, required: true, trim: true },
    fileUrls: { type: [String], required: true, default: [] },
    status: { type: String, enum: INVOICE_STATUSES, default: "pending", required: true },
    billedAmountCents: { type: Number, min: 0 },
    pointsAwarded: { type: Number, default: 0, min: 0, required: true },
    calculationSnapshot: { type: calculationSnapshotSchema },
    reference: { type: String, trim: true, default: "", index: true },
    adminNote: { type: String, trim: true, default: "" },
    clientProblemReport: { type: String, trim: true, default: "", maxlength: 1000 },
  },
  { timestamps: true },
);

invoiceSchema.index({ user: 1, invoiceDate: -1 });
invoiceSchema.index({ status: 1, createdAt: -1 });

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export type Invoice = InferSchemaType<typeof invoiceSchema>;
export type InvoiceDocument = HydratedDocument<Invoice>;

export type InvoiceCalculationSnapshot = {
  products: Array<{
    product: unknown;
    productName: string;
    productReference: string;
    rolls: number;
    indicativePriceCents: number;
    coefficientBps: number;
  }>;
  kNumerator: string;
  kDenominator: string;
  weightedRevenueNumerator: string;
  weightedRevenueDenominator: string;
  k: number;
  weightedRevenueTnd: number;
};

export type PublicInvoice = {
  id: string;
  userId: string;
  userName?: string;
  companyName?: string;
  distributor: string;
  invoiceDate: string;
  products: Array<{
    productId: string;
    productName: string;
    productReference: string;
    distributor: string;
    quantity: number;
  }>;
  fileUrl: string;
  fileUrls: string[];
  status: InvoiceStatus;
  pointsAwarded: number;
  reference: string;
  adminNote: string;
  clientProblemReport: string;
  createdAt: Date;
  updatedAt: Date;
};

export type AdminInvoice = PublicInvoice & {
  billedAmountCents?: number;
  calculationSnapshot?: InvoiceCalculationSnapshot;
};

export function toPublicInvoice(
  invoice: InvoiceDocument,
  user?: { firstName: string; surname: string; companyName: string } | null,
): PublicInvoice {
  const fileUrls =
    Array.isArray(invoice.fileUrls) && invoice.fileUrls.length > 0
      ? invoice.fileUrls
      : invoice.fileUrl
        ? [invoice.fileUrl]
        : [];

  return {
    id: invoice._id.toString(),
    userId: invoice.user.toString(),
    userName: user ? `${user.firstName} ${user.surname}` : undefined,
    companyName: user?.companyName,
    distributor: invoice.distributor,
    invoiceDate: invoice.invoiceDate ?? "",
    products: invoice.products.map((line) => ({
      productId: line.product.toString(),
      productName: line.productName,
      productReference: line.productReference,
      distributor: line.distributor || invoice.distributor,
      quantity: line.quantity,
    })),
    fileUrl: fileUrls[0] ?? invoice.fileUrl,
    fileUrls,
    status: invoice.status,
    pointsAwarded: invoice.pointsAwarded,
    reference:
      invoice.reference ||
      `FAC-LEGACY-${invoice._id.toString().slice(-6).toUpperCase()}`,
    adminNote: invoice.adminNote ?? "",
    clientProblemReport: invoice.clientProblemReport ?? "",
    createdAt: invoice.createdAt,
    updatedAt: invoice.updatedAt,
  };
}

export function toAdminInvoice(
  invoice: InvoiceDocument,
  user?: { firstName: string; surname: string; companyName: string } | null,
): AdminInvoice {
  return {
    ...toPublicInvoice(invoice, user),
    billedAmountCents: invoice.billedAmountCents ?? undefined,
    calculationSnapshot: invoice.calculationSnapshot as InvoiceCalculationSnapshot | undefined,
  };
}

export function snapshotRational(numerator: string, denominator: string): Rational {
  return { numerator: BigInt(numerator), denominator: BigInt(denominator) };
}

export const InvoiceModel = model("Invoice", invoiceSchema);
