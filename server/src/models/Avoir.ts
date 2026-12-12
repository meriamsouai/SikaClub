import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

export const AVOIR_STATUSES = ["pending", "approved", "rejected"] as const;

const avoirProductSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    productName: { type: String, required: true, trim: true },
    productReference: { type: String, required: true, trim: true },
    rolls: { type: Number, required: true, min: 1, validate: Number.isInteger },
    quantityUnit: { type: String, enum: ["rouleaux", "seaux"], default: "rouleaux", required: true },
    jetonsPerRollTenths: { type: Number, min: 1, validate: Number.isInteger },
    pointsPerUnitCents: { type: Number, min: 1, validate: Number.isInteger },
  },
  { _id: false },
);

const avoirSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    originalInvoice: { type: Schema.Types.ObjectId, ref: "Invoice", required: true, index: true },
    reference: { type: String, required: true, unique: true, trim: true },
    products: { type: [avoirProductSchema], required: true },
    fileUrls: { type: [String], required: true, default: [] },
    status: { type: String, enum: AVOIR_STATUSES, required: true, default: "pending" },
    pointsDeductedCents: { type: Number, required: true, min: 0, default: 0 },
    adminNote: { type: String, trim: true, default: "" },
    pointFollowUpCase: { type: Schema.Types.ObjectId, ref: "PointFollowUpCase" },
  },
  { timestamps: true },
);

avoirSchema.index({ status:  1, createdAt: 1 });
avoirSchema.index({ originalInvoice: 1, status: 1 });

export type AvoirStatus = (typeof AVOIR_STATUSES)[number];
export type Avoir = InferSchemaType<typeof avoirSchema>;
export type AvoirDocument = HydratedDocument<Avoir>;

export type PublicAvoir = {
  id: string;
  userId: string;
  userName?: string;
  companyName?: string;
  originalInvoiceId: string;
  originalInvoiceReference?: string;
  reference: string;
  products: Array<{
    productId: string;
    productName: string;
    productReference: string;
    quantity: number;
    quantityUnit: "rouleaux" | "seaux";
  }>;
  fileUrls: string[];
  status: AvoirStatus;
  pointsDeducted: number;
  adminNote: string;
  createdAt: Date;
  updatedAt: Date;
};

export function toPublicAvoir(
  avoir: AvoirDocument,
  user?: { firstName: string; surname: string; companyName: string } | null,
  originalInvoice?: { reference: string } | null,
): PublicAvoir {
  return {
    id: avoir._id.toString(),
    userId: avoir.user.toString(),
    userName: user ? `${user.firstName} ${user.surname}` : undefined,
    companyName: user?.companyName,
    originalInvoiceId: avoir.originalInvoice.toString(),
    originalInvoiceReference: originalInvoice?.reference,
    reference: avoir.reference,
    products: avoir.products.map((line) => ({
      productId: line.product.toString(),
      productName: line.productName,
      productReference: line.productReference,
      quantity: line.rolls,
      quantityUnit: line.quantityUnit,
    })),
    fileUrls: avoir.fileUrls,
    status: avoir.status,
    pointsDeducted: avoir.pointsDeductedCents / 100,
    adminNote: avoir.adminNote,
    createdAt: avoir.createdAt,
    updatedAt: avoir.updatedAt,
  };
}

export const AvoirModel = model("Avoir", avoirSchema);
