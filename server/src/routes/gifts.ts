import mongoose from "mongoose";
import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { recordAdminAction } from "../lib/audit";
import { sendGiftRedeemedEmail, sendGiftRedemptionAdminEmail } from "../lib/mail";
import {
  recordRedemptionDebit,
  recordRedemptionRefund,
  currentPointsBalance,
  redeemFromLots,
  restoreRedemptionLots,
} from "../lib/pointsLedger";
import { nextSequentialReference } from "../models/Counter";
import { GiftModel, toPublicGift } from "../models/Gift";
import {
  GiftRedemptionModel,
  REDEMPTION_STATUSES,
  toPublicGiftRedemption,
  type RedemptionStatus,
} from "../models/GiftRedemption";
import { PointFollowUpCaseModel } from "../models/PointFollowUpCase";
import { UserModel } from "../models/User";
import { requireAuth } from "../middleware/auth";
import { requireAdmin } from "../middleware/requireAdmin";
import { AppError } from "../middleware/errorHandler";

const router = Router();

function actorFrom(req: { authUser?: { _id: { toString(): string }; email: string; role: string } }) {
  const user = req.authUser!;
  return { id: user._id.toString(), email: user.email, role: user.role };
}
router.get(
  "/",
  requireAuth,
  asyncHandler(async (_req, res) => {
    const gifts = await GiftModel.find({ active: true }).sort({ sortOrder: 1, pointsRequired: 1 });
    res.json({ gifts: gifts.map(toPublicGift) });
  }),
);

router.get(
  "/redemptions/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const redemptions = await GiftRedemptionModel.find({ user: req.authUser!._id }).sort({ createdAt: -1 });
    res.json({ redemptions: redemptions.map((item) => toPublicGiftRedemption(item)) });
  }),
);

router.post(
  "/redeem",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.authUser!.role !== "client") {
      throw new AppError(403, "Seuls les partenaires peuvent échanger des points.", "FORBIDDEN");
    }
    const giftId = typeof req.body?.giftId === "string" ? req.body.giftId : "";
    if (!giftId) {
      throw new AppError(400, "Cadeau invalide.", "VALIDATION");
    }

    const gift = await GiftModel.findById(giftId);
    if (!gift || !gift.active) {
      throw new AppError(404, "Cadeau introuvable.", "NOT_FOUND");
    }

    const reference = await nextSequentialReference("CAD");
    const session = await mongoose.startSession();
    let redemptionId = "";
    let allocatedToLots: Array<{ lot: mongoose.Types.ObjectId; pointsCents: number }> = [];
    try {
      await session.withTransaction(async () => {
        const user = await UserModel.findById(req.authUser!._id).session(session);
        if (!user) throw new AppError(404, "Compte introuvable.", "NOT_FOUND");
        const openFollowUp = await PointFollowUpCaseModel.exists({
          user: user._id,
          status: "open",
        }).session(session);
        if (openFollowUp) {
          throw new AppError(
            403,
            "Les échanges sont temporairement indisponibles. Veuillez contacter l’administrateur.",
            "POINT_FOLLOW_UP_OPEN",
          );
        }
        const currentGift = await GiftModel.findOne({ _id: gift._id, active: true }).session(session);
        if (!currentGift) throw new AppError(404, "Cadeau introuvable.", "NOT_FOUND");
        const pointsCents = currentGift.pointsRequired * 100;
        const balance = await currentPointsBalance(user._id, session);
        if (balance * 100 < pointsCents) {
          throw new AppError(400, "Points insuffisants pour ce cadeau.", "INSUFFICIENT_POINTS");
        }
        allocatedToLots = await redeemFromLots({
          userId: user._id,
          pointsCents,
          session,
        });
        const [redemption] = await GiftRedemptionModel.create(
          [
            {
              user: user._id,
              gift: currentGift._id,
              giftName: currentGift.name,
              giftValueTnd: currentGift.valueTnd,
              pointsSpent: currentGift.pointsRequired,
              lotAllocations: allocatedToLots,
              reference,
              status: "en_cours",
            },
          ],
          { session },
        );
        redemptionId = redemption._id.toString();
        await recordRedemptionDebit({
          userId: user._id,
          giftRedemptionId: redemption._id,
          pointsCents,
          label: `${reference} — ${currentGift.name}`,
          session,
        });
      });
    } finally {
      await session.endSession();
    }

    const [redemption, user] = await Promise.all([
      GiftRedemptionModel.findById(redemptionId),
      UserModel.findById(req.authUser!._id),
    ]);
    if (!redemption || !user) throw new AppError(404, "Échange ou compte introuvable.", "NOT_FOUND");

    try {
      const admins = await UserModel.find({ role: { $in: ["admin", "super_admin"] } }).select("email");
      await Promise.all([
        sendGiftRedeemedEmail({
          to: user.email,
          firstName: user.firstName,
          giftName: gift.name,
          reference,
          pointsSpent: redemption.pointsSpent,
        }),
        sendGiftRedemptionAdminEmail({
          to: admins.map((admin) => admin.email),
          firstName: user.firstName,
          surname: user.surname,
          giftName: gift.name,
          reference,
          pointsSpent: redemption.pointsSpent,
        }),
      ]);
    } catch (err) {
      console.error("Failed to send gift redemption email", err);
    }

    res.status(201).json({
      redemption: toPublicGiftRedemption(redemption, user),
      message: "Cadeau échangé avec succès. Vous recevrez un e-mail de confirmation.",
    });
  }),
);

router.get(
  "/admin/redemptions",
  requireAuth,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const redemptions = await GiftRedemptionModel.find().sort({ createdAt: -1 }).limit(200);
    const userIds = redemptions.map((item) => item.user);
    const users = await UserModel.find({ _id: { $in: userIds } });
    const userMap = new Map(users.map((user) => [user._id.toString(), user]));
    res.json({
      redemptions: redemptions.map((item) =>
        toPublicGiftRedemption(item, userMap.get(item.user.toString()) ?? null),
      ),
    });
  }),
);

router.patch(
  "/admin/redemptions/:id/status",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const status = req.body?.status as RedemptionStatus;
    if (!REDEMPTION_STATUSES.includes(status)) {
      throw new AppError(400, "Statut invalide.", "VALIDATION");
    }

    const redemption = await GiftRedemptionModel.findById(req.params.id);
    if (!redemption) {
      throw new AppError(404, "Échange introuvable.", "NOT_FOUND");
    }

    if (redemption.status === status) {
      const user = await UserModel.findById(redemption.user);
      res.json({
        redemption: toPublicGiftRedemption(redemption, user),
        message: "Statut inchangé.",
      });
      return;
    }

    if (redemption.status === "cancelled") {
      throw new AppError(400, "Cet échange est déjà annulé.", "VALIDATION");
    }

    if (status === "cancelled") {
      if (redemption.status !== "en_cours") {
        throw new AppError(400, "Seul un échange en cours peut être annulé.", "VALIDATION");
      }
      const user = await UserModel.findById(redemption.user);
      if (!user) {
        throw new AppError(404, "Compte introuvable.", "NOT_FOUND");
      }
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const current = await GiftRedemptionModel.findOne({
            _id: redemption._id,
            status: "en_cours",
          }).session(session);
          if (!current) throw new AppError(400, "Seul un échange en cours peut être annulé.", "VALIDATION");
          const currentUser = await UserModel.findById(current.user).session(session);
          if (!currentUser) throw new AppError(404, "Compte introuvable.", "NOT_FOUND");
          current.status = "cancelled";
          await current.save({ session });
          await restoreRedemptionLots({
            userId: current.user,
            allocations: current.lotAllocations,
            session,
          });
          await recordRedemptionRefund({
            userId: current.user,
            giftRedemptionId: current._id,
            pointsCents: Math.round(current.pointsSpent * 100),
            label: `Remboursement ${current.reference} — ${current.giftName}`,
            session,
          });
        });
      } finally {
        await session.endSession();
      }
      const updatedRedemption = await GiftRedemptionModel.findById(redemption._id);
      if (!updatedRedemption) throw new AppError(404, "Échange introuvable.", "NOT_FOUND");
      await recordAdminAction({
        actor: actorFrom(req),
        action: "redemption.cancel",
        targetType: "redemption",
        targetId: redemption._id.toString(),
        summary: `Échange annulé : ${redemption.reference}`,
      });
      res.json({
        redemption: toPublicGiftRedemption(updatedRedemption, user),
        message: "Échange annulé. Les points ont été remboursés.",
      });
      return;
    }

    if (status === "claimed") {
      if (redemption.status !== "en_cours") {
        throw new AppError(400, "Seul un échange en cours peut être marqué comme remis.", "VALIDATION");
      }
      const updatedRedemption = await GiftRedemptionModel.findOneAndUpdate(
        { _id: redemption._id, status: "en_cours" },
        { $set: { status: "claimed" } },
        { new: true },
      );
      if (!updatedRedemption) throw new AppError(400, "Seul un échange en cours peut être marqué comme remis.", "VALIDATION");
      const user = await UserModel.findById(redemption.user);
      await recordAdminAction({
        actor: actorFrom(req),
        action: "redemption.claim",
        targetType: "redemption",
        targetId: redemption._id.toString(),
        summary: `Cadeau remis : ${redemption.reference}`,
      });
      res.json({
        redemption: toPublicGiftRedemption(updatedRedemption, user),
        message: "Cadeau marqué comme remis.",
      });
      return;
    }

    throw new AppError(400, "Transition de statut non autorisée.", "VALIDATION");
  }),
);

export default router;
