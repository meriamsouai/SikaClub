import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import { getAds } from "../lib/api";
import type { PublicAd } from "../types";

const ROTATE_MS = 6000;
const API_URL = import.meta.env.VITE_API_URL ?? "";

function adImageSrc(imageUrl: string) {
  if (!imageUrl) return "";
  if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://")) return imageUrl;
  return `${API_URL}${imageUrl}`;
}

function AdSlide({ ad, variant, className }: { ad: PublicAd; variant: "desktop" | "mobile"; className: string }) {
  const src =
    variant === "mobile"
      ? ad.imageUrlMobile || ad.imageUrlDesktop || ad.imageUrl
      : ad.imageUrlDesktop || ad.imageUrl;
  const image = <img src={adImageSrc(src)} alt={ad.title} className={className} />;
  if (!ad.linkUrl) return image;
  return (
    <a href={ad.linkUrl} target="_blank" rel="noopener noreferrer" className="block h-full w-full">
      {image}
    </a>
  );
}

function AdLabel({ text }: { text: string }) {
  return (
    <span className="pointer-events-none absolute left-0 top-0 z-10 rounded-br-md bg-ink/75 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
      {text}
    </span>
  );
}

export function AdsRail({ variant }: { variant: "desktop" | "mobile" }) {
  const { messages } = useLanguage();
  const location = useLocation();
  const [ads, setAds] = useState<PublicAd[]>([]);
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    getAds()
      .then((result) => {
        if (active) setAds(result.ads);
      })
      .catch((error) => console.error("Failed to load partner ads:", error))
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (ads.length <= 1) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % ads.length);
    }, ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [ads.length]);

  useEffect(() => setIndex(0), [ads]);

  if (!loaded) return null;
  const current = ads[index] ?? ads[0];
  const supportNote = location.pathname === "/historique" ? (
    <div className="mt-3 rounded-lg border border-[#d99a7c] bg-gradient-to-br from-[#fff3ee] via-[#f8e0d6] to-[#f6e8d7] px-4 py-4 text-sm leading-6 text-[#7b382a] shadow-sm">
      {messages.history.supportNote}{" "}
      <a href="mailto:souai.walid@tn.sika.com" className="font-semibold text-sika-red-dark hover:underline">
        souai.walid@tn.sika.com
      </a>
    </div>
  ) : null;
  if (!current) return supportNote ? <aside className="px-4 py-3">{supportNote}</aside> : null;
  const label = messages.adsBanner.label;

  if (variant === "mobile") {
    return (
      <aside className="relative z-0 border-b border-line bg-transparent px-4 py-6 lg:hidden">
        <div className="mx-auto w-full max-w-5xl overflow-hidden rounded-xl border border-line bg-white shadow-sm">
          <div className="relative h-32 overflow-hidden sm:h-40">
            <AdSlide ad={current} variant="mobile" className="h-full w-full object-cover" />
            <AdLabel text={label} />
          </div>
          {ads.length > 1 ? (
            <div className="flex items-center justify-center gap-2 py-2">
              {ads.map((ad, itemIndex) => (
                <button
                  key={ad.id}
                  type="button"
                  aria-label={ad.title}
                  onClick={() => setIndex(itemIndex)}
                  className={`h-2 w-2 rounded-full transition-colors ${
                    itemIndex === index ? "bg-sika-red" : "bg-ink/25 hover:bg-ink/40"
                  }`}
                />
              ))}
            </div>
          ) : null}
        </div>
        {supportNote}
      </aside>
    );
  }

  return (
    <aside className="relative z-0 hidden w-80 shrink-0 self-stretch px-4 py-8 xl:block 2xl:w-96">
      <div className="sticky top-8 pb-8 xl:top-28">
        <div className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
          <div className="relative aspect-[4/5] w-full overflow-hidden">
            <AdSlide ad={current} variant="desktop" className="absolute inset-0 h-full w-full object-cover" />
            <AdLabel text={label} />
          </div>
          {ads.length > 1 ? (
            <div className="flex items-center justify-center gap-2 px-2 py-2.5">
              {ads.map((ad, itemIndex) => (
                <button
                  key={ad.id}
                  type="button"
                  aria-label={ad.title}
                  onClick={() => setIndex(itemIndex)}
                  className={`h-2 w-2 rounded-full transition-colors ${
                    itemIndex === index ? "bg-sika-red" : "bg-ink/25 hover:bg-ink/40"
                  }`}
                />
              ))}
            </div>
          ) : null}
        </div>
        {supportNote}
      </div>
    </aside>
  );
}
