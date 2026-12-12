import assert from "node:assert/strict";
import test from "node:test";
import { DISTRIBUTORS } from "../data/distributors";
import { createInvoiceSchema } from "./invoice";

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
