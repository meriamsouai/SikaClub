import type { ClientSession, Types } from "mongoose";
import {
  currentTunisDate,
  isPointLotActive,
  lotExpiryDate,
  planFifoAllocations,
} from "./points";
import { AvoirModel } from "../models/Avoir";
import { GiftRedemptionModel } from "../models/GiftRedemption";
import { InvoiceModel } from "../models/Invoice";
import { PointEntryModel } from "../models/PointEntry";
import { PointFollowUpCaseModel } from "../models/PointFollowUpCase";
import { PointsLotModel } from "../models/PointsLot";
import { UserModel } from "../models/User";

type UserId = Types.ObjectId;

export async function activePointLots(userId: UserId, session?: ClientSession, today = currentTunisDate()) {
  let query = PointsLotModel.find({ user: userId, expiresOn: { $gte: today } }).sort({
    year: 1,
    createdAt: 1,
    _id: 1,
  });
  if (session) query = query.session(session);
  return (await query).filter((lot) => isPointLotActive(lot.expiresOn, today));
}

export async function currentPointsBalance(userId: UserId, session?: ClientSession): Promise<number> {
  const lots = await activePointLots(userId, session);
  const cents = lots.reduce((sum, lot) => sum + lot.remainingPointsCents, 0);
  return cents / 100;
}

export async function refreshCachedPointsBalance(userId: UserId, session?: ClientSession) {
  const totalPoints = await currentPointsBalance(userId, session);
  await UserModel.updateOne({ _id: userId }, { $set: { totalPoints } }, { session });
  return totalPoints;
}

export async function redeemFromLots(input: {
  userId: UserId;
  pointsCents: number;
  session: ClientSession;
}): Promise<Array<{ lot: Types.ObjectId; pointsCents: number }>> {
  const lots = await activePointLots(input.userId, input.session);
  const allocations: Array<{ lot: Types.ObjectId; pointsCents: number }> = [];
  for (const allocation of planFifoAllocations(lots, input.pointsCents)) {
    const lot = allocation.lot;
    const pointsCents = allocation.pointsCents;
    const updated = await PointsLotModel.updateOne(
      { _id: lot._id, remainingPointsCents: { $gte: pointsCents } },
      { $inc: { remainingPointsCents: -pointsCents } },
      { session: input.session },
    );
    if (updated.modifiedCount !== 1) throw new Error("A points lot changed during redemption.");
    allocations.push({ lot: lot._id, pointsCents });
  }
  await refreshCachedPointsBalance(input.userId, input.session);
  return allocations;
}

export async function restoreRedemptionLots(input: {
  userId: UserId;
  allocations: Array<{ lot: Types.ObjectId; pointsCents: number }>;
  session: ClientSession;
}) {
  const today = currentTunisDate();
  for (const allocation of input.allocations) {
    const lot = await PointsLotModel.findOne({
      _id: allocation.lot,
      user: input.userId,
      expiresOn: { $gte: today },
    }).session(input.session);
    if (!lot) continue;
    const availableRoom = Math.max(
      0,
      lot.earnedPointsCents - lot.clawedBackPointsCents - lot.remainingPointsCents,
    );
    const restoreCents = Math.min(availableRoom, allocation.pointsCents);
    if (restoreCents > 0) {
      lot.remainingPointsCents += restoreCents;
      await lot.save({ session: input.session });
    }
  }
  await refreshCachedPointsBalance(input.userId, input.session);
}

export async function removeUnspentFromLots(input: {
  userId: UserId;
  year: number;
  pointsCents: number;
  session: ClientSession;
}): Promise<{
  removedCents: number;
  spentLotIds: Types.ObjectId[];
}> {
  const lots = await activePointLots(input.userId, input.session);
  lots.sort((left, right) => {
    if (left.year === input.year && right.year !== input.year) return -1;
    if (right.year === input.year && left.year !== input.year) return 1;
    return left.year - right.year || left.createdAt.getTime() - right.createdAt.getTime();
  });

  let remaining = input.pointsCents;
  let removedCents = 0;
  for (const lot of lots) {
    if (remaining === 0) break;
    const pointsCents = Math.min(remaining, lot.remainingPointsCents);
    if (pointsCents === 0) continue;
    const updated = await PointsLotModel.updateOne(
      { _id: lot._id, remainingPointsCents: { $gte: pointsCents } },
      {
        $inc: {
          remainingPointsCents: -pointsCents,
          clawedBackPointsCents: pointsCents,
        },
      },
      { session: input.session },
    );
    if (updated.modifiedCount !== 1) throw new Error("A points lot changed during avoir processing.");
    remaining -= pointsCents;
    removedCents += pointsCents;
  }
  await refreshCachedPointsBalance(input.userId, input.session);
  const spentLotIds: Types.ObjectId[] = [];
  let spentToAccountFor = remaining;
  for (const lot of lots) {
    if (spentToAccountFor === 0) break;
    const spentCents = Math.max(
      0,
      lot.earnedPointsCents - lot.clawedBackPointsCents - lot.remainingPointsCents,
    );
    if (spentCents === 0) continue;
    spentLotIds.push(lot._id);
    spentToAccountFor -= Math.min(spentToAccountFor, spentCents);
  }
  return { removedCents, spentLotIds };
}

export async function deductAvailablePoints(input: {
  userId: UserId;
  pointsCents: number;
  session: ClientSession;
}): Promise<number> {
  const lots = await activePointLots(input.userId, input.session);
  let remaining = input.pointsCents;
  let deductedCents = 0;
  for (const lot of lots) {
    if (remaining === 0) break;
    const pointsCents = Math.min(remaining, lot.remainingPointsCents);
    if (pointsCents === 0) continue;
    const updated = await PointsLotModel.updateOne(
      { _id: lot._id, remainingPointsCents: { $gte: pointsCents } },
      {
        $inc: {
          remainingPointsCents: -pointsCents,
          clawedBackPointsCents: pointsCents,
        },
      },
      { session: input.session },
    );
    if (updated.modifiedCount !== 1) throw new Error("A points lot changed during case resolution.");
    deductedCents += pointsCents;
    remaining -= pointsCents;
  }
  await refreshCachedPointsBalance(input.userId, input.session);
  return deductedCents;
}

export async function recordInvoicePoints(input: {
  userId: UserId;
  invoiceId: Types.ObjectId;
  year: number;
  pointsCents: number;
  label: string;
  session: ClientSession;
}) {
  const existing = await PointsLotModel.findOne({ invoice: input.invoiceId }).session(input.session);
  if (existing) return existing;
  const expiry = lotExpiryDate(input.year);
  let remainingPointsCents = input.pointsCents;
  const deductionCases = await PointFollowUpCaseModel.find({
    user: input.userId,
    status: "resolved",
    resolution: "deduct",
    deductionRemainingCents: { $gt: 0 },
  })
    .sort({ createdAt: 1, _id: 1 })
    .session(input.session);

  for (const followUpCase of deductionCases) {
    if (remainingPointsCents === 0) break;
    const amount = Math.min(remainingPointsCents, followUpCase.deductionRemainingCents);
    followUpCase.deductionRemainingCents -= amount;
    await followUpCase.save({ session: input.session });
    remainingPointsCents -= amount;
    await PointEntryModel.create(
      [
        {
          user: input.userId,
          points: -amount / 100,
          type: "case_deduction",
          followUpCase: followUpCase._id,
          year: input.year,
          label: `Déduction dossier ${followUpCase._id.toString()}`,
        },
      ],
      { session: input.session },
    );
  }

  const [lot] = await PointsLotModel.create(
    [
      {
        user: input.userId,
        invoice: input.invoiceId,
        year: input.year,
        earnedPointsCents: input.pointsCents,
        remainingPointsCents,
        clawedBackPointsCents: input.pointsCents - remainingPointsCents,
        expiresOn: expiry,
      },
    ],
    { session: input.session },
  );
  await PointEntryModel.create(
    [
      {
        user: input.userId,
        points: input.pointsCents / 100,
        type: "invoice",
        invoice: input.invoiceId,
        year: input.year,
        expiresOn: expiry,
        label: input.label,
      },
    ],
    { session: input.session },
  );
  await refreshCachedPointsBalance(input.userId, input.session);
  return lot;
}

export async function recordAvoirAdjustment(input: {
  userId: UserId;
  avoirId: Types.ObjectId;
  year: number;
  pointsAdjustmentCents: number;
  label: string;
  session: ClientSession;
}) {
  if (input.pointsAdjustmentCents === 0) return;
  await PointEntryModel.create(
    [
      {
        user: input.userId,
        points: input.pointsAdjustmentCents / 100,
        type: "avoir",
        avoir: input.avoirId,
        year: input.year,
        label: input.label,
      },
    ],
    { session: input.session },
  );
}

export async function recordRedemptionDebit(input: {
  userId: UserId;
  giftRedemptionId: Types.ObjectId;
  pointsCents: number;
  label: string;
  session: ClientSession;
}) {
  await PointEntryModel.create(
    [
      {
        user: input.userId,
        points: -input.pointsCents / 100,
        type: "redemption",
        giftRedemption: input.giftRedemptionId,
        label: input.label,
      },
    ],
    { session: input.session },
  );
}

export async function recordRedemptionRefund(input: {
  userId: UserId;
  giftRedemptionId: Types.ObjectId;
  pointsCents: number;
  label: string;
  session: ClientSession;
}) {
  await PointEntryModel.create(
    [
      {
        user: input.userId,
        points: input.pointsCents / 100,
        type: "redemption_refund",
        giftRedemption: input.giftRedemptionId,
        label: input.label,
      },
    ],
    { session: input.session },
  );
}

export async function getYearlyWeightedRevenue(userId: UserId, year: number, session?: ClientSession) {
  let invoiceQuery = InvoiceModel.find({
    user: userId,
    status: "approved",
    invoiceDate: { $gte: `${year}-01-01`, $lte: `${year}-12-31` },
  });
  let avoirQuery = AvoirModel.find({
    user: userId,
    status: "approved",
    originalInvoice: { $exists: true },
  });
  if (session) {
    invoiceQuery = invoiceQuery.session(session);
    avoirQuery = avoirQuery.session(session);
  }
  const [invoices, avoirs] = await Promise.all([invoiceQuery, avoirQuery]);
  const yearlyInvoices = invoices.filter((invoice) => invoice.invoiceDate.startsWith(`${year}-`));
  const yearlyAvoirs = avoirs.filter((avoir) => {
    return yearlyInvoices.some((invoice) => invoice._id.equals(avoir.originalInvoice));
  });
  let weightedRevenue = { numerator: 0n, denominator: 1n };
  for (const invoice of yearlyInvoices) {
    if (!invoice.calculationSnapshot) continue;
    const { weightedRevenueNumerator, weightedRevenueDenominator } = invoice.calculationSnapshot;
    weightedRevenue = addRational(weightedRevenue, BigInt(weightedRevenueNumerator), BigInt(weightedRevenueDenominator));
  }
  for (const avoir of yearlyAvoirs) {
    if (!avoir.weightedRevenueNumerator || !avoir.weightedRevenueDenominator) continue;
    weightedRevenue = addRational(
      weightedRevenue,
      -BigInt(avoir.weightedRevenueNumerator),
      BigInt(avoir.weightedRevenueDenominator),
    );
  }
  return weightedRevenue;
}

function addRational(
  current: { numerator: bigint; denominator: bigint },
  numerator: bigint,
  denominator: bigint,
) {
  const nextNumerator = current.numerator * denominator + numerator * current.denominator;
  const nextDenominator = current.denominator * denominator;
  const gcd = (left: bigint, right: bigint): bigint => {
    let a = left < 0n ? -left : left;
    let b = right < 0n ? -right : right;
    while (b !== 0n) [a, b] = [b, a % b];
    return a || 1n;
  };
  const divisor = gcd(nextNumerator, nextDenominator);
  return { numerator: nextNumerator / divisor, denominator: nextDenominator / divisor };
}

export async function getYearlyValidatedAmountCents(userId: UserId, year: number, session?: ClientSession) {
  let invoicesQuery = InvoiceModel.find({
    user: userId,
    status: "approved",
    invoiceDate: { $gte: `${year}-01-01`, $lte: `${year}-12-31` },
  }).select("billedAmountCents");
  let avoirsQuery = AvoirModel.find({ user: userId, status: "approved" }).select(
    "creditedAmountCents originalInvoice",
  );
  if (session) {
    invoicesQuery = invoicesQuery.session(session);
    avoirsQuery = avoirsQuery.session(session);
  }
  const [invoices, avoirs] = await Promise.all([invoicesQuery, avoirsQuery]);
  const invoiceIds = new Set(invoices.map((invoice) => invoice._id.toString()));
  return (
    invoices.reduce((sum, invoice) => sum + (invoice.billedAmountCents ?? 0), 0) -
    avoirs.reduce(
      (sum, avoir) =>
        invoiceIds.has(avoir.originalInvoice.toString())
          ? sum + (avoir.creditedAmountCents ?? 0)
          : sum,
      0,
    )
  );
}

export async function lifetimePointsByUserIds(userIds: UserId[]): Promise<Map<string, number>> {
  if (userIds.length === 0) return new Map();
  const rows = await PointEntryModel.aggregate<{ _id: UserId; total: number }>([
    { $match: { user: { $in: userIds }, type: { $in: ["invoice", "avoir"] } } },
    { $group: { _id: "$user", total: { $sum: "$points" } } },
  ]);
  return new Map(rows.map((row) => [row._id.toString(), row.total]));
}

export async function currentPointsByUserIds(userIds: UserId[]): Promise<Map<string, number>> {
  if (userIds.length === 0) return new Map();
  const lots = await PointsLotModel.aggregate<{ _id: UserId; cents: number }>([
    { $match: { user: { $in: userIds }, expiresOn: { $gte: currentTunisDate() } } },
    { $group: { _id: "$user", cents: { $sum: "$remainingPointsCents" } } },
  ]);
  return new Map(lots.map((row) => [row._id.toString(), row.cents / 100]));
}
