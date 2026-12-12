import assert from "node:assert/strict";
import test from "node:test";
import { DISTRIBUTORS } from "../data/distributors";
import { createInvoiceSchema, pointsPreviewSchema } from "./invoice";

const lines = JSON.stringify([
  {
    productId: "product-id",
    distributor: DISTRIBUTORS[0],
    quantity: 1,
    quantityUnit: "rouleaux",
  },
]);

test("invoice submission accepts a missing date for admin review", () => {
  assert.equal(createInvoiceSchema.safeParse({ lines }).success, true);
});

test("invoice submission rejects a malformed optional date", () => {
  assert.equal(createInvoiceSchema.safeParse({ invoiceDate: "2026-2-3", lines }).success, false);
});

test("points preview accepts product quantities without an invoice distributor", () => {
  assert.equal(
    pointsPreviewSchema.safeParse({
      lines: [{ productId: "product-id", quantity: 1, quantityUnit: "rouleaux" }],
    }).success,
    true,
  );
});

test("invoice and points preview accept an Igolflex quantity with its unit", () => {
  const line = {
    productId: "product-id",
    quantity: 1,
    quantityUnit: "rouleaux",
    igolflexQuantity: 2,
    igolflexQuantityUnit: "palettes",
  };
  assert.equal(
    pointsPreviewSchema.safeParse({ lines: [line] }).success,
    true,
  );
  assert.equal(
    createInvoiceSchema.safeParse({
      lines: JSON.stringify([{ ...line, distributor: DISTRIBUTORS[0] }]),
    }).success,
    true,
  );
});

test("invoice and points preview reject an Igolflex quantity without its unit", () => {
  const line = {
    productId: "product-id",
    quantity: 1,
    quantityUnit: "rouleaux",
    igolflexQuantity: 2,
  };
  assert.equal(pointsPreviewSchema.safeParse({ lines: [line] }).success, false);
  assert.equal(
    createInvoiceSchema.safeParse({
      lines: JSON.stringify([{ ...line, distributor: DISTRIBUTORS[0] }]),
    }).success,
    false,
  );
});
