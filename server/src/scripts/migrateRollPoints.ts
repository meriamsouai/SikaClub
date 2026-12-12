import mongoose from "mongoose";
import { connectDb } from "../config/db";
import { InvoiceModel } from "../models/Invoice";
import { ProductModel } from "../models/Product";

const defaultProductPoints = [
  { reference: "SIKASHIELD-P36-PG", rollsPerPalette: 25, jetonsPerRollTenths: 8 },
  { reference: "SIKASHIELD-P34-S", rollsPerPalette: 24, jetonsPerRollTenths: 10 },
  { reference: "SIKASHIELD-P34-MG", rollsPerPalette: 18, jetonsPerRollTenths: 12 },
  { reference: "SIKASHIELD-P35-ALU", rollsPerPalette: 24, jetonsPerRollTenths: 12 },
];

async function migrateRollPoints() {
  await connectDb();
  try {
    let configuredProducts = 0;
    for (const config of defaultProductPoints) {
      const product = await ProductModel.findOne({ reference: config.reference });
      if (!product) {
        console.warn(`Product not found; skipped point configuration: ${config.reference}`);
        continue;
      }
      if (!product.jetonsPerRollTenths || product.jetonsPerRollTenths <= 0) {
        product.jetonsPerRollTenths = config.jetonsPerRollTenths;
        product.rollsPerPalette = config.rollsPerPalette;
        await product.save();
        configuredProducts += 1;
      }
    }

    const products = await ProductModel.find({ jetonsPerRollTenths: { $gt: 0 } }).select(
      "_id rollsPerPalette jetonsPerRollTenths",
    );
    const productMap = new Map(
      products.map((product) => [
        product._id.toString(),
        { rollsPerPalette: product.rollsPerPalette, jetonsPerRollTenths: product.jetonsPerRollTenths! },
      ]),
    );
    const invoices = await InvoiceModel.find({
      $or: [
        { products: { $elemMatch: { rollsPerPalette: { $in: [null] } } } },
        { products: { $elemMatch: { jetonsPerRollTenths: { $in: [null] } } } },
      ],
    });
    let snapshottedInvoices = 0;
    let unresolvedLines = 0;
    for (const invoice of invoices) {
      let changed = false;
      for (const line of invoice.products) {
        if (line.rollsPerPalette && line.jetonsPerRollTenths) continue;
        const config = productMap.get(line.product.toString());
        if (!config) {
          unresolvedLines += 1;
          continue;
        }
        line.rollsPerPalette ??= config.rollsPerPalette;
        line.jetonsPerRollTenths ??= config.jetonsPerRollTenths;
        changed = true;
      }
      if (changed) {
        await invoice.save();
        snapshottedInvoices += 1;
      }
    }

    console.info(
      `Roll-points migration complete: configured ${configuredProducts} default products; snapshotted ${snapshottedInvoices} invoices; ${unresolvedLines} invoice lines still need product configuration. No balances or point lots were changed.`,
    );
  } finally {
    await mongoose.disconnect();
  }
}

migrateRollPoints().catch((error) => {
  console.error("Roll-points migration failed:", error);
  process.exitCode = 1;
});
