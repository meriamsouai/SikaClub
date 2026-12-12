import mongoose from "mongoose";
import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { recordAdminAction } from "../lib/audit";
import {
  addRationals,
  calculateWeightedDocument,
  currentTunisDate,
  isInvoiceSubmissionDateAllowed,
  parseTndToCents,
  rationalToNumber,
  totalPointsCents,
} from "../lib/points";
import { invoiceFilePublicPath, invoiceFileUpload, MAX_INVOICE_FILES } from "../lib/invoiceUpload";
import { getYearlyValidatedAmountCents, getYearlyWeightedRevenue, recordInvoicePoints } from "../lib/pointsLedger";
import {
  sendInvoiceDecisionEmail,
  sendInvoiceSubmittedAdminEmail,
  sendInvoiceSubmittedEmail,
} from "../lib/mail";
import { nextInvoiceReference } from "../models/Counter";
import { InvoiceModel, toAdminInvoice, toPublicInvoice, type InvoiceDocument } from "../models/Invoice";
import { ProductModel, toPublicProduct } from "../models/Product";
import { UserModel } from "../models/User";
import { requireAuth } from "../middleware/auth";
import { requireAdmin } from "../middleware/requireAdmin";
import { AppError } from "../middleware/errorHandler";
import { createInvoiceSchema } from "../validation/invoice";

const router = Router();

function actorFrom(req: { authUser?: { _id: { toString(): string }; email: string; role: string } }) {
  const user = req.authUser!;
  return { id: user._id.toString(), email: user.email, role: user.role };
}

function snapshotForInvoice(
  invoice: InvoiceDocument,
  productsById: Map<string, { indicativePriceCents: number; coefficientBps: number }>,
  billedAmountCents: number,
) {
  const productSnapshots = invoice.products.map((line) => {
    const config = productsById.get(line.product.toString());
    if (!config || config.indicativePriceCents <= 0 || config.coefficientBps > 12_000) {
      throw new AppError(400, `Configuration de calcul invalide pour ${line.productName}.`, "PRODUCT_CONFIG");
    }
    return {
      product: line.product,
      productName: line.productName,
      productReference: line.productReference,
      rolls: line.quantity,
      indicativePriceCents: config.indicativePriceCents,
      coefficientBps: config.coefficientBps,
    };
  });
  const result = calculateWeightedDocument(
    billedAmountCents,
    productSnapshots.map(({ rolls, indicativePriceCents, coefficientBps }) => ({
      rolls,
      indicativePriceCents,
      coefficientBps,
    })),
  );
  return {
    products: productSnapshots,
    kNumerator: result.k.numerator.toString(),
    kDenominator: result.k.denominator.toString(),
    weightedRevenueNumerator: result.weightedRevenueCents.numerator.toString(),
    weightedRevenueDenominator: result.weightedRevenueCents.denominator.toString(),
    k: rationalToNumber(result.k),
    weightedRevenueTnd: rationalToNumber(result.weightedRevenueCents) / 100,
  };
}

router.get(
  "/products",
  requireAuth,
  asyncHandler(async (_req, res) => {
    const products = await ProductModel.find({
      active: true,
      indicativePriceCents: { $gt: 0 },
      coefficientBps: { $gte: 0, $lte: 12_000 },
      rollsPerPalette: { $gt: 0 },
    }).sort({ name: 1 });
    res.json({ products: products.map(toPublicProduct) });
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
    const products = await ProductModel.find({
      _id: { $in: productIds },
      active: true,
      indicativePriceCents: { $gt: 0 },
      coefficientBps: { $gte: 0, $lte: 12_000 },
      rollsPerPalette: { $gt: 0 },
    });
    if (products.length !== new Set(productIds).size) {
      throw new AppError(400, "Un ou plusieurs produits sont indisponibles ou non configurés.", "VALIDATION");
    }

    const productMap = new Map(products.map((product) => [product._id.toString(), product]));
    const lines = parsed.data.lines.map((line) => {
      const product = productMap.get(line.productId)!;
      const quantityRolls =
        line.quantityUnit === "palettes" ? line.quantity * product.rollsPerPalette : line.quantity;
      if (!Number.isSafeInteger(quantityRolls) || quantityRolls < 1) {
        throw new AppError(400, "La quantité convertie en rouleaux est invalide.", "VALIDATION");
      }
      return {
        product: product._id,
        productName: product.name,
        productReference: product.reference,
        distributor: line.distributor,
        quantity: quantityRolls,
      };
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

        const user = await UserModel.findById(invoice.user).session(session);
        if (!user) throw new AppError(404, "Compte introuvable.", "NOT_FOUND");
        const productIds = invoice.products.map((line) => line.product);
        const configuredProducts = await ProductModel.find({ _id: { $in: productIds } }).session(session);
        const configById = new Map(
          configuredProducts.map((product) => [
            product._id.toString(),
            {
              indicativePriceCents: product.indicativePriceCents,
              coefficientBps: product.coefficientBps,
            },
          ]),
        );
        const snapshot = snapshotForInvoice(invoice, configById, billedAmountCents);
        const year = Number(invoice.invoiceDate.slice(0, 4));
        const oldWeightedRevenue = await getYearlyWeightedRevenue(user._id, year, session);
        const oldValidatedAmount = await getYearlyValidatedAmountCents(user._id, year, session);
        const newWeightedRevenue = addRationals(oldWeightedRevenue, {
          numerator: BigInt(snapshot.weightedRevenueNumerator),
          denominator: BigInt(snapshot.weightedRevenueDenominator),
        });
        const previousTotal = totalPointsCents(oldWeightedRevenue, oldValidatedAmount);
        const nextTotal = totalPointsCents(
          newWeightedRevenue,
          oldValidatedAmount + billedAmountCents,
        );
        awardedPoints = Math.max(0, nextTotal - previousTotal) / 100;

        invoice.status = "approved";
        invoice.billedAmountCents = billedAmountCents;
        invoice.set("calculationSnapshot", snapshot);
        invoice.pointsAwarded = awardedPoints;
        invoice.adminNote = typeof req.body?.note === "string" ? req.body.note.trim() : "";
        await invoice.save({ session });

        if (nextTotal > previousTotal) {
          await recordInvoicePoints({
            userId: user._id,
            invoiceId: invoice._id,
            year,
            pointsCents: nextTotal - previousTotal,
            label: invoice.products.map((line) => line.productName).join(", ") || "Facture approuvée",
            session,
          });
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
