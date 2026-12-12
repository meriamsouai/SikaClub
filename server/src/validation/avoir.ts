import { z } from "zod";

const avoirLineSchema = z.object({
  productId: z.string().trim().min(1),
  quantity: z.coerce.number().int().min(1),
  quantityUnit: z.enum(["rouleaux", "palettes", "seaux"]),
});

export const createAvoirSchema = z.object({
  originalInvoiceId: z.string().trim().min(1),
  lines: z
    .string()
    .transform((value, ctx) => {
      try {
        return JSON.parse(value) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "Lignes d’avoir invalides." });
        return z.NEVER;
      }
    })
    .pipe(z.array(avoirLineSchema).min(1, "Ajoutez au moins un produit à l’avoir.")),
});

export const resolvePointFollowUpCaseSchema = z.object({
  resolution: z.enum(["deduct", "outside", "waived"]),
  reason: z.string().trim().max(1000).optional().default(""),
}).superRefine((value, ctx) => {
  if (value.resolution === "waived" && value.reason.length === 0) {
    ctx.addIssue({ code: "custom", message: "Un motif est obligatoire pour annuler le reliquat." });
  }
});
