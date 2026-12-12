import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert } from "../components/Alert";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { ApiError, getActiveGifts, getMyPoints, redeemGift } from "../lib/api";
import { formatPoints } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { PublicGift } from "../types";

export function GiftsPage() {
  const { refreshUser } = useAuth();
  const { locale, messages } = useLanguage();
  const [gifts, setGifts] = useState<PublicGift[]>([]);
  const [balance, setBalance] = useState(0);
  const [redemptionUnavailable, setRedemptionUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingGift, setPendingGift] = useState<PublicGift | null>(null);
  const points = balance;
  const copy = messages.gifts;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [giftsResult, pointsResult] = await Promise.all([getActiveGifts(), getMyPoints()]);
      setGifts(giftsResult.gifts);
      setBalance(pointsResult.summary.balance);
      setRedemptionUnavailable(pointsResult.summary.redemptionUnavailable);
      await refreshUser();
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.loadFailed);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sortedGifts = useMemo(() => [...gifts].sort((a, b) => a.pointsRequired - b.pointsRequired), [gifts]);

  const remainingAfterRedeem = pendingGift
    ? Math.max(points - pendingGift.pointsRequired, 0)
    : 0;

  async function confirmRedeem() {
    if (!pendingGift) return;
    const giftId = pendingGift.id;
    setBusyId(giftId);
    setError(null);
    setMessage(null);
    try {
      const result = await redeemGift(giftId);
      setMessage(copy.redeemSuccess.replace("{ref}", result.redemption.reference));
      setPendingGift(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.redeemFailed);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink">{copy.title}</h1>
          <p className="mt-1 text-sm text-muted">{copy.description}</p>
        </div>
        <section className="flex items-center justify-between gap-5 rounded-xl border border-sika-yellow bg-white px-4 py-3 shadow-sm sm:min-w-52">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{copy.yourPoints}</p>
            <p className="mt-0.5 text-2xl font-bold tabular-nums text-sika-red">{formatPoints(points, locale)}</p>
          </div>
          <img src="/images/currency.png" alt="" className="h-9 w-9 object-contain" />
        </section>
      </header>
      {redemptionUnavailable ? <Alert>{copy.redemptionUnavailable}</Alert> : null}

      {error ? <Alert>{error}</Alert> : null}
      {message ? <Alert tone="warning">{message}</Alert> : null}
      {loading ? <p className="text-sm text-muted">{messages.nav.loading}</p> : null}

      {!loading && !error && sortedGifts.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-white px-5 py-8 text-center text-sm text-muted">
          {copy.emptyGifts}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {sortedGifts.map((gift) => {
          const affordable = !redemptionUnavailable && points >= gift.pointsRequired;
          const pointsLeft = Math.max(gift.pointsRequired - points, 0);
          return (
            <article
              key={gift.id}
              className={`group overflow-hidden rounded-xl border bg-white shadow-sm transition-colors ${
                affordable ? "border-sika-yellow" : "border-line"
              }`}
            >
              <div className="aspect-[4/3] bg-gradient-to-br from-sika-yellow-soft to-white p-4">
                <div
                  className={`h-full w-full transition-[filter] duration-200 ${
                    affordable ? "" : "grayscale group-hover:grayscale-0"
                  }`}
                >
                  <img
                    src={gift.imageUrl || "/images/gifts-temp.jpg"}
                    alt=""
                    className="h-full w-full object-contain"
                  />
                </div>
              </div>
              <div className="space-y-3 px-4 py-4 sm:px-5">
                <h2 className="min-h-10 text-sm font-semibold leading-5 text-ink">{gift.name}</h2>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-muted">{copy.pointsNeeded}</span>
                  <strong className="rounded-full bg-sika-yellow-soft px-3 py-1 text-sm tabular-nums text-sika-red-dark">
                    {formatPoints(gift.pointsRequired, locale)}
                  </strong>
                </div>
                <p className={`min-h-8 text-xs font-medium ${affordable ? "text-ink" : "text-muted"}`}>
                  {affordable
                    ? copy.available
                    : copy.pointsLeftNeeded.replace("{count}", formatPoints(pointsLeft, locale))}
                </p>
                <button
                  type="button"
                  disabled={!affordable || busyId === gift.id}
                  onClick={() => setPendingGift(gift)}
                  className="inline-flex h-10 w-full items-center justify-center rounded-md bg-sika-red px-3 text-sm font-semibold text-white hover:bg-sika-red-dark disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busyId === gift.id ? copy.redeeming : copy.redeem}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <ConfirmDialog
        open={Boolean(pendingGift)}
        title={copy.redeemConfirmTitle}
        message={
          pendingGift
            ? copy.redeemConfirmMessage
                .replace("{gift}", pendingGift.name)
                .replace("{points}", formatPoints(remainingAfterRedeem, locale))
            : ""
        }
        confirmLabel={copy.confirmRedeem}
        cancelLabel={copy.cancelRedeem}
        busy={Boolean(busyId)}
        onCancel={() => {
          if (!busyId) setPendingGift(null);
        }}
        onConfirm={() => void confirmRedeem()}
      />
    </div>
  );
}
