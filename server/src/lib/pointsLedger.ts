import type { ClientSession, Types } from "mongoose";
import {
  currentTunisDate,
  isPointLotActive,
  lotExpiryDate,
  planFifoAllocations,
} from "./points";
import { GiftRedemptionModel } from "../models/GiftRedemption";
import { InvoiceModel } from "../models/Invoice";
import { PointEntryModel } from "../models/PointEntry";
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

  const [lot] = await PointsLotModel.create(
    [
      {
        user: input.userId,
        invoice: input.invoiceId,
        year: input.year,
        earnedPointsCents: input.pointsCents,
        remainingPointsCents: input.pointsCents,
        clawedBackPointsCents: 0,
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
  if (session) invoiceQuery = invoiceQuery.session(session);
  const invoices = await invoiceQuery;
  const yearlyInvoices = invoices.filter((invoice) => invoice.invoiceDate.startsWith(`${year}-`));
  let weightedRevenue = { numerator: 0n, denominator: 1n };
  for (const invoice of yearlyInvoices) {
    if (!invoice.calculationSnapshot) continue;
    const { weightedRevenueNumerator, weightedRevenueDenominator } = invoice.calculationSnapshot;
    weightedRevenue = addRational(weightedRevenue, BigInt(weightedRevenueNumerator), BigInt(weightedRevenueDenominator));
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
  if (session) invoicesQuery = invoicesQuery.session(session);
  const invoices = await invoicesQuery;
  return invoices.reduce((sum, invoice) => sum + (invoice.billedAmountCents ?? 0), 0);
}

export async function lifetimePointsByUserIds(userIds: UserId[]): Promise<Map<string, number>> {
  if (userIds.length === 0) return new Map();
  const rows = await PointEntryModel.aggregate<{ _id: UserId; total: number }>([
    { $match: { user: { $in: userIds }, type: "invoice" } },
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
