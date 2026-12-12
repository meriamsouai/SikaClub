import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { currentTunisDate, getCurrentTier, rationalToNumber } from "../lib/points";
import { currentPointsBalance, getYearlyWeightedRevenue } from "../lib/pointsLedger";
import { AvoirModel } from "../models/Avoir";
import { InvoiceModel } from "../models/Invoice";
import { PointEntryModel, toPublicPointEntry } from "../models/PointEntry";
import { PointFollowUpCaseModel } from "../models/PointFollowUpCase";
import { PointsLotModel } from "../models/PointsLot";
import { UserModel } from "../models/User";
import { requireAuth } from "../middleware/auth";
import { requireAdmin } from "../middleware/requireAdmin";

const router = Router();

async function partnerSummary(userId: NonNullable<Parameters<typeof UserModel.findById>[0]>) {
  const today = currentTunisDate();
  const year = Number(today.slice(0, 4));
  const [lots, weightedRevenue, invoices, openCases] = await Promise.all([
    PointsLotModel.find({ user: userId, expiresOn: { $gte: today } }).sort({ year: 1 }),
    getYearlyWeightedRevenue(userId, year),
    InvoiceModel.find({
      user: userId,
      status: "approved",
      invoiceDate: { $gte: `${year}-01-01`, $lte: `${year}-12-31` },
    }).select("_id products"),
    PointFollowUpCaseModel.countDocuments({ user: userId, status: "open" }),
  ]);
  const expiryMap = new Map<number, number>();
  for (const lot of lots) {
    expiryMap.set(lot.year, (expiryMap.get(lot.year) ?? 0) + lot.remainingPointsCents);
  }
  const balanceCents = lots.reduce((sum, lot) => sum + lot.remainingPointsCents, 0);

  const avoirs = await AvoirModel.find({
    user: userId,
    status: "approved",
    originalInvoice: { $in: invoices.map((invoice) => invoice._id) },
  }).select("lines");
  let rolls = invoices.reduce(
    (sum, invoice) => sum + invoice.products.reduce((lineSum, line) => lineSum + line.quantity, 0),
    0,
  );
  rolls -= avoirs.reduce(
    (sum, avoir) => sum + avoir.lines.reduce((lineSum, line) => lineSum + line.quantityRolls, 0),
    0,
  );
  const { current, next } = getCurrentTier(weightedRevenue);
  const weightedRevenueTnd = rationalToNumber(weightedRevenue) / 100;
  const averageWeightedTndPerRoll =
    rolls > 0 && weightedRevenueTnd > 0 ? weightedRevenueTnd / rolls : 120;
  const rollsRemaining = next
    ? Math.max(0, Math.ceil((next.thresholdTnd - weightedRevenueTnd) / averageWeightedTndPerRoll))
    : null;

  return {
    balance: balanceCents / 100,
    expiryByYear: [...expiryMap.entries()]
      .sort(([left], [right]) => left - right)
      .map(([lotYear, cents]) => ({
        year: lotYear,
        jetons: cents / 100,
        expiresOn: `${lotYear + 1}-12-31`,
      })),
    currentPalier: current.name,
    nextPalier: next?.name ?? null,
    rollsRemaining,
    redemptionUnavailable: openCases > 0,
  };
}

router.get(
  "/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const [entries, summary] = await Promise.all([
      PointEntryModel.find({ user: req.authUser!._id }).sort({ createdAt: -1 }),
      partnerSummary(req.authUser!._id),
    ]);
    await UserModel.updateOne({ _id: req.authUser!._id }, { $set: { totalPoints: summary.balance } });
    res.json({
      entries: entries.map(toPublicPointEntry),
      summary,
    });
  }),
);

router.get(
  "/admin/user/:userId",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const entries = await PointEntryModel.find({ user: req.params.userId }).sort({ createdAt: -1 });
    res.json({ entries: entries.map(toPublicPointEntry) });
  }),
);

export default router;
