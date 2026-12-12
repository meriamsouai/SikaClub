import fs from "fs/promises";
import mongoose from "mongoose";
import path from "path";
import { connectDb } from "../config/db";

type AvoirDocumentForCleanup = {
  fileUrls?: string[];
};

async function removeAvoirData() {
  if (process.env.DELETE_AVOIR_DATA !== "true") {
    throw new Error("Set DELETE_AVOIR_DATA=true to confirm the one-time Avoir data cleanup.");
  }

  await connectDb();
  const db = mongoose.connection.db;
  if (!db) throw new Error("MongoDB connection is unavailable.");

  const avoirs = db.collection<AvoirDocumentForCleanup>("avoirs");
  const followUps = db.collection("pointfollowupcases");
  const pointEntries = db.collection("pointentries");
  const auditLogs = db.collection("adminauditlogs");
  const counters = db.collection("counters");
  const invoices = db.collection("invoices");
  const avoirDocs = await avoirs.find({}, { projection: { fileUrls: 1 } }).toArray();
  const fileUrls = avoirDocs.flatMap((item) => item.fileUrls ?? []);

  const uploadsRoot = path.resolve(__dirname, "../../uploads/invoices");
  let deletedFiles = 0;
  for (const fileUrl of fileUrls) {
    const pathname = new URL(fileUrl, "http://localhost").pathname;
    const prefix = "/uploads/invoices/";
    if (!pathname.startsWith(prefix)) continue;
    const filename = pathname.slice(prefix.length);
    if (!filename || path.basename(filename) !== filename) continue;
    const filePath = path.resolve(uploadsRoot, filename);
    if (!filePath.startsWith(`${uploadsRoot}${path.sep}`)) continue;
    try {
      await fs.unlink(filePath);
      deletedFiles += 1;
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
    }
  }

  const session = await mongoose.startSession();
  let removed = { avoirs: 0, followUps: 0, pointEntries: 0, auditLogs: 0, counters: 0, invoiceFields: 0 };
  try {
    await session.withTransaction(async () => {
      const avoirResult = await avoirs.deleteMany({}, { session });
      const followUpResult = await followUps.deleteMany({}, { session });
      const pointEntryResult = await pointEntries.deleteMany(
        { type: { $in: ["avoir", "case_deduction"] } },
        { session },
      );
      const auditLogResult = await auditLogs.deleteMany(
        { targetType: { $in: ["avoir", "point_follow_up_case"] } },
        { session },
      );
      const counterResult = await counters.deleteMany({ key: /^AVOIR-/ }, { session });
      const invoiceResult = await invoices.updateMany(
        { avoirRevision: { $exists: true } },
        { $unset: { avoirRevision: "" } },
        { session },
      );
      removed = {
        avoirs: avoirResult.deletedCount,
        followUps: followUpResult.deletedCount,
        pointEntries: pointEntryResult.deletedCount,
        auditLogs: auditLogResult.deletedCount,
        counters: counterResult.deletedCount,
        invoiceFields: invoiceResult.modifiedCount,
      };
    });
  } finally {
    await session.endSession();
  }

  console.info(
    `Avoir cleanup completed in database "${db.databaseName}". Removed ${removed.avoirs} Avoirs, ${removed.followUps} follow-up cases, ${removed.pointEntries} point-history entries, ${removed.auditLogs} audit records, ${removed.counters} counters, ${removed.invoiceFields} invoice fields, and ${deletedFiles} uploaded files. Point lots and cached user balances were preserved.`,
  );
}

removeAvoirData()
  .catch((error) => {
    console.error("Avoir data cleanup failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
