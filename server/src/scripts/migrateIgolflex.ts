import mongoose from "mongoose";
import { connectDb } from "../config/db";
import { ProductModel } from "../models/Product";

async function migrateIgolflexProduct() {
  await connectDb();
  try {
    const product = await ProductModel.findOneAndUpdate(
      { reference: "SIKA-IGOLFLEX-115-EG" },
      {
        $set: {
          reference: "SIKA-IGOLFLEX-115-EG",
          name: "Sika Igolflex-115 EG",
          imageUrl: "/images/igolflex.png",
          unit: "rouleaux",
          rollsPerPalette: 20,
          jetonsPerRollTenths: 50,
          isTurboBonus: true,
          active: true,
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
    if (!product) throw new Error("Igolflex product upsert returned no product.");
    console.info(`Turbo Bonus product ready: ${product.reference}.`);
  } finally {
    await mongoose.disconnect();
  }
}

migrateIgolflexProduct().catch(async (error) => {
  console.error("Igolflex product migration failed:", error);
  await mongoose.disconnect().catch(() => undefined);
  process.exitCode = 1;
});
