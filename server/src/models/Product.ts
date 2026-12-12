import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

const productSchema = new Schema(
  {
    reference: { type: String, required: true, unique: true, trim: true, maxlength: 64 },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    imageUrl: { type: String, trim: true, default: "" },
    unit: { type: String, required: true, trim: true, maxlength: 32, default: "rouleaux" },
    indicativePriceCents: { type: Number, min: 1 },
    coefficientBps: { type: Number, min: 0, max: 12_000 },
    rollsPerPalette: { type: Number, min: 1, validate: Number.isInteger },
    jetonsPerRollTenths: { type: Number, min: 1, validate: Number.isInteger },
    pointsPerUnitCents: { type: Number, min: 1, validate: Number.isInteger },
    isTurboBonus: { type: Boolean, default: false, required: true },
    active: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

export type Product = InferSchemaType<typeof productSchema>;
export type ProductDocument = HydratedDocument<Product>;

export type PublicProduct = {
  id: string;
  reference: string;
  name: string;
  imageUrl: string;
  unit: string;
  rollsPerPalette?: number;
};

export type AdminProduct = PublicProduct & {
  jetonsPerRollTenths?: number;
  pointsPerUnitCents?: number;
  isTurboBonus: boolean;
  active: boolean;
};

function publicProductFields(product: ProductDocument): PublicProduct {
  return {
    id: product._id.toString(),
    reference: product.reference,
    name: product.name,
    imageUrl: product.imageUrl ?? "",
    unit: product.unit,
    rollsPerPalette: product.rollsPerPalette ?? undefined,
  };
}

export function toPublicProduct(product: ProductDocument): PublicProduct {
  return publicProductFields(product);
}

export function toAdminProduct(product: ProductDocument): AdminProduct {
  return {
    ...publicProductFields(product),
    jetonsPerRollTenths: product.jetonsPerRollTenths ?? undefined,
    pointsPerUnitCents: product.pointsPerUnitCents ?? undefined,
    isTurboBonus: product.isTurboBonus,
    active: product.active,
  };
}

export const ProductModel = model("Product", productSchema);
