import mongoose from "mongoose";
import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { recordAdminAction, recordAdminActionInSession } from "../lib/audit";
import {
  currentTunisDate,
  isInvoiceSubmissionDateAllowed,
  parseTndToCents,
  pointsDeltaCents,
  type ProductPointsInput,
} from "../lib/points";
import { invoiceFilePublicPath, invoiceFileUpload, MAX_INVOICE_FILES } from "../lib/invoiceUpload";
import {
  getYearlyPointInputs,
  recordInvoicePoints,
} from "../lib/pointsLedger";
import {
  sendInvoiceDecisionEmail,
  sendInvoiceSubmittedAdminEmail,
  sendInvoiceSubmittedEmail,
} from "../lib/mail";
import { nextInvoiceReference } from "../models/Counter";
import { AvoirModel } from "../models/Avoir";
import { InvoiceModel, toAdminInvoice, toPublicInvoice, type InvoiceDocument } from "../models/Invoice";
import { ProductModel, toPublicProduct } from "../models/Product";
import { UserModel } from "../models/User";
import { requireAuth } from "../middleware/auth";
import { requireAdmin } from "../middleware/requireAdmin";
import { AppError } from "../middleware/errorHandler";
import { createInvoiceSchema, pointsPreviewSchema } from "../validation/invoice";

const router = Router();

function actorFrom(req: { authUser?: { _id: { toString(): string }; email: string; role: string } }) {
  const user = req.authUser!;
  return { id: user._id.toString(), email: user.email, role: user.role };
}

function quantityToRolls(quantity: number, unit: "rouleaux" | "palettes", rollsPerPalette: number) {
  const rolls = unit === "palettes" ? quantity * rollsPerPalette : quantity;
  if (!Number.isSafeInteger(rolls) || rolls < 1) {
    throw new AppError(400, "La quantité convertie en rouleaux est invalide.", "VALIDATION");
  }
  return rolls;
}

type InvoiceProductInput = {
  product: mongoose.Types.ObjectId;
  productName: string;
  productReference: string;
  distributor: string;
  quantity: number;
  quantityUnit: "rouleaux" | "seaux";
  rollsPerPalette?: number;
  jetonsPerRollTenths?: number;
  pointsPerUnitCents?: number;
};

function pointsForQuantity(quantity: number, pointsPerUnitCents: number) {
  const pointsCents = quantity * pointsPerUnitCents;
  if (!Number.isSafeInteger(pointsCents) || pointsCents < 1) {
    throw new AppError(400, "La quantité de points Igolflex est invalide.", "VALIDATION");
  }
  return pointsCents;
}

function snapshotPointValues(
  invoice: InvoiceDocument,
  productsById: Map<string, {
    rollsPerPalette?: number | null;
    jetonsPerRollTenths?: number | null;
    pointsPerUnitCents?: number | null;
  }>,
): ProductPointsInput[] {
  return invoice.products.map((line) => {
    const config = productsById.get(line.product.toString());
    const pointsPerUnitCents =
      line.pointsPerUnitCents ??
      (line.quantityUnit === "seaux" ? config?.pointsPerUnitCents : undefined);
    if (pointsPerUnitCents != null) {
      if (
        line.quantityUnit !== "seaux" ||
        typeof pointsPerUnitCents !== "number" ||
        !Number.isSafeInteger(pointsPerUnitCents) ||
        pointsPerUnitCents <= 0
      ) {
        throw new AppError(400, `Configuration de points invalide pour ${line.productName}.`, "PRODUCT_CONFIG");
      }
      line.pointsPerUnitCents = pointsPerUnitCents;
      return { bonusPointsCents: pointsForQuantity(line.quantity, pointsPerUnitCents) };
    }
    const rollsPerPalette = line.rollsPerPalette ?? config?.rollsPerPalette;
    const jetonsPerRollTenths = line.jetonsPerRollTenths ?? config?.jetonsPerRollTenths;
    if (
      !rollsPerPalette ||
      !Number.isSafeInteger(rollsPerPalette) ||
      !jetonsPerRollTenths ||
      !Number.isSafeInteger(jetonsPerRollTenths)
    ) {
      throw new AppError(400, `Configuration de points invalide pour ${line.productName}.`, "PRODUCT_CONFIG");
    }
    line.rollsPerPalette = rollsPerPalette;
    line.jetonsPerRollTenths = jetonsPerRollTenths;
    return { rolls: line.quantity, jetonsPerRollTenths };
  });
}

router.get(
  "/products",
  requireAuth,
  asyncHandler(async (_req, res) => {
    const [products, turboBonusProduct] = await Promise.all([
      ProductModel.find({
        active: true,
        isTurboBonus: { $ne: true },
        jetonsPerRollTenths: { $gt: 0 },
        rollsPerPalette: { $gt: 0 },
      }).sort({ name: 1 }),
      ProductModel.findOne({
        active: true,
        isTurboBonus: true,
        unit: "seaux",
        pointsPerUnitCents: { $gt: 0 },
      }),
    ]);
    res.json({
      products: products.map(toPublicProduct),
      turboBonusProduct: turboBonusProduct ? toPublicProduct(turboBonusProduct) : null,
    });
  }),
);

router.post(
  "/points-preview",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.authUser!.role !== "client") {
      throw new AppError(403, "Seuls les partenaires peuvent prévisualiser leurs jetons.", "FORBIDDEN");
    }
    const parsed = pointsPreviewSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, "Certains champs sont invalides.", "VALIDATION");

    const [pendingInvoice, pendingAvoir] = await Promise.all([
      InvoiceModel.exists({ user: req.authUser!._id, status: "pending" }),
      AvoirModel.exists({ user: req.authUser!._id, status: "pending" }),
    ]);
    if (pendingInvoice || pendingAvoir) {
      res.json({ canEstimate: false });
      return;
    }

    const productIds = parsed.data.lines.map((line) => line.productId);
    const hasTurboBonus = parsed.data.lines.some((line) => line.igolflexQuantity !== undefined);
    const [products, turboBonusProduct] = await Promise.all([
      ProductModel.find({
        _id: { $in: productIds },
        active: true,
        isTurboBonus: { $ne: true },
        jetonsPerRollTenths: { $gt: 0 },
        rollsPerPalette: { $gt: 0 },
      }),
      hasTurboBonus
        ? ProductModel.findOne({
            active: true,
            isTurboBonus: true,
            unit: "seaux",
            pointsPerUnitCents: { $gt: 0 },
          })
        : Promise.resolve(null),
    ]);
    if (products.length !== new Set(productIds).size) {
      throw new AppError(400, "Un ou plusieurs produits sont indisponibles ou non configurés.", "PRODUCT_CONFIG");
    }
    if (hasTurboBonus && !turboBonusProduct) {
      throw new AppError(400, "Le produit Turbo Bonus n’est pas configuré.", "PRODUCT_CONFIG");
    }
    const productMap = new Map(products.map((product) => [product._id.toString(), product]));
    const addedRollInputs: ProductPointsInput[] = [];
    let bonusPointsCents = 0;
    for (const line of parsed.data.lines) {
      const product = productMap.get(line.productId);
      if (!product?.jetonsPerRollTenths || !product.rollsPerPalette) {
        throw new AppError(400, "Configuration de points produit invalide.", "PRODUCT_CONFIG");
      }
      addedRollInputs.push({
        rolls: quantityToRolls(line.quantity, line.quantityUnit, product.rollsPerPalette),
        jetonsPerRollTenths: product.jetonsPerRollTenths,
      });
      if (line.igolflexQuantity !== undefined) {
        const bonusProduct = turboBonusProduct;
        if (!bonusProduct?.pointsPerUnitCents) {
          throw new AppError(400, "Configuration de points Igolflex invalide.", "PRODUCT_CONFIG");
        }
        bonusPointsCents += pointsForQuantity(line.igolflexQuantity, bonusProduct.pointsPerUnitCents);
      }
    }
    const year = Number(currentTunisDate().slice(0, 4));
    const approvedInputs = await getYearlyPointInputs(req.authUser!._id, year);
    const estimatedRollPoints = pointsDeltaCents(approvedInputs, addedRollInputs) / 100;
    const estimatedBonusPoints = bonusPointsCents / 100;
    res.json({
      canEstimate: true,
      estimatedRollPoints,
      estimatedBonusPoints,
      estimatedPoints: estimatedRollPoints + estimatedBonusPoints,
    });
  }),
);

router.get(
  "/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const invoices = await InvoiceModel.find({ user: req.authUser!._id }).sort({ invoiceDate: -1, createdAt: -1 });
    res.json({ invoices: invoices.map((invoice) => toPublicInvoice(invoice)) });
  }),
);

router.post(
  "/",
  requireAuth,
  invoiceFileUpload.array("files", MAX_INVOICE_FILES),
  asyncHandler(async (req, res) => {
    if (req.authUser!.role !== "client") {
      throw new AppError(403, "Seuls les partenaires peuvent soumettre une facture.", "FORBIDDEN");
    }
    const uploaded = req.files;
    if (!Array.isArray(uploaded) || uploaded.length === 0) {
      throw new AppError(400, "Veuillez téléverser au moins un fichier de facture.", "VALIDATION");
    }
    if (uploaded.length > MAX_INVOICE_FILES) {
      throw new AppError(400, `Vous pouvez téléverser au maximum ${MAX_INVOICE_FILES} fichiers.`, "VALIDATION");
    }

    const parsed = createInvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "Certains champs sont invalides.", "VALIDATION");
    }
    const productIds = parsed.data.lines.map((line) => line.productId);
    const hasTurboBonus = parsed.data.lines.some((line) => line.igolflexQuantity !== undefined);
    const [products, turboBonusProduct] = await Promise.all([
      ProductModel.find({
        _id: { $in: productIds },
        active: true,
        isTurboBonus: { $ne: true },
        jetonsPerRollTenths: { $gt: 0 },
        rollsPerPalette: { $gt: 0 },
      }),
      hasTurboBonus
        ? ProductModel.findOne({
            active: true,
            isTurboBonus: true,
            unit: "seaux",
            pointsPerUnitCents: { $gt: 0 },
          })
        : Promise.resolve(null),
    ]);
    if (products.length !== new Set(productIds).size) {
      throw new AppError(400, "Un ou plusieurs produits sont indisponibles ou non configurés.", "VALIDATION");
    }
    if (hasTurboBonus && !turboBonusProduct) {
      throw new AppError(400, "Le produit Turbo Bonus n’est pas configuré.", "PRODUCT_CONFIG");
    }

    const productMap = new Map(products.map((product) => [product._id.toString(), product]));
    const lines = parsed.data.lines.flatMap((line) => {
      const product = productMap.get(line.productId)!;
      if (!product.rollsPerPalette || !product.jetonsPerRollTenths) {
        throw new AppError(400, "Configuration de points produit invalide.", "PRODUCT_CONFIG");
      }
      const invoiceLines: InvoiceProductInput[] = [
        {
          product: product._id,
          productName: product.name,
          productReference: product.reference,
          distributor: line.distributor,
          quantity: quantityToRolls(line.quantity, line.quantityUnit, product.rollsPerPalette),
          quantityUnit: "rouleaux" as const,
          rollsPerPalette: product.rollsPerPalette,
          jetonsPerRollTenths: product.jetonsPerRollTenths,
        },
      ];
      if (line.igolflexQuantity !== undefined && turboBonusProduct) {
        if (!turboBonusProduct.pointsPerUnitCents) {
          throw new AppError(400, "Configuration de points Igolflex invalide.", "PRODUCT_CONFIG");
        }
        invoiceLines.push({
          product: turboBonusProduct._id,
          productName: turboBonusProduct.name,
          productReference: turboBonusProduct.reference,
          distributor: line.distributor,
          quantity: line.igolflexQuantity,
          quantityUnit: "seaux",
          pointsPerUnitCents: turboBonusProduct.pointsPerUnitCents,
        });
      }
      return invoiceLines;
    });

    const distributors = [...new Set(lines.map((line) => line.distributor))];
    const fileUrls = uploaded.map((file) => invoiceFilePublicPath(file.filename));
    const reference = await nextInvoiceReference();
    const invoice = await InvoiceModel.create({
      user: req.authUser!._id,
      distributor: distributors.join(" · "),
      invoiceDate: parsed.data.invoiceDate ?? "",
      products: lines,
      fileUrl: fileUrls[0],
      fileUrls,
      status: "pending",
      pointsAwarded: 0,
      reference,
    });

    const admins = await UserModel.find({ role: { $in: ["admin", "super_admin"] } }).select("email");
    try {
      await Promise.all([
        sendInvoiceSubmittedAdminEmail({
          to: admins.map((admin) => admin.email),
          firstName: req.authUser!.firstName,
          surname: req.authUser!.surname,
          reference: invoice.reference,
          submittedAt: invoice.createdAt,
        }),
        sendInvoiceSubmittedEmail({
          to: req.authUser!.email,
          firstName: req.authUser!.firstName,
          reference: invoice.reference,
          submittedAt: invoice.createdAt,
        }),
      ]);
    } catch (error) {
      console.error("SMTP invoice submission notification failed:", error);
      throw new AppError(
        502,
        "La facture a été enregistrée, mais l’envoi des notifications a échoué.",
        "SMTP_FAILED",
      );
    }

    res.status(201).json({
      invoice: toPublicInvoice(invoice),
      message: "Votre facture a été enregistrée et sera examinée par un administrateur.",
    });
  }),
);

router.get(
  "/admin/pending",
  requireAuth,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const invoices = await InvoiceModel.find({ status: "pending" }).sort({ createdAt: 1 });
    const userIds = invoices.map((invoice) => invoice.user);
    const users = await UserModel.find({ _id: { $in: userIds } });
    const userMap = new Map(users.map((user) => [user._id.toString(), user]));
    res.json({
      invoices: invoices.map((invoice) =>
        toAdminInvoice(invoice, userMap.get(invoice.user.toString()) ?? null),
      ),
    });
  }),
);

router.get(
  "/admin/reviewed",
  requireAuth,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const invoices = await InvoiceModel.find({ status: { $in: ["approved", "rejected"] } })
      .sort({ updatedAt: -1 })
      .limit(300);
    const userIds = invoices.map((invoice) => invoice.user);
    const users = await UserModel.find({ _id: { $in: userIds } });
    const userMap = new Map(users.map((user) => [user._id.toString(), user]));
    res.json({
      invoices: invoices.map((invoice) =>
        toAdminInvoice(invoice, userMap.get(invoice.user.toString()) ?? null),
      ),
    });
  }),
);

router.post(
  "/admin/:id/approve",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const billedAmountCents = typeof req.body?.billedAmountTnd === "string"
      ? parseTndToCents(req.body.billedAmountTnd)
      : null;
    if (billedAmountCents === null || billedAmountCents <= 0) {
      throw new AppError(400, "Saisissez un montant HT valide.", "VALIDATION");
    }

    const session = await mongoose.startSession();
    let approvedInvoiceId = "";
    let userId = "";
    let alreadyApproved = false;
    let awardedPoints = 0;
    try {
      await session.withTransaction(async () => {
        const invoice = await InvoiceModel.findById(req.params.id).session(session);
        if (!invoice) throw new AppError(404, "Facture introuvable.", "NOT_FOUND");
        approvedInvoiceId = invoice._id.toString();
        userId = invoice.user.toString();
        if (invoice.status === "approved") {
          alreadyApproved = true;
          awardedPoints = invoice.pointsAwarded;
          return;
        }
        if (invoice.status !== "pending") {
          throw new AppError(400, "Cette facture n’est pas en attente.", "VALIDATION");
        }
        const invoiceDate =
          typeof req.body?.invoiceDate === "string" && req.body.invoiceDate.trim()
            ? req.body.invoiceDate.trim()
            : invoice.invoiceDate ?? "";
        if (!isInvoiceSubmissionDateAllowed(invoiceDate, currentTunisDate(invoice.createdAt))) {
          throw new AppError(
            400,
            "La date de facture est invalide ou le délai de soumission de cette année est dépassé.",
            "INVOICE_DEADLINE",
          );
        }
        invoice.invoiceDate = invoiceDate;

        const user = await UserModel.findOneAndUpdate(
          { _id: invoice.user },
          { $inc: { pointsRevision: 1 } },
          { new: true, session },
        );
        if (!user) throw new AppError(404, "Compte introuvable.", "NOT_FOUND");
        const productIds = invoice.products.map((line) => line.product);
        const configuredProducts = await ProductModel.find({ _id: { $in: productIds } }).session(session);
        const configById = new Map(configuredProducts.map((product) => [product._id.toString(), product]));
        const invoiceInputs = snapshotPointValues(invoice, configById);
        const year = Number(invoice.invoiceDate.slice(0, 4));
        const previousInputs = await getYearlyPointInputs(user._id, year, session);
        const awardedPointsCents = pointsDeltaCents(previousInputs, invoiceInputs);
        awardedPoints = awardedPointsCents / 100;

        invoice.status = "approved";
        invoice.billedAmountCents = billedAmountCents;
        invoice.pointsAwarded = awardedPoints;
        invoice.adminNote = typeof req.body?.note === "string" ? req.body.note.trim() : "";
        await invoice.save({ session });

        if (awardedPointsCents > 0) {
          const pointRecord = await recordInvoicePoints({
            userId: user._id,
            invoiceId: invoice._id,
            year,
            pointsCents: awardedPointsCents,
            label: invoice.products.map((line) => line.productName).join(", ") || "Facture approuvée",
            session,
          });
          for (const deduction of pointRecord.caseDeductions) {
            await recordAdminActionInSession({
              actor: actorFrom(req),
              action: "point_follow_up.auto_deduct",
              targetType: "point_follow_up_case",
              targetId: deduction.caseId,
              summary: `Déduction automatique de ${deduction.pointsCents / 100} jetons sur les gains d’une facture.`,
              metadata: { invoiceId: invoice._id.toString(), pointsCents: deduction.pointsCents },
              session,
            });
          }
        }
      });
    } finally {
      await session.endSession();
    }

    const invoice = await InvoiceModel.findById(approvedInvoiceId);
    const user = await UserModel.findById(userId);
    if (!invoice || !user) throw new AppError(404, "Facture ou compte introuvable.", "NOT_FOUND");

    if (!alreadyApproved) {
      try {
        await sendInvoiceDecisionEmail({
          to: user.email,
          firstName: user.firstName,
          reference: invoice.reference,
          status: "approved",
          pointsAwarded: invoice.pointsAwarded,
        });
      } catch (error) {
        console.error("SMTP invoice approval notification failed:", error);
        throw new AppError(
          502,
          "La facture a été approuvée, mais l’e-mail de notification n’a pas pu être envoyé.",
          "SMTP_FAILED",
        );
      }

      await recordAdminAction({
        actor: actorFrom(req),
        action: "invoice.approve",
        targetType: "invoice",
        targetId: invoice._id.toString(),
        summary: `Facture approuvée (${invoice.pointsAwarded} jetons) — ${user.email}`,
      });
    }

    res.json({
      invoice: toAdminInvoice(invoice, user),
      message: alreadyApproved
        ? "Cette facture avait déjà été approuvée."
        : "Facture approuvée. Les jetons ont été crédités.",
    });
  }),
);

router.post(
  "/admin/:id/reject",
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
    const invoice = await InvoiceModel.findOneAndUpdate(
      { _id: req.params.id, status: "pending" },
      { $set: { status: "rejected", pointsAwarded: 0, adminNote: note } },
      { new: true },
    );
    if (!invoice) {
      const existing = await InvoiceModel.findById(req.params.id);
      if (!existing) throw new AppError(404, "Facture introuvable.", "NOT_FOUND");
      throw new AppError(400, "Cette facture n’est pas en attente.", "VALIDATION");
    }

    const user = await UserModel.findById(invoice.user);
    if (user) {
      try {
        await sendInvoiceDecisionEmail({
          to: user.email,
          firstName: user.firstName,
          reference: invoice.reference,
          status: "rejected",
          pointsAwarded: 0,
        });
      } catch (error) {
        console.error("SMTP invoice rejection notification failed:", error);
        throw new AppError(502, "La facture a été refusée, mais l’e-mail de notification n’a pas pu être envoyé.", "SMTP_FAILED");
      }
    }

    await recordAdminAction({
      actor: actorFrom(req),
      action: "invoice.reject",
      targetType: "invoice",
      targetId: invoice._id.toString(),
      summary: `Facture refusée — ${user?.email ?? invoice.user.toString()}`,
    });

    res.json({
      invoice: toAdminInvoice(invoice, user),
      message: "Facture refusée.",
    });
  }),
);

export default router;
