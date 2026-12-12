import type { ClientSession, Types } from "mongoose";
import {
  type ProductPointsInput,
  currentTunisDate,
  isPointLotActive,
  lotExpiryDate,
  planPartialFifoDeductions,
  planPointCaseDeductions,
  planFifoAllocations,
} from "./points";
import { GiftRedemptionModel } from "../models/GiftRedemption";
import { AvoirModel } from "../models/Avoir";
import { InvoiceModel } from "../models/Invoice";
import { PointEntryModel } from "../models/PointEntry";
import { PointFollowUpCaseModel } from "../models/PointFollowUpCase";
import { PointsLotModel } from "../models/PointsLot";
import { ProductModel } from "../models/Product";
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
  if (existing) return { lot: existing, caseDeductions: [] as Array<{ caseId: string; pointsCents: number }> };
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
  const caseDeductions = await applyCaseDeductionsToLot({
    userId: input.userId,
    lot,
    session: input.session,
  });
  await refreshCachedPointsBalance(input.userId, input.session);
  return { lot, caseDeductions };
}

async function applyCaseDeductionsToLot(input: {
  userId: UserId;
  lot: InstanceType<typeof PointsLotModel>;
  session: ClientSession;
}) {
  const cases = await PointFollowUpCaseModel.find({
    user: input.userId,
    status: "open",
    resolutionMethod: "deduct",
    remainingPointsCents: { $gt: 0 },
  })
    .sort({ createdAt: 1, _id: 1 })
    .session(input.session);
  const caseById = new Map(cases.map((pointCase) => [pointCase._id.toString(), pointCase]));
  const planned = planPointCaseDeductions(
    cases.map((pointCase) => ({
      id: pointCase._id.toString(),
      remainingPointsCents: pointCase.remainingPointsCents,
    })),
    input.lot.remainingPointsCents,
  );
  for (const deduction of planned.deductions) {
    const pointCase = caseById.get(deduction.caseId);
    if (!pointCase) throw new Error("A point follow-up case disappeared during deduction.");
    const pointsCents = deduction.pointsCents;
    pointCase.remainingPointsCents -= pointsCents;
    if (pointCase.remainingPointsCents === 0) {
      pointCase.status = "resolved";
      pointCase.resolvedAt = new Date();
    }
    await pointCase.save({ session: input.session });
    await PointEntryModel.create(
      [
        {
          user: input.userId,
          points: -pointsCents / 100,
          type: "case_deduction",
          invoice: input.lot.invoice,
          pointFollowUpCase: pointCase._id,
          year: input.lot.year,
          expiresOn: input.lot.expiresOn,
          label: `Déduction automatique — dossier ${pointCase._id.toString()}`,
        },
      ],
      { session: input.session },
    );
  }
  const deductions = planned.deductions;
  const deductedPointsCents = input.lot.remainingPointsCents - planned.remainingPointsCents;
  if (deductedPointsCents > 0) {
    input.lot.remainingPointsCents = planned.remainingPointsCents;
    input.lot.clawedBackPointsCents += deductedPointsCents;
    await input.lot.save({ session: input.session });
  }
  return deductions;
}

export async function clawBackPointsFromLots(input: {
  userId: UserId;
  year: number;
  avoirId: Types.ObjectId;
  pointsCents: number;
  session: ClientSession;
}) {
  const today = currentTunisDate();
  const lots = await PointsLotModel.find({
    user: input.userId,
    $or: [{ expiresOn: { $gte: today } }, { year: input.year }],
  })
    .sort({ year: 1, createdAt: 1, _id: 1 })
    .session(input.session);
  lots.sort((left, right) => {
    const leftPriority = left.year === input.year ? 0 : 1;
    const rightPriority = right.year === input.year ? 0 : 1;
    return leftPriority - rightPriority || left.year - right.year ||
      left.createdAt.getTime() - right.createdAt.getTime() || left._id.toString().localeCompare(right._id.toString());
  });

  const planned = planPartialFifoDeductions(lots, input.pointsCents);
  for (const allocation of planned.allocations) {
    const lot = allocation.lot;
    const pointsCents = allocation.pointsCents;
    lot.remainingPointsCents -= pointsCents;
    lot.clawedBackPointsCents += pointsCents;
    await lot.save({ session: input.session });
  }
  const deductedPointsCents = input.pointsCents - planned.shortfallPointsCents;
  if (deductedPointsCents > 0) {
    await PointEntryModel.create(
      [
        {
          user: input.userId,
          points: -deductedPointsCents / 100,
          type: "avoir",
          avoir: input.avoirId,
          year: input.year,
          label: "Déduction de jetons après validation d’un avoir",
        },
      ],
      { session: input.session },
    );
  }
  await refreshCachedPointsBalance(input.userId, input.session);
  return {
    deductedPointsCents,
    shortfallPointsCents: planned.shortfallPointsCents,
    allocations: planned.allocations.map(({ lot, pointsCents }) => ({ lot: lot._id, pointsCents })),
  };
}

export async function deductOpenCaseFromAvailableLots(input: {
  pointCase: InstanceType<typeof PointFollowUpCaseModel>;
  session: ClientSession;
}) {
  const lots = await activePointLots(input.pointCase.user, input.session);
  const planned = planPartialFifoDeductions(lots, input.pointCase.remainingPointsCents);
  for (const allocation of planned.allocations) {
    const lot = allocation.lot;
    const pointsCents = allocation.pointsCents;
    lot.remainingPointsCents -= pointsCents;
    lot.clawedBackPointsCents += pointsCents;
    await lot.save({ session: input.session });
    await PointEntryModel.create(
      [
        {
          user: input.pointCase.user,
          points: -pointsCents / 100,
          type: "case_deduction",
          pointFollowUpCase: input.pointCase._id,
          invoice: lot.invoice,
          year: lot.year,
          expiresOn: lot.expiresOn,
          label: `Déduction de jetons — dossier ${input.pointCase._id.toString()}`,
        },
      ],
      { session: input.session },
    );
  }
  input.pointCase.remainingPointsCents = planned.shortfallPointsCents;
  if (planned.shortfallPointsCents === 0) {
    input.pointCase.status = "resolved";
    input.pointCase.resolvedAt = new Date();
  }
  await input.pointCase.save({ session: input.session });
  await refreshCachedPointsBalance(input.pointCase.user, input.session);
  return {
    deductions: planned.allocations.map(({ lot, pointsCents }) => ({ lot: lot._id, pointsCents })),
    remainingPointsCents: planned.shortfallPointsCents,
  };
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

export async function getYearlyPointInputs(userId: UserId, year: number, session?: ClientSession): Promise<ProductPointsInput[]> {
  let invoiceQuery = InvoiceModel.find({
    user: userId,
    status: "approved",
    invoiceDate: { $gte: `${year}-01-01`, $lte: `${year}-12-31` },
  });
  if (session) invoiceQuery = invoiceQuery.session(session);
  const invoices = await invoiceQuery;
  const avoirQuery = AvoirModel.find({
    user: userId,
    status: "approved",
    originalInvoice: { $in: invoices.map((invoice) => invoice._id) },
  });
  if (session) avoirQuery.session(session);
  const avoirs = await avoirQuery;
  const missingRateIds = invoices.flatMap((invoice) =>
    invoice.products
      .filter((line) => line.pointsPerUnitCents == null && line.jetonsPerRollTenths == null)
      .map((line) => line.product),
  );
  const productsQuery = ProductModel.find({ _id: { $in: missingRateIds } }).select("jetonsPerRollTenths");
  if (session) productsQuery.session(session);
  const productRates = new Map(
    (await productsQuery).map((product) => [product._id.toString(), product.jetonsPerRollTenths]),
  );

  const invoiceInputs = invoices.flatMap((invoice) =>
    invoice.products.map((line) => {
      if (line.pointsPerUnitCents != null) {
        return { bonusPointsCents: line.quantity * line.pointsPerUnitCents };
      }
      const rate = line.jetonsPerRollTenths ?? productRates.get(line.product.toString());
      if (!rate || !Number.isSafeInteger(rate)) {
        throw new Error(`Missing jetons-per-roll snapshot for product ${line.productReference}.`);
      }
      return { rolls: line.quantity, jetonsPerRollTenths: rate };
    }),
  );
  return [
    ...invoiceInputs,
    ...avoirs.flatMap((avoir) =>
      avoir.products.map((line) =>
        line.pointsPerUnitCents != null
          ? { bonusPointsCents: -line.rolls * line.pointsPerUnitCents }
          : {
              rolls: -line.rolls,
              jetonsPerRollTenths: line.jetonsPerRollTenths!,
            },
      ),
    ),
  ];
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
