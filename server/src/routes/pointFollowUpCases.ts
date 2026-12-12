import mongoose from "mongoose";
import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler";
import { recordAdminAction } from "../lib/audit";
import { deductAvailablePoints } from "../lib/pointsLedger";
import { AvoirModel } from "../models/Avoir";
import { GiftRedemptionModel } from "../models/GiftRedemption";
import { InvoiceModel } from "../models/Invoice";
import { PointEntryModel } from "../models/PointEntry";
import {
  FOLLOW_UP_CASE_STATUSES,
  FOLLOW_UP_RESOLUTIONS,
  PointFollowUpCaseModel,
  type AdminPointFollowUpCase,
  type PointFollowUpCaseDocument,
} from "../models/PointFollowUpCase";
import { planFollowUpResolution } from "../lib/points";
import { UserModel } from "../models/User";
import { requireAuth } from "../middleware/auth";
import { requireAdmin } from "../middleware/requireAdmin";
import { AppError } from "../middleware/errorHandler";

const router = Router();

const resolveSchema = z.object({
  resolution: z.enum(FOLLOW_UP_RESOLUTIONS),
  note: z.string().trim().max(1000).optional().default(""),
});

function actorFrom(req: { authUser?: { _id: { toString(): string }; email: string; role: string } }) {
  const user = req.authUser!;
  return { id: user._id.toString(), email: user.email, role: user.role };
}

async function serializeCases(cases: PointFollowUpCaseDocument[]) {
  const userIds = cases.map((item) => item.user);
  const avoirIds = cases.map((item) => item.avoir);
  const invoiceIds = cases.map((item) => item.originalInvoice);
  const redemptionIds = cases.flatMap((item) => item.redemptions);
  const [users, avoirs, invoices, redemptions] = await Promise.all([
    UserModel.find({ _id: { $in: userIds } }).select("firstName surname companyName email"),
    AvoirModel.find({ _id: { $in: avoirIds } }).select("reference"),
    InvoiceModel.find({ _id: { $in: invoiceIds } }).select("reference"),
    GiftRedemptionModel.find({ _id: { $in: redemptionIds } }).select("reference giftName"),
  ]);
  const userMap = new Map(users.map((item) => [item._id.toString(), item]));
  const avoirMap = new Map(avoirs.map((item) => [item._id.toString(), item]));
  const invoiceMap = new Map(invoices.map((item) => [item._id.toString(), item]));
  const redemptionMap = new Map(redemptions.map((item) => [item._id.toString(), item]));
  return cases.flatMap((item): AdminPointFollowUpCase[] => {
    const user = userMap.get(item.user.toString());
    const avoir = avoirMap.get(item.avoir.toString());
    const invoice = invoiceMap.get(item.originalInvoice.toString());
    if (!user || !avoir || !invoice) return [];
    return [
      {
        id: item._id.toString(),
        partnerName: `${user.firstName} ${user.surname}`,
        companyName: user.companyName,
        email: user.email,
        avoirId: avoir._id.toString(),
        avoirReference: avoir.reference,
        originalInvoiceId: invoice._id.toString(),
        originalInvoiceReference: invoice.reference,
        redemptions: item.redemptions.flatMap((id) => {
          const redemption = redemptionMap.get(id.toString());
          return redemption
            ? [{ id: redemption._id.toString(), reference: redemption.reference, giftName: redemption.giftName }]
            : [];
        }),
        missingPoints: item.missingPointsCents / 100,
        status: item.status,
        createdAt: item.createdAt,
      },
    ];
  });
}

router.get(
  "/admin/open-count",
  requireAuth,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const count = await PointFollowUpCaseModel.countDocuments({ status: "open" });
    res.json({ count });
  }),
);

router.get(
  "/admin",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const requestedStatus = typeof req.query.status === "string" ? req.query.status : "open";
    if (!FOLLOW_UP_CASE_STATUSES.includes(requestedStatus as (typeof FOLLOW_UP_CASE_STATUSES)[number])) {
      throw new AppError(400, "Filtre de dossier invalide.", "VALIDATION");
    }
    const status = requestedStatus === "resolved" ? "resolved" : "open";
    const cases = await PointFollowUpCaseModel.find({ status }).sort({ createdAt: -1 }).limit(500);
    res.json({ cases: await serializeCases(cases) });
  }),
);

router.post(
  "/admin/:id/resolve",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const parsed = resolveSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, "Action de suivi invalide.", "VALIDATION");
    if (parsed.data.resolution === "waived" && !parsed.data.note) {
      throw new AppError(400, "Une raison est obligatoire pour abandonner le suivi.", "VALIDATION");
    }

    const session = await mongoose.startSession();
    let caseId = "";
    let userId = "";
    let closedNow = false;
    let deductionRemainingCents = 0;
    let deductedCents = 0;
    try {
      await session.withTransaction(async () => {
        const followUpCase = await PointFollowUpCaseModel.findById(req.params.id).session(session);
        if (!followUpCase) throw new AppError(404, "Dossier introuvable.", "NOT_FOUND");
        caseId = followUpCase._id.toString();
        userId = followUpCase.user.toString();
        if (followUpCase.status === "resolved") return;

        if (parsed.data.resolution === "deduct") {
          deductedCents = await deductAvailablePoints({
            userId: followUpCase.user,
            pointsCents: followUpCase.missingPointsCents,
            session,
          });
          const deductionPlan = planFollowUpResolution(
            parsed.data.resolution,
            followUpCase.missingPointsCents,
            deductedCents,
          );
          deductedCents = deductionPlan.deductedPointsCents;
          deductionRemainingCents = deductionPlan.deductionRemainingCents;
          if (deductedCents > 0) {
            await PointEntryModel.create(
              [
                {
                  user: followUpCase.user,
                  points: -deductedCents / 100,
                  type: "case_deduction",
                  followUpCase: followUpCase._id,
                  label: `Régularisation dossier ${followUpCase._id.toString()}`,
                },
              ],
              { session },
            );
          }
        } else {
          const resolutionPlan = planFollowUpResolution(
            parsed.data.resolution,
            followUpCase.missingPointsCents,
            0,
          );
          deductedCents = resolutionPlan.deductedPointsCents;
          deductionRemainingCents = resolutionPlan.deductionRemainingCents;
        }

        followUpCase.status = "resolved";
        followUpCase.resolution = parsed.data.resolution;
        followUpCase.deductionRemainingCents = deductionRemainingCents;
        followUpCase.resolvedBy = req.authUser!._id;
        followUpCase.resolvedAt = new Date();
        followUpCase.resolutionNote = parsed.data.note;
        await followUpCase.save({ session });
        closedNow = true;
      });
    } finally {
      await session.endSession();
    }

    const followUpCase = await PointFollowUpCaseModel.findById(caseId);
    if (!followUpCase) throw new AppError(404, "Dossier introuvable.", "NOT_FOUND");
    if (closedNow) {
      await recordAdminAction({
        actor: actorFrom(req),
        action: "points.follow_up.resolve",
        targetType: "point_follow_up_case",
        targetId: followUpCase._id.toString(),
        summary: `Dossier de suivi clôturé (${parsed.data.resolution})`,
        metadata: {
          note: parsed.data.note,
          deductedPoints: deductedCents / 100,
          deductionRemainingPoints: deductionRemainingCents / 100,
        },
      });
    }
    const [serialized] = await serializeCases([followUpCase]);
    res.json({
      case: serialized,
      message: closedNow ? "Dossier clôturé." : "Ce dossier était déjà clôturé.",
    });
  }),
);

export default router;
