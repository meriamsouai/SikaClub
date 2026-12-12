import mongoose from "mongoose";
import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { recordAdminActionInSession } from "../lib/audit";
import { calculateYearlyPoints, currentTunisDate } from "../lib/points";
import {
  clawBackPointsFromLots,
  getYearlyPointInputs,
  refreshCachedPointsBalance,
} from "../lib/pointsLedger";
import { invoiceFilePublicPath, invoiceFileUpload, MAX_INVOICE_FILES } from "../lib/invoiceUpload";
import { nextSequentialReference } from "../models/Counter";
import { AvoirModel, toPublicAvoir } from "../models/Avoir";
import { GiftRedemptionModel } from "../models/GiftRedemption";
import { InvoiceModel, type InvoiceDocument } from "../models/Invoice";
import { PointFollowUpCaseModel } from "../models/PointFollowUpCase";
import { PointsLotModel } from "../models/PointsLot";
import { ProductModel } from "../models/Product";
import { UserModel } from "../models/User";
import { requireAuth } from "../middleware/auth";
import { requireAdmin } from "../middleware/requireAdmin";
import { AppError } from "../middleware/errorHandler";
import { createAvoirSchema } from "../validation/avoir";

const router = Router();

function actorFrom(req: { authUser?: { _id: { toString(): string }; email: string; role: string } }) {
  const user = req.authUser!;
  return { id: user._id.toString(), email: user.email, role: user.role };
}

type AvoirSourceProduct = {
  product: mongoose.Types.ObjectId;
  productName: string;
  productReference: string;
  quantity: number;
} & (
  | {
      quantityUnit: "rouleaux";
      rollsPerPalette: number;
      jetonsPerRollTenths: number;
    }
  | {
      quantityUnit: "seaux";
      pointsPerUnitCents: number;
    }
);

async function sourceProductMap(
  invoice: InvoiceDocument,
  session?: mongoose.ClientSession,
) {
  const missingConfig = invoice.products.filter((line) =>
    line.quantityUnit === "seaux"
    ? line.pointsPerUnitCents == null
    : line.jetonsPerRollTenths == null || line.rollsPerPalette == null,
  );
  const productsQuery = ProductModel.find({
    _id: { $in: missingConfig.map((line) => line.product) },
  }).select("rollsPerPalette jetonsPerRollTenths pointsPerUnitCents");
  if (session) productsQuery.session(session);
  const products = new Map(
    (await productsQuery).map((product) => [
      product._id.toString(),
      {
        rollsPerPalette: product.rollsPerPalette,
        jetonsPerRollTenths: product.jetonsPerRollTenths,
        pointsPerUnitCents: product.pointsPerUnitCents,
      },
    ]),
  );
  const grouped = new Map<string, AvoirSourceProduct>();

  for (const line of invoice.products) {
    const config = products.get(line.product.toString());
    const key = line.product.toString();
    const current = grouped.get(key);
    let sourceProduct: AvoirSourceProduct;
    if (line.quantityUnit === "seaux") {
      const pointsPerUnitCents = line.pointsPerUnitCents ?? config?.pointsPerUnitCents;
      if (typeof pointsPerUnitCents !== "number" || pointsPerUnitCents <= 0 || !Number.isSafeInteger(pointsPerUnitCents)) {
        throw new AppError(400, `Configuration de points invalide pour ${line.productName}.`, "PRODUCT_CONFIG");
      }
      sourceProduct = {
        product: line.product,
        productName: line.productName,
        productReference: line.productReference,
        quantity: line.quantity,
        quantityUnit: "seaux",
        pointsPerUnitCents,
      };
    } else {
      const rollsPerPalette = line.rollsPerPalette ?? config?.rollsPerPalette;
      const jetonsPerRollTenths = line.jetonsPerRollTenths ?? config?.jetonsPerRollTenths;
      if (!rollsPerPalette || !jetonsPerRollTenths) {
        throw new AppError(400, `Configuration de points invalide pour ${line.productName}.`, "PRODUCT_CONFIG");
      }
      sourceProduct = {
        product: line.product,
        productName: line.productName,
        productReference: line.productReference,
        quantity: line.quantity,
        quantityUnit: "rouleaux",
        rollsPerPalette,
        jetonsPerRollTenths,
      };
    }
    if (
      current &&
      (current.quantityUnit !== sourceProduct.quantityUnit ||
        (current.quantityUnit === "seaux" &&
          sourceProduct.quantityUnit === "seaux" &&
          current.pointsPerUnitCents !== sourceProduct.pointsPerUnitCents) ||
        (current.quantityUnit === "rouleaux" &&
          sourceProduct.quantityUnit === "rouleaux" &&
          (current.jetonsPerRollTenths !== sourceProduct.jetonsPerRollTenths ||
            current.rollsPerPalette !== sourceProduct.rollsPerPalette)))
    ) {
      throw new AppError(400, `Configuration historique ambiguë pour ${line.productName}.`, "PRODUCT_CONFIG");
    }
    if (current) {
      current.quantity += line.quantity;
    } else {
      grouped.set(key, sourceProduct);
    }
  }
  return grouped;
}

async function priorAvoirQuantities(
  originalInvoiceId: mongoose.Types.ObjectId,
  status: "pending" | "approved",
  session?: mongoose.ClientSession,
) {
  let query = AvoirModel.find({
    originalInvoice: originalInvoiceId,
    status: status === "pending" ? { $in: ["pending", "approved"] } : "approved",
  }).select("products");
  if (session) query = query.session(session);
  const avoirs = await query;
  const used = new Map<string, number>();
  for (const avoir of avoirs) {
    for (const line of avoir.products) {
      const key = line.product.toString();
      used.set(key, (used.get(key) ?? 0) + line.rolls);
    }
  }
  return used;
}

function requestedAvoirProducts(
  lines: Array<{ productId: string; quantity: number; quantityUnit: "rouleaux" | "palettes" | "seaux" }>,
  sourceProducts: Awaited<ReturnType<typeof sourceProductMap>>,
  used: Map<string, number>,
) {
  const requested = new Map<string, number>();
  for (const line of lines) {
    const source = sourceProducts.get(line.productId);
    if (!source) throw new AppError(400, "Un produit ne figure pas sur la facture d’origine.", "VALIDATION");
    if ((source.quantityUnit === "seaux") !== (line.quantityUnit === "seaux")) {
      throw new AppError(400, `L’unité demandée ne correspond pas à ${source.productName}.`, "VALIDATION");
    }
    const quantity =
      source.quantityUnit === "seaux"
        ? line.quantity
        : line.quantityUnit === "palettes"
          ? line.quantity * source.rollsPerPalette
          : line.quantity;
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      throw new AppError(400, "La quantité demandée est invalide.", "VALIDATION");
    }
    requested.set(line.productId, (requested.get(line.productId) ?? 0) + quantity);
  }

  for (const [productId, quantity] of requested) {
    const source = sourceProducts.get(productId)!;
    if (quantity + (used.get(productId) ?? 0) > source.quantity) {
      throw new AppError(400, `La quantité d’avoir dépasse celle de ${source.productName} sur la facture.`, "VALIDATION");
    }
  }
  return [...requested.entries()].map(([productId, quantity]) => {
    const source = sourceProducts.get(productId)!;
    return {
      product: source.product,
      productName: source.productName,
      productReference: source.productReference,
      rolls: quantity,
      quantityUnit: source.quantityUnit,
      ...(source.quantityUnit === "seaux"
        ? { pointsPerUnitCents: source.pointsPerUnitCents }
        : { jetonsPerRollTenths: source.jetonsPerRollTenths }),
    };
  });
}

router.get(
  "/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const avoirs = await AvoirModel.find({ user: req.authUser!._id }).sort({ createdAt: -1 });
    const invoices = await InvoiceModel.find({ _id: { $in: avoirs.map((avoir) => avoir.originalInvoice) } }).select("reference");
    const invoiceMap = new Map(invoices.map((invoice) => [invoice._id.toString(), invoice]));
    res.json({
      avoirs: avoirs.map((avoir) =>
        toPublicAvoir(avoir, null, invoiceMap.get(avoir.originalInvoice.toString()) ?? null),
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
    const files = req.files;
    if (!Array.isArray(files) || files.length === 0 || files.length > MAX_INVOICE_FILES) {
      throw new AppError(400, "Téléversez entre 1 et 5 justificatifs pour l’avoir.", "VALIDATION");
    }
    const parsed = createAvoirSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, "Certains champs sont invalides.", "VALIDATION");
    const fileUrls = files.map((file) => invoiceFilePublicPath(file.filename));
    const session = await mongoose.startSession();
    let avoirId = "";
    let reference = "";
    try {
      await session.withTransaction(async () => {
        const originalInvoice = await InvoiceModel.findOneAndUpdate(
          {
            _id: parsed.data.originalInvoiceId,
            user: req.authUser!._id,
            status: "approved",
          },
          { $inc: { avoirRevision: 1 } },
          { new: true, session },
        );
        if (!originalInvoice) throw new AppError(404, "Facture d’origine introuvable.", "NOT_FOUND");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(originalInvoice.invoiceDate)) {
          throw new AppError(400, "La date de la facture d’origine est manquante.", "VALIDATION");
        }
        const sourceProducts = await sourceProductMap(originalInvoice, session);
        const used = await priorAvoirQuantities(originalInvoice._id, "pending", session);
        const products = requestedAvoirProducts(parsed.data.lines, sourceProducts, used);
        reference = await nextSequentialReference("AVOIR");
        const [avoir] = await AvoirModel.create(
          [
            {
              user: req.authUser!._id,
              originalInvoice: originalInvoice._id,
              reference,
              products,
              fileUrls,
            },
          ],
          { session },
        );
        avoirId = avoir._id.toString();
      });
    } finally {
      await session.endSession();
    }
    const [avoir, originalInvoice] = await Promise.all([
      AvoirModel.findById(avoirId),
      InvoiceModel.findById(parsed.data.originalInvoiceId).select("reference"),
    ]);
    if (!avoir || !originalInvoice) throw new AppError(404, "Avoir ou facture d’origine introuvable.", "NOT_FOUND");
    res.status(201).json({
      avoir: toPublicAvoir(avoir, null, originalInvoice),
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
    const [users, invoices] = await Promise.all([
      UserModel.find({ _id: { $in: avoirs.map((avoir) => avoir.user) } }),
      InvoiceModel.find({ _id: { $in: avoirs.map((avoir) => avoir.originalInvoice) } }).select("reference"),
    ]);
    const userMap = new Map(users.map((user) => [user._id.toString(), user]));
    const invoiceMap = new Map(invoices.map((invoice) => [invoice._id.toString(), invoice]));
    res.json({
      avoirs: avoirs.map((avoir) =>
        toPublicAvoir(avoir, userMap.get(avoir.user.toString()) ?? null, invoiceMap.get(avoir.originalInvoice.toString()) ?? null),
      ),
    });
  }),
);

router.get(
  "/admin/reviewed",
  requireAuth,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const avoirs = await AvoirModel.find({ status: { $in: ["approved", "rejected"] } })
      .sort({ updatedAt: -1 })
      .limit(300);
    const [users, invoices] = await Promise.all([
      UserModel.find({ _id: { $in: avoirs.map((avoir) => avoir.user) } }),
      InvoiceModel.find({ _id: { $in: avoirs.map((avoir) => avoir.originalInvoice) } }).select("reference"),
    ]);
    const userMap = new Map(users.map((user) => [user._id.toString(), user]));
    const invoiceMap = new Map(invoices.map((invoice) => [invoice._id.toString(), invoice]));
    res.json({
      avoirs: avoirs.map((avoir) =>
        toPublicAvoir(avoir, userMap.get(avoir.user.toString()) ?? null, invoiceMap.get(avoir.originalInvoice.toString()) ?? null),
      ),
    });
  }),
);

router.post(
  "/admin/:id/approve",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const session = await mongoose.startSession();
    let updatedId = "";
    let caseId = "";
    try {
      await session.withTransaction(async () => {
        caseId = "";
        updatedId = "";
        const avoir = await AvoirModel.findById(req.params.id).session(session);
        if (!avoir) throw new AppError(404, "Avoir introuvable.", "NOT_FOUND");
        updatedId = avoir._id.toString();
        if (avoir.status === "approved") return;
        if (avoir.status !== "pending") throw new AppError(400, "Cet avoir n’est pas en attente.", "VALIDATION");

        const originalInvoice = await InvoiceModel.findOneAndUpdate(
          { _id: avoir.originalInvoice, status: "approved" },
          { $inc: { avoirRevision: 1 } },
          { new: true, session },
        );
        if (!originalInvoice) throw new AppError(404, "Facture d’origine introuvable.", "NOT_FOUND");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(originalInvoice.invoiceDate)) {
          throw new AppError(400, "La date de la facture d’origine est manquante.", "VALIDATION");
        }
        const user = await UserModel.findOneAndUpdate(
          { _id: avoir.user },
          { $inc: { pointsRevision: 1 } },
          { new: true, session },
        );
        if (!user) throw new AppError(404, "Compte introuvable.", "NOT_FOUND");
        const sourceProducts = await sourceProductMap(originalInvoice, session);
        const used = await priorAvoirQuantities(originalInvoice._id, "approved", session);
        for (const line of avoir.products) {
          const source = sourceProducts.get(line.product.toString());
          if (!source || (used.get(line.product.toString()) ?? 0) + line.rolls > source.quantity) {
            throw new AppError(400, "Les quantités cumulées des avoirs dépassent la facture d’origine.", "VALIDATION");
          }
        }

        const year = Number(originalInvoice.invoiceDate.slice(0, 4));
        const previousInputs = await getYearlyPointInputs(avoir.user, year, session);
        const previousTotal = calculateYearlyPoints(previousInputs).totalPointsCents;
        const afterInputs = [
          ...previousInputs,
          ...avoir.products.map((line) =>
            line.pointsPerUnitCents != null
              ? { bonusPointsCents: -line.rolls * line.pointsPerUnitCents }
              : {
                  rolls: -line.rolls,
                  jetonsPerRollTenths: line.jetonsPerRollTenths!,
                },
          ),
        ];
        const nextTotal = calculateYearlyPoints(afterInputs).totalPointsCents;
        if (nextTotal > previousTotal) {
          throw new AppError(400, "Cet avoir augmente le total de jetons et ne peut pas être validé.", "VALIDATION");
        }
        const pointsToRemoveCents = previousTotal - nextTotal;

        avoir.status = "approved";
        avoir.adminNote = typeof req.body?.note === "string" ? req.body.note.trim() : "";
        avoir.pointsDeductedCents = pointsToRemoveCents;
        await avoir.save({ session });

        const clawback = await clawBackPointsFromLots({
          userId: avoir.user,
          year,
          avoirId: avoir._id,
          pointsCents: pointsToRemoveCents,
          session,
        });
        if (clawback.shortfallPointsCents > 0) {
          const eligibleLots = await PointsLotModel.find({
            user: avoir.user,
            $or: [{ year }, { expiresOn: { $gte: currentTunisDate() } }],
          }).select("_id earnedPointsCents clawedBackPointsCents remainingPointsCents").session(session);
          const consumedLotIds = new Set(
            eligibleLots
              .filter((lot) => lot.earnedPointsCents - lot.clawedBackPointsCents - lot.remainingPointsCents > 0)
              .map((lot) => lot._id.toString()),
          );
          const redemptions = await GiftRedemptionModel.find({ user: avoir.user }).select("lotAllocations").session(session);
          const affectedRedemptions = redemptions
            .filter(
              (redemption) =>
                redemption.status !== "cancelled" &&
                redemption.lotAllocations.some((allocation) => consumedLotIds.has(allocation.lot.toString())),
            )
            .map((redemption) => redemption._id);
          const [pointCase] = await PointFollowUpCaseModel.create(
            [
              {
                user: avoir.user,
                avoir: avoir._id,
                originalInvoice: originalInvoice._id,
                affectedRedemptions,
                initialShortfallPointsCents: clawback.shortfallPointsCents,
                remainingPointsCents: clawback.shortfallPointsCents,
                status: "open",
                resolutionMethod: "pending",
              },
            ],
            { session },
          );
          caseId = pointCase._id.toString();
          avoir.pointFollowUpCase = pointCase._id;
          await avoir.save({ session });
        }

        await recordAdminActionInSession({
          actor: actorFrom(req),
          action: "avoir.approve",
          targetType: "avoir",
          targetId: avoir._id.toString(),
          summary: `Avoir approuvé : ${avoir.reference} (${pointsToRemoveCents / 100} jetons déduits).`,
          metadata: { pointsToRemoveCents, caseId },
          session,
        });
        if (caseId) {
          await recordAdminActionInSession({
            actor: actorFrom(req),
            action: "point_follow_up.open",
            targetType: "point_follow_up_case",
            targetId: caseId,
            summary: `Dossier de suivi ouvert après l’avoir ${avoir.reference}.`,
            metadata: { avoirId: avoir._id.toString(), shortfallPointsCents: clawback.shortfallPointsCents },
            session,
          });
        }
      });
    } finally {
      await session.endSession();
    }
    const avoir = await AvoirModel.findById(updatedId);
    const [user, originalInvoice] = avoir
      ? await Promise.all([
          UserModel.findById(avoir.user),
          InvoiceModel.findById(avoir.originalInvoice).select("reference"),
        ])
      : [null, null];
    if (!avoir) throw new AppError(404, "Avoir introuvable.", "NOT_FOUND");
    res.json({
      avoir: toPublicAvoir(avoir, user, originalInvoice),
      message: caseId
        ? "Avoir approuvé. Un suivi administrateur a été ouvert car des jetons avaient déjà été utilisés."
        : "Avoir approuvé. Les jetons correspondants ont été déduits.",
    });
  }),
);

router.post(
  "/admin/:id/reject",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
    const session = await mongoose.startSession();
    let updatedId = "";
    try {
      await session.withTransaction(async () => {
        const avoir = await AvoirModel.findOneAndUpdate(
          { _id: req.params.id, status: "pending" },
          { $set: { status: "rejected", adminNote: note } },
          { new: true, session },
        );
        if (!avoir) {
          const existing = await AvoirModel.findById(req.params.id).session(session);
          if (!existing) throw new AppError(404, "Avoir introuvable.", "NOT_FOUND");
          throw new AppError(400, "Cet avoir n’est pas en attente.", "VALIDATION");
        }
        updatedId = avoir._id.toString();
        await recordAdminActionInSession({
          actor: actorFrom(req),
          action: "avoir.reject",
          targetType: "avoir",
          targetId: updatedId,
          summary: `Avoir refusé : ${avoir.reference}.`,
          session,
        });
      });
    } finally {
      await session.endSession();
    }
    const avoir = await AvoirModel.findById(updatedId);
    if (!avoir) throw new AppError(404, "Avoir introuvable.", "NOT_FOUND");
    const [user, originalInvoice] = await Promise.all([
      UserModel.findById(avoir.user),
      InvoiceModel.findById(avoir.originalInvoice).select("reference"),
    ]);
    res.json({ avoir: toPublicAvoir(avoir, user, originalInvoice), message: "Avoir refusé." });
  }),
);

export default router;
