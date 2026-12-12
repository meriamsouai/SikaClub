import assert from "node:assert/strict";
import test from "node:test";
import { createAvoirSchema } from "./avoir";

test("credit-note submission accepts Igolflex quantities in seaux", () => {
  const parsed = createAvoirSchema.safeParse({
    originalInvoiceId: "invoice-id",
    lines: JSON.stringify([{ productId: "igolflex-id", quantity: 2, quantityUnit: "seaux" }]),
  });
  assert.equal(parsed.success, true);
});
