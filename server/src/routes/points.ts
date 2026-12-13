import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { calculateYearlyPoints, currentTunisDate, daysUntilDate, getCurrentTier, POINTS_TIERS } from "../lib/points";
import { getYearlyPointInputs } from "../lib/pointsLedger";
import { PointEntryModel, toPublicPointEntry } from "../models/PointEntry";
import { PointsLotModel } from "../models/PointsLot";
import { UserModel } from "../models/User";
import { requireAuth } from "../middleware/auth";
import { requireAdmin } from "../middleware/requireAdmin";

const router = Router();

async function partnerSummary(userId: NonNullable<Parameters<typeof UserModel.findById>[0]>) {
  const today = currentTunisDate();
  const year = Number(today.slice(0, 4));
  const [lots, yearlyInputs] = await Promise.all([
    PointsLotModel.find({ user: userId, expiresOn: { $gte: today } }).sort({ year: 1 }),
    getYearlyPointInputs(userId, year),
  ]);
  const balance = lots.reduce((sum, lot) => sum + lot.remainingPointsCents, 0) / 100;
  const expiryMap = new Map<number, number>();
  for (const lot of lots) {
    expiryMap.set(lot.year, (expiryMap.get(lot.year) ?? 0) + lot.remainingPointsCents);
  }
  const yearlyPoints = calculateYearlyPoints(yearlyInputs);
  const { current, next, rollsRemaining } = getCurrentTier(yearlyPoints.rolls);

  return {
    balance,
    expiryByYear: [...expiryMap.entries()]
      .sort(([left], [right]) => left - right)
      .map(([lotYear, cents]) => ({
        year: lotYear,
        jetons: cents / 100,
        expiresOn: `${lotYear + 1}-12-31`,
        daysRemaining: daysUntilDate(`${lotYear + 1}-12-31`, today),
      })),
    currentPalier: current.name,
    nextPalier: next?.name ?? null,
    rollsRemaining,
    tiers: POINTS_TIERS.map(({ name, fromRoll }) => ({
      name,
      rollsNeeded: Math.max(0, fromRoll - yearlyPoints.rolls),
    })),
    tierResetDaysRemaining: daysUntilDate(`${year + 1}-01-01`, today),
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
