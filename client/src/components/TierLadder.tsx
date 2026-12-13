import { useState } from "react";
import { useLanguage } from "../context/LanguageContext";

const TIER_GRADIENTS = [
  "linear-gradient(120deg, #77736f, #c8c0b7 48%, #615d58)",
  "linear-gradient(120deg, #713b24, #d59a68 48%, #8a4c30)",
  "linear-gradient(120deg, #65717a, #e2e8ec 48%, #7d8b94)",
  "linear-gradient(120deg, #9a6b0d, #ffe58a 48%, #bd8616)",
  "linear-gradient(120deg, #607888, #c7e0ee 48%, #6f9bb2)",
  "linear-gradient(120deg, #146b4e, #8ee0b6 48%, #1c8b62)",
  "linear-gradient(120deg, #2d4d8c, #9cc4ff 48%, #466ac0)",
  "linear-gradient(120deg, #583794, #d4a9ff 48%, #7952bd)",
  "linear-gradient(120deg, #8d2665, #ffaddb 48%, #c14391)",
  "linear-gradient(120deg, #315c78, #9be2ed 48%, #327c9d)",
  "linear-gradient(120deg, #9b3829, #ffc08c 48%, #d6573b)",
  "linear-gradient(120deg, #7a318f, #efb6ff 48%, #ac4fbd)",
  "linear-gradient(120deg, #174b81, #a5e8ff 48%, #367dc0)",
  "linear-gradient(120deg, #8c5c00, #fff4ad 48%, #db9a00)",
];

type TierLadderProps = {
  currentPalier: string;
  nextPalier: string | null;
  rollsRemaining: number | null;
  tiers: Array<{ name: string; rollsNeeded: number }>;
  tierResetDaysRemaining: number;
};

export function TierLadder({
  currentPalier,
  nextPalier,
  rollsRemaining,
  tiers,
  tierResetDaysRemaining,
}: TierLadderProps) {
  const { locale, messages } = useLanguage();
  const copy = messages.points;
  const [hoveredTier, setHoveredTier] = useState<string | null>(null);
  const currentIndex = Math.max(0, tiers.findIndex((tier) => tier.name === currentPalier));
  const numberFormat = new Intl.NumberFormat(locale);

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
      <header className="border-b border-line bg-white px-5 py-4">
        <h2 className="text-lg font-semibold text-ink">{copy.tierPath}</h2>
        <p className="mt-1 text-sm text-muted">{copy.tierPathHint}</p>
        <p className="mt-1 text-xs font-medium text-[#8B4A32]">
          {copy.resetCountdown.replace("{days}", numberFormat.format(tierResetDaysRemaining))}
        </p>
      </header>
      <ol className="flex flex-col items-center gap-1 px-5 py-5" aria-label={copy.tierPath}>
        {[...tiers].reverse().map((tier) => {
          const index = tiers.findIndex((item) => item.name === tier.name);
          const isUnlocked = index <= currentIndex;
          const isCurrent = index === currentIndex;
          const rollsNeeded = tier.rollsNeeded;
          const isHovered = hoveredTier === tier.name;
          const width = `${40 + (index / (tiers.length - 1)) * 60}%`;

          return (
            <li
              key={tier.name}
              aria-current={isCurrent ? "step" : undefined}
              aria-label={
                !isUnlocked
                  ? `${tier.name} — ${copy.rollsNeeded.replace("{rolls}", numberFormat.format(rollsNeeded))}`
                  : tier.name
              }
              tabIndex={isUnlocked ? undefined : 0}
              onMouseEnter={() => !isUnlocked && setHoveredTier(tier.name)}
              onMouseLeave={() => setHoveredTier(null)}
              onFocus={() => !isUnlocked && setHoveredTier(tier.name)}
              onBlur={() => setHoveredTier(null)}
              className="relative flex min-h-9 items-center justify-between gap-2 rounded-md border border-white/50 px-3 text-xs font-bold text-white transition-[width,filter,background-image] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B4A32]"
              style={{
                width,
                backgroundImage: isUnlocked || isHovered
                  ? TIER_GRADIENTS[index]
                  : "linear-gradient(120deg, #c7c9cc, #e5e7eb 48%, #b8bbc0)",
                boxShadow: isUnlocked
                  ? "0 4px 0 rgba(68, 47, 31, 0.2), inset 0 1px 1px rgba(255,255,255,0.65)"
                  : "0 3px 0 rgba(68, 47, 31, 0.1), inset 0 1px 1px rgba(255,255,255,0.55)",
              }}
            >
              <span className="truncate drop-shadow-sm">{tier.name}</span>
              <span className="flex shrink-0 items-center gap-1">
                {isCurrent ? <span className="rounded-full bg-white/25 px-2 py-0.5">{copy.currentPosition}</span> : null}
                {tier.name === "Légende" ? (
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current drop-shadow-sm" aria-label={copy.topTier}>
                    <path d="m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5Z" />
                  </svg>
                ) : null}
              </span>
              {!isUnlocked && isHovered ? (
                <span className="absolute left-1/2 top-full z-20 mt-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-3 py-2 text-[11px] font-medium text-white shadow-lg">
                  {copy.rollsNeeded.replace("{rolls}", numberFormat.format(rollsNeeded))}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
      <footer className="border-t border-line bg-canvas/60 px-5 py-3 text-sm">
        {nextPalier && rollsRemaining !== null ? (
          <p className="text-ink">
            {copy.rollsRemaining}:{" "}
            <strong className="font-bold text-sika-red">{numberFormat.format(rollsRemaining)}</strong>
          </p>
        ) : (
          <p className="font-semibold text-sika-red">{copy.noNextPalier}</p>
        )}
      </footer>
    </section>
  );
}
