import mongoose from "mongoose";
import { connectDb } from "../config/db";
import { GiftRedemptionModel } from "../models/GiftRedemption";
import { InvoiceModel } from "../models/Invoice";
import { PointEntryModel } from "../models/PointEntry";
import { PointsLotModel } from "../models/PointsLot";
import { UserModel } from "../models/User";

async function resetLegacyLoyalty() {
  if (process.env.RESET_LEGACY_LOYALTY !== "true") {
    throw new Error("Set RESET_LEGACY_LOYALTY=true to confirm the one-time loyalty history cleanup.");
  }
  await connectDb();

  const db = mongoose.connection.db;
  if (!db) throw new Error("MongoDB connection is unavailable.");
  const [lots, avoirs, followUpCases] = await Promise.all([
    PointsLotModel.countDocuments(),
    db.collection("avoirs").countDocuments(),
    db.collection("pointfollowupcases").countDocuments(),
  ]);
  if (lots + avoirs + followUpCases > 0) {
    throw new Error("New loyalty data already exists; refusing to run the legacy cleanup.");
  }

  const [invoices, pointEntries, redemptions, users] = await Promise.all([
    InvoiceModel.deleteMany({}),
    PointEntryModel.deleteMany({}),
    GiftRedemptionModel.deleteMany({}),
    UserModel.updateMany({ role: "client" }, { $set: { totalPoints: 0 } }),
  ]);
  console.log(
    `Legacy loyalty history cleared: ${invoices.deletedCount} invoices, ${pointEntries.deletedCount} point entries, ${redemptions.deletedCount} redemptions; ${users.modifiedCount} partner balances set to zero.`,
  );
}

resetLegacyLoyalty()
  .catch((error) => {
    console.error("Legacy loyalty cleanup failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
