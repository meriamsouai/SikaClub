export type ProductPointsInput =
  | { rolls: number; jetonsPerRollTenths: number }
  | { bonusPointsCents: number };

export const POINTS_TIERS = [
  { name: "Fer", fromRoll: 1, throughRoll: 200, multiplierTenths: 10 },
  { name: "Bronze", fromRoll: 201, throughRoll: 400, multiplierTenths: 14 },
  { name: "Argent", fromRoll: 401, throughRoll: 600, multiplierTenths: 18 },
  { name: "Or", fromRoll: 601, throughRoll: 900, multiplierTenths: 22 },
  { name: "Platine", fromRoll: 901, throughRoll: 1_200, multiplierTenths: 26 },
  { name: "Emerald", fromRoll: 1_201, throughRoll: 1_500, multiplierTenths: 30 },
  { name: "Diamond", fromRoll: 1_501, throughRoll: 2_000, multiplierTenths: 34 },
  { name: "Elite", fromRoll: 2_001, throughRoll: 2_500, multiplierTenths: 38 },
  { name: "VIP", fromRoll: 2_501, throughRoll: 3_000, multiplierTenths: 44 },
  { name: "Titan", fromRoll: 3_001, throughRoll: 4_000, multiplierTenths: 50 },
  { name: "Champion", fromRoll: 4_001, throughRoll: 5_000, multiplierTenths: 56 },
  { name: "Maître", fromRoll: 5_001, throughRoll: 6_000, multiplierTenths: 62 },
  { name: "Grand Maître", fromRoll: 6_001, throughRoll: 7_000, multiplierTenths: 68 },
  { name: "Légende", fromRoll: 7_001, throughRoll: null, multiplierTenths: 74 },
] as const;

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n) {
    throw new Error("Point totals require a nonnegative numerator and positive denominator.");
  }
  return (numerator * 2n + denominator) / (denominator * 2n);
}

export function calculateYearlyPoints(products: ProductPointsInput[]) {
  let rolls = 0n;
  let basePointsTenths = 0n;
  let bonusPointsCents = 0n;
  for (const product of products) {
    if ("bonusPointsCents" in product) {
      if (!Number.isSafeInteger(product.bonusPointsCents)) {
        throw new Error("Invalid fixed points configuration.");
      }
      bonusPointsCents += BigInt(product.bonusPointsCents);
      continue;
    }
    if (
      !Number.isSafeInteger(product.rolls) ||
      product.rolls === 0 ||
      !Number.isSafeInteger(product.jetonsPerRollTenths) ||
      product.jetonsPerRollTenths <= 0
    ) {
      throw new Error("Invalid product points configuration.");
    }
    rolls += BigInt(product.rolls);
    basePointsTenths += BigInt(product.rolls) * BigInt(product.jetonsPerRollTenths);
  }
  if (rolls < 0n || basePointsTenths < 0n) {
    throw new Error("Avoir quantities cannot exceed the validated yearly purchases.");
  }
  if (rolls > MAX_SAFE_BIGINT) throw new Error("Yearly roll count exceeds the supported range.");

  let multiplierSumTenths = 0n;
  for (const tier of POINTS_TIERS) {
    const lower = BigInt(tier.fromRoll);
    if (rolls < lower) break;
    const upper = tier.throughRoll === null ? rolls : BigInt(tier.throughRoll);
    const rollsInTier = (rolls < upper ? rolls : upper) - lower + 1n;
    multiplierSumTenths += rollsInTier * BigInt(tier.multiplierTenths);
  }

  const rollPointsCents =
    rolls === 0n ? 0n : roundHalfUp(basePointsTenths * multiplierSumTenths, rolls);
  const totalPointsCentsBig = rollPointsCents + bonusPointsCents;
  if (totalPointsCentsBig < 0n) {
    throw new Error("Point returns cannot exceed the yearly points total.");
  }
  if (totalPointsCentsBig > MAX_SAFE_BIGINT) {
    throw new Error("Yearly point total exceeds the supported range.");
  }
  const totalPointsCents = Number(totalPointsCentsBig);
  return {
    rolls: Number(rolls),
    basePointsTenths,
    multiplierSumTenths,
    totalPointsCents,
  };
}

export function pointsDeltaCents(before: ProductPointsInput[], added: ProductPointsInput[]): number {
  const previousTotal = calculateYearlyPoints(before).totalPointsCents;
  const nextTotal = calculateYearlyPoints([...before, ...added]).totalPointsCents;
  if (nextTotal < previousTotal) {
    throw new Error("Adding purchased rolls cannot reduce the yearly points total.");
  }
  return nextTotal - previousTotal;
}

export function getCurrentTier(rolls: number) {
  if (!Number.isSafeInteger(rolls) || rolls < 0) throw new Error("Roll count must be a nonnegative integer.");
  let tierIndex = POINTS_TIERS.findIndex((tier) => tier.throughRoll === null || rolls <= tier.throughRoll);
  if (tierIndex < 0) tierIndex = POINTS_TIERS.length - 1;
  const current = POINTS_TIERS[tierIndex];
  const next = POINTS_TIERS[tierIndex + 1] ?? null;
  return {
    current,
    next,
    rollsRemaining: next ? Math.max(0, next.fromRoll - rolls) : null,
  };
}

export function parseTndToCents(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const fraction = (match[2] ?? "").padEnd(2, "0");
  const cents = BigInt(match[1]) * 100n + BigInt(fraction || "0");
  return cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null;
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

export function daysUntilDate(date: string, today = currentTunisDate()): number {
  const dateMs = Date.parse(`${date}T00:00:00Z`);
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  return Math.max(0, Math.floor((dateMs - todayMs) / 86_400_000));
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

export function planPartialFifoDeductions<T extends { remainingPointsCents: number }>(
  lots: T[],
  pointsCents: number,
): { allocations: Array<{ lot: T; pointsCents: number }>; shortfallPointsCents: number } {
  if (!Number.isSafeInteger(pointsCents) || pointsCents < 0) {
    throw new Error("Points to deduct must be a nonnegative integer number of cents.");
  }
  let shortfallPointsCents = pointsCents;
  const allocations: Array<{ lot: T; pointsCents: number }> = [];
  for (const lot of lots) {
    if (shortfallPointsCents === 0) break;
    if (!Number.isSafeInteger(lot.remainingPointsCents) || lot.remainingPointsCents < 0) {
      throw new Error("Point lot balances must be nonnegative integer cents.");
    }
    const points = Math.min(shortfallPointsCents, lot.remainingPointsCents);
    if (points <= 0) continue;
    allocations.push({ lot, pointsCents: points });
    shortfallPointsCents -= points;
  }
  return { allocations, shortfallPointsCents };
}

export function planPointCaseDeductions(
  cases: Array<{ id: string; remainingPointsCents: number }>,
  availablePointsCents: number,
): { deductions: Array<{ caseId: string; pointsCents: number }>; remainingPointsCents: number } {
  if (!Number.isSafeInteger(availablePointsCents) || availablePointsCents < 0) {
    throw new Error("Available points must be a nonnegative integer number of cents.");
  }
  let remainingPointsCents = availablePointsCents;
  const deductions: Array<{ caseId: string; pointsCents: number }> = [];
  for (const pointCase of cases) {
    if (!Number.isSafeInteger(pointCase.remainingPointsCents) || pointCase.remainingPointsCents < 0) {
      throw new Error("Point case balances must be nonnegative integer cents.");
    }
    if (remainingPointsCents === 0) break;
    const pointsCents = Math.min(remainingPointsCents, pointCase.remainingPointsCents);
    if (pointsCents <= 0) continue;
    deductions.push({ caseId: pointCase.id, pointsCents });
    remainingPointsCents -= pointsCents;
  }
  return { deductions, remainingPointsCents };
}
