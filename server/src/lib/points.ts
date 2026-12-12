export type Rational = {
  numerator: bigint;
  denominator: bigint;
};

export type ProductCalculationInput = {
  rolls: number;
  indicativePriceCents: number;
  coefficientBps: number;
};

export type WeightedDocument = {
  weightedRevenueCents: Rational;
  billedAmountCents: number;
};

export const POINTS_TIERS = [
  { name: "Bronze", thresholdTnd: 0, rateBps: 70 },
  { name: "Argent", thresholdTnd: 24_000, rateBps: 90 },
  { name: "Or", thresholdTnd: 48_000, rateBps: 110 },
  { name: "Platine", thresholdTnd: 72_000, rateBps: 130 },
  { name: "Diamant", thresholdTnd: 108_000, rateBps: 150 },
  { name: "Elite", thresholdTnd: 144_000, rateBps: 170 },
  { name: "Elite+", thresholdTnd: 180_000, rateBps: 190 },
  { name: "VIP", thresholdTnd: 240_000, rateBps: 210 },
  { name: "VIP+", thresholdTnd: 300_000, rateBps: 230 },
  { name: "Titan", thresholdTnd: 360_000, rateBps: 255 },
  { name: "Champion", thresholdTnd: 480_000, rateBps: 280 },
  { name: "Maître", thresholdTnd: 600_000, rateBps: 300 },
  { name: "Grand Maître", thresholdTnd: 720_000, rateBps: 315 },
  { name: "Légende", thresholdTnd: 840_000, rateBps: 330 },
] as const;

const COEFFICIENT_SCALE = 10_000n;
const RATE_SCALE = 10_000n;
const CENTS_PER_TND = 100n;

function gcd(left: bigint, right: bigint): bigint {
  let a = left < 0n ? -left : left;
  let b = right < 0n ? -right : right;
  while (b !== 0n) {
    [a, b] = [b, a % b];
  }
  return a || 1n;
}

export function rational(numerator: bigint, denominator = 1n): Rational {
  if (denominator === 0n) throw new Error("A rational denominator cannot be zero.");
  const sign = denominator < 0n ? -1n : 1n;
  const divisor = gcd(numerator, denominator);
  return {
    numerator: (numerator / divisor) * sign,
    denominator: (denominator / divisor) * sign,
  };
}

export function addRationals(left: Rational, right: Rational): Rational {
  return rational(
    left.numerator * right.denominator + right.numerator * left.denominator,
    left.denominator * right.denominator,
  );
}

export function subtractRationals(left: Rational, right: Rational): Rational {
  return rational(
    left.numerator * right.denominator - right.numerator * left.denominator,
    left.denominator * right.denominator,
  );
}

export function compareRationalToInteger(value: Rational, integer: bigint): number {
  const difference = value.numerator - integer * value.denominator;
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

export function parseTndToCents(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const fraction = (match[2] ?? "").padEnd(2, "0");
  const cents = BigInt(match[1]) * 100n + BigInt(fraction || "0");
  return cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null;
}

export function calculateWeightedDocument(
  billedAmountCents: number,
  products: ProductCalculationInput[],
): { weightedRevenueCents: Rational; k: Rational } {
  if (!Number.isSafeInteger(billedAmountCents) || billedAmountCents < 0) {
    throw new Error("Billed amount must be a nonnegative integer number of cents.");
  }
  if (products.length === 0) throw new Error("At least one product is required.");

  let numerator = 0n;
  let denominator = 0n;
  for (const product of products) {
    if (
      !Number.isSafeInteger(product.rolls) ||
      product.rolls < 1 ||
      !Number.isSafeInteger(product.indicativePriceCents) ||
      product.indicativePriceCents <= 0 ||
      !Number.isSafeInteger(product.coefficientBps) ||
      product.coefficientBps < 0 ||
      product.coefficientBps > 12_000
    ) {
      throw new Error("Invalid product calculation configuration.");
    }
    const weightedPrice = BigInt(product.rolls) * BigInt(product.indicativePriceCents);
    numerator += weightedPrice * BigInt(product.coefficientBps);
    denominator += weightedPrice * COEFFICIENT_SCALE;
  }

  if (denominator === 0n) throw new Error("Invoice product value must be positive.");
  const k = rational(numerator, denominator);
  return {
    k,
    weightedRevenueCents: rational(BigInt(billedAmountCents) * k.numerator, k.denominator),
  };
}

function roundHalfUp(value: Rational): bigint {
  if (value.numerator < 0n) return -roundHalfUp(rational(-value.numerator, value.denominator));
  return (value.numerator * 2n + value.denominator) / (2n * value.denominator);
}

function floor(value: Rational): bigint {
  if (value.numerator >= 0n) return value.numerator / value.denominator;
  return -((-value.numerator + value.denominator - 1n) / value.denominator);
}

export function grossPointsCents(weightedRevenueCents: Rational): Rational {
  let result = rational(0n);
  for (let index = 0; index < POINTS_TIERS.length; index += 1) {
    const tier = POINTS_TIERS[index];
    const lower = BigInt(tier.thresholdTnd) * CENTS_PER_TND;
    const upper =
      index + 1 < POINTS_TIERS.length
        ? BigInt(POINTS_TIERS[index + 1].thresholdTnd) * CENTS_PER_TND
        : null;
    if (compareRationalToInteger(weightedRevenueCents, lower) <= 0) continue;

    const upperPart =
      upper === null || compareRationalToInteger(weightedRevenueCents, upper) < 0
        ? weightedRevenueCents
        : rational(upper);
    const part = subtractRationals(upperPart, rational(lower));
    result = addRationals(
      result,
      rational(part.numerator * BigInt(tier.rateBps), part.denominator * RATE_SCALE),
    );
  }
  return result;
}

export function totalPointsCents(
  weightedRevenueCents: Rational,
  validatedAmountCents: number,
): number {
  const gross = roundHalfUp(grossPointsCents(weightedRevenueCents));
  const nonnegativeAmount = Math.max(0, validatedAmountCents);
  const cap = floor(rational(BigInt(nonnegativeAmount) * 4n, 100n));
  const total = gross < cap ? gross : cap;
  return Number(total);
}

export function getCurrentTier(weightedRevenueCents: Rational) {
  let tierIndex = 0;
  for (let index = 1; index < POINTS_TIERS.length; index += 1) {
    if (
      compareRationalToInteger(
        weightedRevenueCents,
        BigInt(POINTS_TIERS[index].thresholdTnd) * CENTS_PER_TND,
      ) < 0
    ) {
      break;
    }
    tierIndex = index;
  }
  return {
    current: POINTS_TIERS[tierIndex],
    next: POINTS_TIERS[tierIndex + 1] ?? null,
  };
}

export function rationalToNumber(value: Rational): number {
  return Number(value.numerator) / Number(value.denominator);
}

export function currentTunisDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Tunis",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function isInvoiceSubmissionDateAllowed(invoiceDate: string, today = currentTunisDate()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) return false;
  const [yearText, monthText, dayText] = invoiceDate.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return false;
  }
  return invoiceDate <= today && today <= `${year + 1}-01-31`;
}

export function lotExpiryDate(year: number): string {
  return `${year + 1}-12-31`;
}

export function isPointLotActive(expiresOn: string, today = currentTunisDate()): boolean {
  return expiresOn >= today;
}

export function planFifoAllocations<T extends { remainingPointsCents: number }>(
  lots: T[],
  pointsCents: number,
): Array<{ lot: T; pointsCents: number }> {
  if (!Number.isSafeInteger(pointsCents) || pointsCents < 0) {
    throw new Error("Points to allocate must be a nonnegative integer number of cents.");
  }
  let remaining = pointsCents;
  const allocations: Array<{ lot: T; pointsCents: number }> = [];
  for (const lot of lots) {
    if (remaining === 0) break;
    const points = Math.min(remaining, lot.remainingPointsCents);
    if (points <= 0) continue;
    allocations.push({ lot, pointsCents: points });
    remaining -= points;
  }
  if (remaining > 0) throw new Error("The current points balance is insufficient.");
  return allocations;
}

export function planFollowUpResolution(
  resolution: "deduct" | "recovered" | "waived",
  missingPointsCents: number,
  availablePointsCents: number,
): { deductedPointsCents: number; deductionRemainingCents: number } {
  if (
    !Number.isSafeInteger(missingPointsCents) ||
    missingPointsCents < 0 ||
    !Number.isSafeInteger(availablePointsCents) ||
    availablePointsCents < 0
  ) {
    throw new Error("Follow-up point amounts must be nonnegative integer cents.");
  }
  if (resolution !== "deduct") {
    return { deductedPointsCents: 0, deductionRemainingCents: 0 };
  }
  const deductedPointsCents = Math.min(missingPointsCents, availablePointsCents);
  return {
    deductedPointsCents,
    deductionRemainingCents: missingPointsCents - deductedPointsCents,
  };
}
