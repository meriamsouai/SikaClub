import assert from "node:assert/strict";
import test from "node:test";
import {
  addRationals,
  calculateWeightedDocument,
  currentTunisDate,
  daysUntilDate,
  getCurrentTier,
  grossPointsCents,
  isInvoiceSubmissionDateAllowed,
  isPointLotActive,
  lotExpiryDate,
  parseTndToCents,
  planFifoAllocations,
  rational,
  rationalToNumber,
  totalPointsCents,
  POINTS_TIERS,
} from "./points";

const products = {
  p36: { rolls: 1, indicativePriceCents: 11_800, coefficientBps: 10_000 },
  p34S: { rolls: 1, indicativePriceCents: 12_000, coefficientBps: 12_000 },
  p34MG: { rolls: 1, indicativePriceCents: 14_900, coefficientBps: 11_500 },
};

test("single-product invoices use the configured coefficient and real billed amount", () => {
  const p36 = calculateWeightedDocument(1_180_000, [products.p36]);
  assert.equal(rationalToNumber(p36.k), 1);
  assert.equal(totalPointsCents(p36.weightedRevenueCents, 1_180_000), 8_260);

  const p34S = calculateWeightedDocument(24_000_000, [products.p34S]);
  assert.equal(rationalToNumber(p34S.k), 1.2);
  assert.equal(rationalToNumber(p34S.weightedRevenueCents) / 100, 288_000);
  assert.equal(totalPointsCents(p34S.weightedRevenueCents, 24_000_000), 441_600);
});

test("mixed basket weights the billed amount by indicative product value", () => {
  const weighted = calculateWeightedDocument(550_000, [
    { rolls: 25, indicativePriceCents: 11_800, coefficientBps: 10_000 },
    { rolls: 18, indicativePriceCents: 14_900, coefficientBps: 11_500 },
  ]);
  assert.ok(Math.abs(rationalToNumber(weighted.k) - 1.07143) < 0.00001);
  assert.ok(Math.abs(rationalToNumber(weighted.weightedRevenueCents) / 100 - 5_892.87) < 0.01);
  assert.equal(totalPointsCents(weighted.weightedRevenueCents, 550_000), 4_125);
});

test("progressive brackets produce the specified cumulative points at every threshold", () => {
  const cumulativePoints = [
    0, 168, 384, 648, 1_116, 1_656, 2_268, 3_408, 4_668, 6_048, 9_108, 12_468,
    16_068, 19_848,
  ];
  assert.equal(POINTS_TIERS.length, cumulativePoints.length);
  for (let index = 0; index < POINTS_TIERS.length; index += 1) {
    const thresholdTnd = POINTS_TIERS[index].thresholdTnd;
    const weightedRevenueCents = BigInt(thresholdTnd) * 100n;
    assert.equal(
      totalPointsCents(rational(weightedRevenueCents), thresholdTnd * 100),
      cumulativePoints[index] * 100,
      `Unexpected total at ${thresholdTnd} TND`,
    );
    assert.equal(getCurrentTier(rational(weightedRevenueCents)).current.name, POINTS_TIERS[index].name);
  }
  assert.equal(totalPointsCents(rational(5_000_000n), 10_000_000), 40_600);
});

test("random configured baskets stay below 3.96% gross and the 4% cap", () => {
  let seed = 0x5eed;
  const random = (max: number) => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed % max;
  };
  for (let index = 0; index < 300; index += 1) {
    const amountCents = 1 + random(100_000_000);
    const basket = Array.from({ length: 1 + random(5) }, () => ({
      rolls: 1 + random(80),
      indicativePriceCents: 1 + random(50_000),
      coefficientBps: 10_000 + random(2_001),
    }));
    const weighted = calculateWeightedDocument(amountCents, basket).weightedRevenueCents;
    const gross = grossPointsCents(weighted);
    assert.ok(gross.numerator * 10_000n <= BigInt(amountCents) * 396n * gross.denominator);
    assert.ok(totalPointsCents(weighted, amountCents) <= Math.floor((amountCents * 4) / 100));
  }
});

test("invoice order cannot change aggregate points", () => {
  const invoices = [
    {
      ...calculateWeightedDocument(1_180_000, [products.p36]),
      billedAmountCents: 1_180_000,
    },
    {
      ...calculateWeightedDocument(2_400_000, [{ ...products.p34S, rolls: 24 }]),
      billedAmountCents: 2_400_000,
    },
    {
      ...calculateWeightedDocument(550_000, [
        { rolls: 25, indicativePriceCents: 11_800, coefficientBps: 10_000 },
        { rolls: 18, indicativePriceCents: 14_900, coefficientBps: 11_500 },
      ]),
      billedAmountCents: 550_000,
    },
  ];
  const orderTotals = (order: number[]) => {
    let weighted = rational(0n);
    let amount = 0;
    let credited = 0;
    for (const index of order) {
      const invoice = invoices[index];
      const nextWeighted = addRationals(weighted, invoice.weightedRevenueCents);
      const nextAmount = amount + invoice.billedAmountCents;
      credited += totalPointsCents(nextWeighted, nextAmount) - totalPointsCents(weighted, amount);
      weighted = nextWeighted;
      amount = nextAmount;
    }
    return { weighted, amount, credited };
  };
  const firstOrder = orderTotals([0, 1, 2]);
  const anotherOrder = orderTotals([2, 0, 1]);
  assert.equal(firstOrder.credited, anotherOrder.credited);
  assert.equal(firstOrder.credited, totalPointsCents(firstOrder.weighted, firstOrder.amount));
});

test("Tunis dates enforce the January 31 deadline and jeton expiry", () => {
  assert.equal(currentTunisDate(new Date("2025-12-31T23:30:00.000Z")), "2026-01-01");
  assert.equal(isInvoiceSubmissionDateAllowed("2025-12-31", "2026-01-31"), true);
  assert.equal(isInvoiceSubmissionDateAllowed("2025-12-31", "2026-02-01"), false);
  assert.equal(isInvoiceSubmissionDateAllowed("2025-02-29", "2025-03-01"), false);
  assert.equal(lotExpiryDate(2025), "2026-12-31");
  assert.equal(isPointLotActive(lotExpiryDate(2025), "2026-12-31"), true);
  assert.equal(isPointLotActive(lotExpiryDate(2025), "2027-01-01"), false);
  assert.equal(daysUntilDate("2026-12-31", "2026-12-30"), 1);
  assert.equal(daysUntilDate("2026-12-31", "2026-12-31"), 0);
  assert.equal(daysUntilDate("2026-12-31", "2027-01-01"), 0);
});

test("FIFO spends the oldest unexpired lots first and rejects insufficient balance", () => {
  const lots = [
    { year: 2024, remainingPointsCents: 2_000 },
    { year: 2025, remainingPointsCents: 3_000 },
  ];
  const allocation = planFifoAllocations(lots, 2_500);
  assert.deepEqual(
    allocation.map(({ lot, pointsCents }) => [lot.year, pointsCents]),
    [[2024, 2_000], [2025, 500]],
  );
  assert.throws(() => planFifoAllocations(lots, 5_001), /insufficient/);
  assert.equal(parseTndToCents("1.234"), null);
});
