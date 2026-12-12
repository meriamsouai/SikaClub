import mongoose from "mongoose";
import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { recordAdminActionInSession } from "../lib/audit";
import { deductOpenCaseFromAvailableLots } from "../lib/pointsLedger";
import { AvoirModel } from "../models/Avoir";
import { GiftRedemptionModel } from "../models/GiftRedemption";
import { InvoiceModel } from "../models/Invoice";
import { PointFollowUpCaseModel } from "../models/PointFollowUpCase";
import { UserModel } from "../models/User";
import { requireAuth } from "../middleware/auth";
import { requireAdmin } from "../middleware/requireAdmin";
import { AppError } from "../middleware/errorHandler";
import { resolvePointFollowUpCaseSchema } from "../validation/avoir";
import { toPublicGiftRedemption } from "../models/GiftRedemption";

const router = Router();

function actorFrom(req: { authUser?: { _id: { toString(): string }; email: string; role: string } }) {
  const user = req.authUser!;
  return { id: user._id.toString(), email: user.email, role: user.role };
}

router.get(
  "/",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const status = req.query.status === "resolved" ? "resolved" : "open";
    const pointCases = await PointFollowUpCaseModel.find({ status }).sort({ createdAt: -1 }).limit(300);
    const [users, invoices, avoirs, redemptions] = await Promise.all([
      UserModel.find({ _id: { $in: pointCases.map((pointCase) => pointCase.user) } }),
      InvoiceModel.find({ _id: { $in: pointCases.map((pointCase) => pointCase.originalInvoice) } }).select("reference"),
      AvoirModel.find({ _id: { $in: pointCases.map((pointCase) => pointCase.avoir) } }).select("reference"),
      GiftRedemptionModel.find({
        _id: { $in: pointCases.flatMap((pointCase) => pointCase.affectedRedemptions) },
      }),
    ]);
    const userMap = new Map(users.map((user) => [user._id.toString(), user]));
    const invoiceMap = new Map(invoices.map((invoice) => [invoice._id.toString(), invoice]));
    const avoirMap = new Map(avoirs.map((avoir) => [avoir._id.toString(), avoir]));
    const redemptionMap = new Map(redemptions.map((redemption) => [redemption._id.toString(), redemption]));
    res.json({
      cases: pointCases.map((pointCase) => ({
        id: pointCase._id.toString(),
        userId: pointCase.user.toString(),
        userName: userMap.get(pointCase.user.toString())
          ? `${userMap.get(pointCase.user.toString())!.firstName} ${userMap.get(pointCase.user.toString())!.surname}`
          : "",
        companyName: userMap.get(pointCase.user.toString())?.companyName ?? "",
        avoirId: pointCase.avoir.toString(),
        avoirReference: avoirMap.get(pointCase.avoir.toString())?.reference ?? "",
        originalInvoiceId: pointCase.originalInvoice.toString(),
        originalInvoiceReference: invoiceMap.get(pointCase.originalInvoice.toString())?.reference ?? "",
        affectedRedemptions: pointCase.affectedRedemptions
          .map((id) => redemptionMap.get(id.toString()))
          .filter((redemption): redemption is NonNullable<typeof redemption> => Boolean(redemption))
          .map((redemption) => toPublicGiftRedemption(redemption, userMap.get(pointCase.user.toString()) ?? null)),
        initialShortfallPoints: pointCase.initialShortfallPointsCents / 100,
        remainingPoints: pointCase.remainingPointsCents / 100,
        status: pointCase.status,
        resolutionMethod: pointCase.resolutionMethod,
        resolutionReason: pointCase.resolutionReason,
        createdAt: pointCase.createdAt,
        resolvedAt: pointCase.resolvedAt,
      })),
    });
  }),
);

router.post(
  "/:id/resolve",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const parsed = resolvePointFollowUpCaseSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, "La résolution du dossier est invalide.", "VALIDATION");
    const { resolution, reason } = parsed.data;
    const session = await mongoose.startSession();
    let remainingPoints = 0;
    let resolved = false;
    try {
      await session.withTransaction(async () => {
        const pointCase = await PointFollowUpCaseModel.findById(req.params.id).session(session);
        if (!pointCase) throw new AppError(404, "Dossier de suivi introuvable.", "NOT_FOUND");
        if (pointCase.status !== "open") throw new AppError(400, "Ce dossier est déjà fermé.", "VALIDATION");

        if (resolution === "deduct") {
          pointCase.resolutionMethod = "deduct";
          await pointCase.save({ session });
          const result = await deductOpenCaseFromAvailableLots({ pointCase, session });
          remainingPoints = result.remainingPointsCents / 100;
          resolved = remainingPoints === 0;
          await recordAdminActionInSession({
            actor: actorFrom(req),
            action: "point_follow_up.deduct",
            targetType: "point_follow_up_case",
            targetId: pointCase._id.toString(),
            summary: `Déduction demandée pour le dossier ${pointCase._id.toString()} (${remainingPoints} jetons restants).`,
            metadata: {
              deductedPointsCents: result.deductions.reduce((sum, item) => sum + item.pointsCents, 0),
              remainingPointsCents: result.remainingPointsCents,
            },
            session,
          });
        } else {
          const settledPointsCents = pointCase.remainingPointsCents;
          pointCase.resolutionMethod = resolution;
          pointCase.resolutionReason = reason;
          pointCase.remainingPointsCents = 0;
          pointCase.status = "resolved";
          pointCase.resolvedAt = new Date();
          await pointCase.save({ session });
          remainingPoints = 0;
          resolved = true;
          await recordAdminActionInSession({
            actor: actorFrom(req),
            action: resolution === "outside" ? "point_follow_up.outside_recovered" : "point_follow_up.waived",
            targetType: "point_follow_up_case",
            targetId: pointCase._id.toString(),
            summary: resolution === "outside"
              ? `Récupération externe enregistrée pour le dossier ${pointCase._id.toString()}.`
              : `Reliquat annulé pour le dossier ${pointCase._id.toString()} avec motif.`,
            metadata: {
              settledPointsCents,
              reason,
            },
            session,
          });
        }
      });
    } finally {
      await session.endSession();
    }

    res.json({
      message: resolved
        ? "Le dossier de suivi est résolu."
        : `Les jetons disponibles ont été déduits. Reliquat : ${remainingPoints}. Les futurs gains seront retenus.`,
    });
  }),
);

export default router;
