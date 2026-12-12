import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";
import { INVOICE_STATUSES } from "./Invoice";

export const AVOIR_STATUSES = INVOICE_STATUSES;

const avoirLineSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    productName: { type: String, required: true },
    productReference: { type: String, required: true },
    quantityRolls: { type: Number, required: true, min: 1, validate: Number.isInteger },
  },
  { _id: false },
);

const avoirSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    originalInvoice: { type: Schema.Types.ObjectId, ref: "Invoice", required: true, index: true },
    reference: { type: String, required: true, trim: true, index: true },
    fileUrls: { type: [String], required: true, default: [] },
    status: { type: String, enum: AVOIR_STATUSES, default: "pending", required: true },
    lines: { type: [avoirLineSchema], required: true, default: [] },
    creditedAmountCents: { type: Number, min: 1 },
    pointsAdjustmentCents: { type: Number, default: 0 },
    weightedRevenueNumerator: { type: String },
    weightedRevenueDenominator: { type: String },
    adminNote: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

avoirSchema.index({ status: 1, createdAt: 1 });
avoirSchema.index({ user: 1, createdAt: -1 });

export type AvoirStatus = (typeof AVOIR_STATUSES)[number];
export type Avoir = InferSchemaType<typeof avoirSchema>;
export type AvoirDocument = HydratedDocument<Avoir>;

export type PublicAvoir = {
  id: string;
  originalInvoiceId: string;
  originalInvoiceReference: string;
  reference: string;
  fileUrls: string[];
  status: AvoirStatus;
  products: Array<{ productName: string; quantityRolls: number }>;
  pointsAdjustment: number;
  adminNote: string;
  createdAt: Date;
  updatedAt: Date;
};

export type AdminAvoir = PublicAvoir & {
  userId: string;
  userName?: string;
  companyName?: string;
  creditedAmountCents?: number;
  originalBilledAmountCents?: number;
  originalProducts: Array<{
    productId: string;
    productName: string;
    productReference: string;
    quantityRolls: number;
  }>;
};

export function toPublicAvoir(
  avoir: AvoirDocument,
  originalInvoice: { _id: { toString(): string }; reference: string },
): PublicAvoir {
  return {
    id: avoir._id.toString(),
    originalInvoiceId: originalInvoice._id.toString(),
    originalInvoiceReference: originalInvoice.reference,
    reference: avoir.reference,
    fileUrls: avoir.fileUrls,
    status: avoir.status,
    products: avoir.lines.map((line) => ({
      productName: line.productName,
      quantityRolls: line.quantityRolls,
    })),
    pointsAdjustment: avoir.pointsAdjustmentCents / 100,
    adminNote: avoir.adminNote,
    createdAt: avoir.createdAt,
    updatedAt: avoir.updatedAt,
  };
}

export function toAdminAvoir(
  avoir: AvoirDocument,
  originalInvoice: {
    _id: { toString(): string };
    reference: string;
    billedAmountCents?: number | null;
    products?: Array<{
      product: { toString(): string };
      productName: string;
      productReference: string;
      quantity: number;
    }>;
  },
  user?: { _id: { toString(): string }; firstName: string; surname: string; companyName: string } | null,
): AdminAvoir {
  return {
    ...toPublicAvoir(avoir, originalInvoice),
    userId: avoir.user.toString(),
    userName: user ? `${user.firstName} ${user.surname}` : undefined,
    companyName: user?.companyName,
    creditedAmountCents: avoir.creditedAmountCents ?? undefined,
    originalBilledAmountCents: originalInvoice.billedAmountCents ?? undefined,
    originalProducts: (originalInvoice.products ?? []).map((line) => ({
      productId: line.product.toString(),
      productName: line.productName,
      productReference: line.productReference,
      quantityRolls: line.quantity,
    })),
  };
}

export const AvoirModel = model("Avoir", avoirSchema);
