import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateYearlyPoints,
  currentTunisDate,
  daysUntilDate,
  getCurrentTier,
  isInvoiceSubmissionDateAllowed,
  isPointLotActive,
  lotExpiryDate,
  parseTndToCents,
  planFifoAllocations,
  planPartialFifoDeductions,
  planPointCaseDeductions,
  pointsDeltaCents,
  POINTS_TIERS,
} from "./points";

const p36 = { rolls: 1, jetonsPerRollTenths: 8 };
const p34S = { rolls: 1, jetonsPerRollTenths: 10 };
const p34M = { rolls: 1, jetonsPerRollTenths: 12 };

test("calculates the example invoice points with exact decimal rounding", () => {
  const first = Array.from({ length: 190 }, () => p36);
  const second = Array.from({ length: 30 }, () => p34S);
  assert.equal(calculateYearlyPoints(first).totalPointsCents, 15_200);
  assert.equal(pointsDeltaCents(first, second), 3_662);
  assert.equal(calculateYearlyPoints([...first, ...second]).totalPointsCents, 18_862);
  assert.equal(calculateYearlyPoints(Array.from({ length: 10_000 }, () => p34S)).totalPointsCents, 5_478_000);
});

test("invoice order produces the same annual total and each invoice receives its cumulative delta", () => {
  const p36Rolls = Array.from({ length: 190 }, () => p36);
  const p34SRolls = Array.from({ length: 30 }, () => p34S);
  assert.equal(pointsDeltaCents([], p34SRolls), 3_000);
  assert.equal(pointsDeltaCents(p34SRolls, p36Rolls), 15_862);
  assert.equal(calculateYearlyPoints([...p34SRolls, ...p36Rolls]).totalPointsCents, 18_862);
});

test("Igolflex awards one point per seau without increasing the roll tier count", () => {
  const result = calculateYearlyPoints([{ bonusPointsCents: 300 }]);
  assert.equal(result.totalPointsCents, 300);
  assert.equal(result.rolls, 0);
  assert.equal(pointsDeltaCents([], [{ bonusPointsCents: 100 }]), 100);
  assert.equal(
    calculateYearlyPoints([{ bonusPointsCents: 300 }, { bonusPointsCents: -100 }]).totalPointsCents,
    200,
  );
});

test("tier boundary multiplier sums match the specification", () => {
  const boundaries = [
    [200, 200],
    [400, 480],
    [600, 840],
    [900, 1_500],
    [1_200, 2_280],
    [1_500, 3_180],
    [2_000, 4_880],
    [2_500, 6_780],
    [3_000, 8_980],
    [4_000, 13_980],
    [5_000, 19_580],
    [6_000, 25_780],
    [7_000, 32_580],
  ] as const;
  assert.equal(POINTS_TIERS.length, 14);
  for (const [rolls, expectedMultiplierSum] of boundaries) {
    assert.equal(
      Number(calculateYearlyPoints(Array.from({ length: rolls }, () => p34S)).multiplierSumTenths / 10n),
      expectedMultiplierSum,
      `Unexpected S at ${rolls} rolls`,
    );
    assert.equal(calculateYearlyPoints(Array.from({ length: rolls }, () => p34S)).totalPointsCents, expectedMultiplierSum * 100);
  }
  assert.equal(calculateYearlyPoints(Array.from({ length: 10_000 }, () => p34S)).totalPointsCents, 5_478_000);
});

test("tier summary reports exact rolls until the next threshold", () => {
  assert.equal(getCurrentTier(0).current.name, "Fer");
  assert.equal(getCurrentTier(0).rollsRemaining, 201);
  assert.equal(getCurrentTier(200).rollsRemaining, 1);
  assert.equal(getCurrentTier(201).current.name, "Bronze");
  assert.equal(getCurrentTier(201).rollsRemaining, 200);
  assert.equal(getCurrentTier(7_001).current.name, "Légende");
  assert.equal(getCurrentTier(7_001).rollsRemaining, null);
});

test("adding rolls cannot lower total points and a full avoir restores the prior total", () => {
  const approved = [
    { rolls: 250, jetonsPerRollTenths: 8 },
    { rolls: 180, jetonsPerRollTenths: 12 },
  ];
  const before = calculateYearlyPoints(approved).totalPointsCents;
  const newPurchase = { rolls: 80, jetonsPerRollTenths: 10 };
  const withPurchase = [...approved, newPurchase];
  const afterPurchase = calculateYearlyPoints(withPurchase).totalPointsCents;
  assert.ok(afterPurchase >= before);
  assert.equal(calculateYearlyPoints(withPurchase).totalPointsCents, afterPurchase);
  const afterFullAvoir = calculateYearlyPoints([...withPurchase, { ...newPurchase, rolls: -newPurchase.rolls }]);
  assert.equal(afterFullAvoir.totalPointsCents, before);
  const allReturned = calculateYearlyPoints([
    ...withPurchase,
    ...withPurchase.map((product) => ({ ...product, rolls: -product.rolls })),
  ]);
  assert.equal(allReturned.totalPointsCents, 0);
  assert.equal(allReturned.rolls, 0);
});

test("Tunis dates enforce the January deadline and lot expiry; FIFO spends oldest first", () => {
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

  const lots = [
    { year: 2024, remainingPointsCents: 2_000 },
    { year: 2025, remainingPointsCents: 3_000 },
  ];
  assert.deepEqual(
    planFifoAllocations(lots, 2_500).map(({ lot, pointsCents }) => [lot.year, pointsCents]),
    [[2024, 2_000], [2025, 500]],
  );
  assert.throws(() => planFifoAllocations(lots, 5_001), /insufficient/);
  assert.equal(parseTndToCents("1.234"), null);
  assert.equal(calculateYearlyPoints([p34M]).totalPointsCents, 120);
});

test("Avoir shortfalls never create negative balances and future earnings resolve cases oldest first", () => {
  const lots = [
    { year: 2025, remainingPointsCents: 400 },
    { year: 2026, remainingPointsCents: 300 },
  ];
  const initialClawback = planPartialFifoDeductions(lots, 850);
  assert.deepEqual(
    initialClawback.allocations.map(({ lot, pointsCents }) => [lot.year, pointsCents]),
    [[2025, 400], [2026, 300]],
  );
  assert.equal(initialClawback.shortfallPointsCents, 150);
  assert.ok(lots.every((lot, index) => lot.remainingPointsCents - initialClawback.allocations[index].pointsCents >= 0));

  const futureEarnings = planPointCaseDeductions(
    [
      { id: "older-case", remainingPointsCents: 150 },
      { id: "newer-case", remainingPointsCents: 250 },
    ],
    300,
  );
  assert.deepEqual(futureEarnings.deductions, [
    { caseId: "older-case", pointsCents: 150 },
    { caseId: "newer-case", pointsCents: 150 },
  ]);
  assert.equal(futureEarnings.remainingPointsCents, 0);
});
