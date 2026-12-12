import mongoose from "mongoose";
import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler";
import { recordAdminAction } from "../lib/audit";
import { calculateWeightedDocument, currentTunisDate, parseTndToCents, totalPointsCents } from "../lib/points";
import { invoiceFilePublicPath, invoiceFileUpload, MAX_INVOICE_FILES } from "../lib/invoiceUpload";
import {
  getYearlyValidatedAmountCents,
  getYearlyWeightedRevenue,
  recordAvoirAdjustment,
  removeUnspentFromLots,
} from "../lib/pointsLedger";
import { nextAvoirReference } from "../models/Counter";
import { AvoirModel, toAdminAvoir, toPublicAvoir } from "../models/Avoir";
import { GiftRedemptionModel } from "../models/GiftRedemption";
import { InvoiceModel } from "../models/Invoice";
import { PointFollowUpCaseModel } from "../models/PointFollowUpCase";
import { UserModel } from "../models/User";
import { requireAuth } from "../middleware/auth";
import { requireAdmin } from "../middleware/requireAdmin";
import { AppError } from "../middleware/errorHandler";

const router = Router();

const approvalSchema = z.object({
  creditedAmountTnd: z.string().trim().min(1),
  lines: z.array(
    z.object({
      productId: z.string().trim().min(1),
      quantityRolls: z.coerce.number().int().min(1),
    }),
  ).min(1),
  note: z.string().trim().max(1000).optional().default(""),
});

function actorFrom(req: { authUser?: { _id: { toString(): string }; email: string; role: string } }) {
  const user = req.authUser!;
  return { id: user._id.toString(), email: user.email, role: user.role };
}

router.get(
  "/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const avoirs = await AvoirModel.find({ user: req.authUser!._id }).sort({ createdAt: -1 });
    const originalIds = avoirs.map((avoir) => avoir.originalInvoice);
    const originals = await InvoiceModel.find({ _id: { $in: originalIds } }).select("reference");
    const referenceById = new Map(originals.map((invoice) => [invoice._id.toString(), invoice]));
    res.json({
      avoirs: avoirs
        .filter((avoir) => referenceById.has(avoir.originalInvoice.toString()))
        .map((avoir) =>
          toPublicAvoir(avoir, referenceById.get(avoir.originalInvoice.toString())!),
        ),
    });
  }),
);

router.post(
  "/",
  requireAuth,
  invoiceFileUpload.array("files", MAX_INVOICE_FILES),
  asyncHandler(async (req, res) => {
    if (req.authUser!.role !== "client") {
      throw new AppError(403, "Seuls les partenaires peuvent soumettre un avoir.", "FORBIDDEN");
    }
    const uploaded = req.files;
    if (!Array.isArray(uploaded) || uploaded.length === 0 || uploaded.length > MAX_INVOICE_FILES) {
      throw new AppError(400, "Veuillez téléverser entre 1 et 5 fichiers pour l’avoir.", "VALIDATION");
    }
    const originalInvoiceId =
      typeof req.body?.originalInvoiceId === "string" ? req.body.originalInvoiceId : "";
    if (!mongoose.isValidObjectId(originalInvoiceId)) {
      throw new AppError(400, "Facture d’origine invalide.", "VALIDATION");
    }
    const originalInvoice = await InvoiceModel.findOne({
      _id: originalInvoiceId,
      user: req.authUser!._id,
      status: "approved",
    });
    if (!originalInvoice) {
      throw new AppError(404, "Facture approuvée introuvable.", "NOT_FOUND");
    }
    const year = Number(originalInvoice.invoiceDate.slice(0, 4));
    if (currentTunisDate() > `${year + 1}-01-31`) {
      throw new AppError(400, "Le délai de soumission de l’avoir est dépassé.", "INVOICE_DEADLINE");
    }
    const fileUrls = uploaded.map((file) => invoiceFilePublicPath(file.filename));
    const avoir = await AvoirModel.create({
      user: req.authUser!._id,
      originalInvoice: originalInvoice._id,
      reference: await nextAvoirReference(),
      fileUrls,
      status: "pending",
      lines: [],
    });
    res.status(201).json({
      avoir: toPublicAvoir(avoir, originalInvoice),
      message: "Votre avoir a été enregistré et sera examiné par un administrateur.",
    });
  }),
);

router.get(
  "/admin/pending",
  requireAuth,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const avoirs = await AvoirModel.find({ status: "pending" }).sort({ createdAt: 1 });
    const invoiceIds = avoirs.map((avoir) => avoir.originalInvoice);
    const userIds = avoirs.map((avoir) => avoir.user);
    const [invoices, users] = await Promise.all([
      InvoiceModel.find({ _id: { $in: invoiceIds } }).select("reference billedAmountCents products"),
      UserModel.find({ _id: { $in: userIds } }).select("firstName surname companyName"),
    ]);
    const invoiceMap = new Map(invoices.map((invoice) => [invoice._id.toString(), invoice]));
    const userMap = new Map(users.map((user) => [user._id.toString(), user]));
    res.json({
      avoirs: avoirs
        .filter((avoir) => invoiceMap.has(avoir.originalInvoice.toString()))
        .map((avoir) =>
          toAdminAvoir(
            avoir,
            invoiceMap.get(avoir.originalInvoice.toString())!,
            userMap.get(avoir.user.toString()) ?? null,
          ),
        ),
    });
  }),
);

router.post(
  "/admin/:id/approve",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const parsed = approvalSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, "Les informations de validation sont invalides.", "VALIDATION");
    const creditedAmountCents = parseTndToCents(parsed.data.creditedAmountTnd);
    if (creditedAmountCents === null || creditedAmountCents <= 0) {
      throw new AppError(400, "Le montant de l’avoir est invalide.", "VALIDATION");
    }

    const session = await mongoose.startSession();
    let avoirId = "";
    let approvedNow = false;
    let caseId = "";
    try {
      await session.withTransaction(async () => {
        const avoir = await AvoirModel.findById(req.params.id).session(session);
        if (!avoir) throw new AppError(404, "Avoir introuvable.", "NOT_FOUND");
        avoirId = avoir._id.toString();
        if (avoir.status === "approved") return;
        if (avoir.status !== "pending") throw new AppError(400, "Cet avoir n’est pas en attente.", "VALIDATION");

        const originalInvoice = await InvoiceModel.findById(avoir.originalInvoice).session(session);
        if (!originalInvoice || originalInvoice.status !== "approved" || !originalInvoice.calculationSnapshot) {
          throw new AppError(400, "La facture d’origine ne peut pas être ajustée.", "VALIDATION");
        }
        const approvedAvoirs = await AvoirModel.find({
          originalInvoice: originalInvoice._id,
          status: "approved",
        }).session(session);
        const usedAmount = approvedAvoirs.reduce(
          (sum, previous) => sum + (previous.creditedAmountCents ?? 0),
          0,
        );
        if (usedAmount + creditedAmountCents > (originalInvoice.billedAmountCents ?? 0)) {
          throw new AppError(400, "Le montant total des avoirs ne peut pas dépasser la facture d’origine.", "VALIDATION");
        }

        const requestedByProduct = new Map<string, number>();
        for (const line of parsed.data.lines) {
          requestedByProduct.set(
            line.productId,
            (requestedByProduct.get(line.productId) ?? 0) + line.quantityRolls,
          );
        }
        const originalQuantities = new Map<string, number>();
        for (const line of originalInvoice.products) {
          const productId = line.product.toString();
          originalQuantities.set(productId, (originalQuantities.get(productId) ?? 0) + line.quantity);
        }
        const alreadyCredited = new Map<string, number>();
        for (const previous of approvedAvoirs) {
          for (const line of previous.lines) {
            const productId = line.product.toString();
            alreadyCredited.set(
              productId,
              (alreadyCredited.get(productId) ?? 0) + line.quantityRolls,
            );
          }
        }
        const snapshotByProduct = new Map(
          originalInvoice.calculationSnapshot.products.map((product) => [
            product.product.toString(),
            product,
          ]),
        );
        const avoirLines = [...requestedByProduct.entries()].map(([productId, quantityRolls]) => {
          const originalQuantity = originalQuantities.get(productId) ?? 0;
          if (originalQuantity - (alreadyCredited.get(productId) ?? 0) < quantityRolls) {
            throw new AppError(400, "Les quantités de l’avoir dépassent celles de la facture d’origine.", "VALIDATION");
          }
          const snapshot = snapshotByProduct.get(productId);
          if (!snapshot) throw new AppError(400, "Produit absent de la facture d’origine.", "VALIDATION");
          return {
            product: snapshot.product,
            productName: snapshot.productName,
            productReference: snapshot.productReference,
            quantityRolls,
          };
        });

        const weighted = calculateWeightedDocument(
          creditedAmountCents,
          avoirLines.map((line) => {
            const snapshot = snapshotByProduct.get(line.product.toString())!;
            return {
              rolls: line.quantityRolls,
              indicativePriceCents: snapshot.indicativePriceCents,
              coefficientBps: snapshot.coefficientBps,
            };
          }),
        );
        const year = Number(originalInvoice.invoiceDate.slice(0, 4));
        const oldWeighted = await getYearlyWeightedRevenue(avoir.user, year, session);
        const oldAmount = await getYearlyValidatedAmountCents(avoir.user, year, session);
        const nextWeighted = {
          numerator:
            oldWeighted.numerator * weighted.weightedRevenueCents.denominator -
            weighted.weightedRevenueCents.numerator * oldWeighted.denominator,
          denominator: oldWeighted.denominator * weighted.weightedRevenueCents.denominator,
        };
        const previousTotal = totalPointsCents(oldWeighted, oldAmount);
        const nextTotal = totalPointsCents(
          nextWeighted,
          oldAmount - creditedAmountCents,
        );
        const adjustmentCents = nextTotal - previousTotal;
        if (adjustmentCents > 0) {
          throw new AppError(500, "Un avoir ne peut pas augmenter les jetons.", "POINTS_CALCULATION");
        }

        avoir.status = "approved";
        avoir.set("lines", avoirLines);
        avoir.creditedAmountCents = creditedAmountCents;
        avoir.pointsAdjustmentCents = adjustmentCents;
        avoir.weightedRevenueNumerator = weighted.weightedRevenueCents.numerator.toString();
        avoir.weightedRevenueDenominator = weighted.weightedRevenueCents.denominator.toString();
        avoir.adminNote = parsed.data.note;
        await avoir.save({ session });

        originalInvoice.avoirRevision += 1;
        await originalInvoice.save({ session });

        const result = await removeUnspentFromLots({
          userId: avoir.user,
          year,
          pointsCents: Math.abs(adjustmentCents),
          session,
        });
        await recordAvoirAdjustment({
          userId: avoir.user,
          avoirId: avoir._id,
          year,
          pointsAdjustmentCents: adjustmentCents,
          label: `Avoir ${avoir.reference}`,
          session,
        });
        const missingCents = Math.abs(adjustmentCents) - result.removedCents;
        if (missingCents > 0) {
          const redemptions = result.spentLotIds.length
            ? await GiftRedemptionModel.find({
                user: avoir.user,
                status: { $ne: "cancelled" },
                "lotAllocations.lot": { $in: result.spentLotIds },
              })
                .select("_id")
                .session(session)
            : [];
          const [followUp] = await PointFollowUpCaseModel.create(
            [
              {
                user: avoir.user,
                avoir: avoir._id,
                originalInvoice: originalInvoice._id,
                redemptions: redemptions.map((redemption) => redemption._id),
                missingPointsCents: missingCents,
                status: "open",
                deductionRemainingCents: 0,
              },
            ],
            { session },
          );
          caseId = followUp._id.toString();
        }
        approvedNow = true;
      });
    } finally {
      await session.endSession();
    }

    const avoir = await AvoirModel.findById(avoirId);
    const originalInvoice = avoir
      ? await InvoiceModel.findById(avoir.originalInvoice).select("reference billedAmountCents products")
      : null;
    const user = avoir ? await UserModel.findById(avoir.user) : null;
    if (!avoir || !originalInvoice) throw new AppError(404, "Avoir ou facture d’origine introuvable.", "NOT_FOUND");
    if (approvedNow) {
      await recordAdminAction({
        actor: actorFrom(req),
        action: "avoir.approve",
        targetType: "avoir",
        targetId: avoir._id.toString(),
        summary: `Avoir validé (${avoir.pointsAdjustmentCents / 100} jetons)`,
        metadata: caseId ? { followUpCaseId: caseId } : {},
      });
    }
    res.json({
      avoir: toAdminAvoir(avoir, originalInvoice, user),
      message: approvedNow ? "Avoir validé." : "Cet avoir avait déjà été validé.",
    });
  }),
);

router.post(
  "/admin/:id/reject",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
    const avoir = await AvoirModel.findOneAndUpdate(
      { _id: req.params.id, status: "pending" },
      { $set: { status: "rejected", adminNote: note } },
      { new: true },
    );
    if (!avoir) {
      const existing = await AvoirModel.findById(req.params.id);
      if (!existing) throw new AppError(404, "Avoir introuvable.", "NOT_FOUND");
      throw new AppError(400, "Cet avoir n’est pas en attente.", "VALIDATION");
    }
    const originalInvoice = await InvoiceModel.findById(avoir.originalInvoice).select(
      "reference billedAmountCents products",
    );
    const user = await UserModel.findById(avoir.user);
    if (!originalInvoice) throw new AppError(404, "Facture d’origine introuvable.", "NOT_FOUND");
    await recordAdminAction({
      actor: actorFrom(req),
      action: "avoir.reject",
      targetType: "avoir",
      targetId: avoir._id.toString(),
      summary: `Avoir refusé (${avoir.reference})`,
    });
    res.json({
      avoir: toAdminAvoir(avoir, originalInvoice, user),
      message: "Avoir refusé.",
    });
  }),
);

export default router;
