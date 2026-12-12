import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

export const FOLLOW_UP_CASE_STATUSES = ["open", "resolved"] as const;
export const FOLLOW_UP_RESOLUTIONS = ["deduct", "recovered", "waived"] as const;

const pointFollowUpCaseSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    avoir: { type: Schema.Types.ObjectId, ref: "Avoir", required: true, unique: true },
    originalInvoice: { type: Schema.Types.ObjectId, ref: "Invoice", required: true },
    redemptions: [{ type: Schema.Types.ObjectId, ref: "GiftRedemption" }],
    missingPointsCents: { type: Number, required: true, min: 1 },
    status: { type: String, enum: FOLLOW_UP_CASE_STATUSES, default: "open", required: true },
    resolution: { type: String, enum: FOLLOW_UP_RESOLUTIONS },
    deductionRemainingCents: { type: Number, default: 0, min: 0 },
    resolvedBy: { type: Schema.Types.ObjectId, ref: "User" },
    resolvedAt: { type: Date },
    resolutionNote: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

pointFollowUpCaseSchema.index({ status: 1, createdAt: -1 });
pointFollowUpCaseSchema.index({ user: 1, status: 1 });

export type PointFollowUpCase = InferSchemaType<typeof pointFollowUpCaseSchema>;
export type PointFollowUpCaseDocument = HydratedDocument<PointFollowUpCase>;

export type PublicPointFollowUpCase = {
  id: string;
  partnerName: string;
  companyName: string;
  avoirId: string;
  avoirReference: string;
  originalInvoiceId: string;
  originalInvoiceReference: string;
  redemptions: Array<{ id: string; reference: string; giftName: string }>;
  missingPoints: number;
  status: (typeof FOLLOW_UP_CASE_STATUSES)[number];
  createdAt: Date;
};

export type AdminPointFollowUpCase = PublicPointFollowUpCase & {
  email: string;
};

export const PointFollowUpCaseModel = model("PointFollowUpCase", pointFollowUpCaseSchema);
