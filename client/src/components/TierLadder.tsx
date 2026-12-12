import { useLanguage } from "../context/LanguageContext";

const TIERS = [
  "Bronze",
  "Argent",
  "Or",
  "Platine",
  "Diamant",
  "Elite",
  "Elite+",
  "VIP",
  "VIP+",
  "Titan",
  "Champion",
  "Maître",
  "Grand Maître",
  "Légende",
];

type TierLadderProps = {
  currentPalier: string;
  nextPalier: string | null;
  rollsRemaining: number | null;
};

export function TierLadder({ currentPalier, nextPalier, rollsRemaining }: TierLadderProps) {
  const { locale, messages } = useLanguage();
  const copy = messages.points;
  const currentIndex = Math.max(0, TIERS.indexOf(currentPalier));
  const nextIndex = nextPalier ? TIERS.indexOf(nextPalier) : -1;
  const descendingTiers = [...TIERS].reverse();
  const numberFormat = new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-GB");

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
      <header className="border-b border-line bg-white px-5 py-4">
        <h2 className="text-lg font-semibold text-ink">{copy.tierPath}</h2>
        <p className="mt-1 text-sm text-muted">{copy.tierPathHint}</p>
      </header>
      <ol className="relative space-y-1 px-5 py-4" aria-label={copy.tierPath}>
        {descendingTiers.map((tier) => {
          const index = TIERS.indexOf(tier);
          const isCurrent = index === currentIndex;
          const isNext = index === nextIndex;
          const isComplete = index < currentIndex;
          const isTop = index === TIERS.length - 1;
          return (
            <li
              key={tier}
              aria-current={isCurrent ? "step" : undefined}
              className={`relative flex min-h-10 items-center gap-3 rounded-lg px-3 py-1.5 ${
                isCurrent ? "z-10 bg-sika-yellow-soft ring-2 ring-sika-yellow" : ""
              }`}
            >
              <span
                className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                  isCurrent
                    ? "border-sika-red bg-sika-red text-white"
                    : isComplete
                      ? "border-sika-red bg-sika-yellow-soft text-sika-red-dark"
                      : "border-line bg-white text-muted"
                }`}
                aria-hidden="true"
              >
                {isCurrent ? "●" : isComplete ? "✓" : index + 1}
              </span>
              <span className={`min-w-0 flex-1 text-sm ${isCurrent ? "font-bold text-ink" : isComplete ? "font-medium text-ink" : "text-muted"}`}>
                {tier}
              </span>
              {isCurrent ? (
                <span className="rounded-full bg-sika-red px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
                  {copy.currentPosition}
                </span>
              ) : null}
              {!isCurrent && isNext ? (
                <span className="rounded-full bg-sika-yellow px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-ink">
                  {copy.nextPalier}
                </span>
              ) : null}
              {!isCurrent && isTop ? (
                <span className="text-xs font-semibold text-muted">{copy.topTier}</span>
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
