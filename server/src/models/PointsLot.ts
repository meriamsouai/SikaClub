import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

const pointsLotSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    invoice: { type: Schema.Types.ObjectId, ref: "Invoice", required: true, unique: true },
    year: { type: Number, required: true, index: true },
    earnedPointsCents: { type: Number, required: true, min: 0 },
    remainingPointsCents: { type: Number, required: true, min: 0 },
    clawedBackPointsCents: { type: Number, required: true, min: 0, default: 0 },
    expiresOn: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  },
  { timestamps: true },
);

pointsLotSchema.index({ user: 1, year: 1, expiresOn: 1 });

export type PointsLot = InferSchemaType<typeof pointsLotSchema>;
export type PointsLotDocument = HydratedDocument<PointsLot>;
export const PointsLotModel = model("PointsLot", pointsLotSchema);
