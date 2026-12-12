import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

export const POINT_FOLLOW_UP_STATUSES = ["open", "resolved"] as const;
export const POINT_FOLLOW_UP_METHODS = ["pending", "deduct", "outside", "waived"] as const;

const pointFollowUpCaseSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    avoir: { type: Schema.Types.ObjectId, ref: "Avoir", required: true, unique: true },
    originalInvoice: { type: Schema.Types.ObjectId, ref: "Invoice", required: true },
    affectedRedemptions: { type: [{ type: Schema.Types.ObjectId, ref: "GiftRedemption" }], default: [] },
    initialShortfallPointsCents: { type: Number, required: true, min: 1 },
    remainingPointsCents: { type: Number, required: true, min: 0 },
    status: { type: String, enum: POINT_FOLLOW_UP_STATUSES, required: true, default: "open", index: true },
    resolutionMethod: { type: String, enum: POINT_FOLLOW_UP_METHODS, required: true, default: "pending" },
    resolutionReason: { type: String, trim: true, default: "" },
    resolvedAt: { type: Date },
  },
  { timestamps: true },
);

pointFollowUpCaseSchema.index({ user: 1, status: 1, createdAt: 1 });

export type PointFollowUpCase = InferSchemaType<typeof pointFollowUpCaseSchema>;
export type PointFollowUpCaseDocument = HydratedDocument<PointFollowUpCase>;
export const PointFollowUpCaseModel = model("PointFollowUpCase", pointFollowUpCaseSchema);
