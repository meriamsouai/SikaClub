import { useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { AdsRail } from "./AdsRail";
import { AuthFooter } from "./AuthFooter";
import { formatPoints } from "../lib/format";
import { getMyPoints } from "../lib/api";

function topNavClass(active: boolean) {
  return `text-sm font-bold uppercase tracking-wide transition-colors sm:text-base ${
    active ? "text-[#6C1A1A]" : "text-ink hover:text-[#6C1A1A]"
  }`;
}

function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6">
      <path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function AppShell() {
  const { user, logout } = useAuth();
  const { locale, messages } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [accountOpen, setAccountOpen] = useState(false);
  const [pointsBalance, setPointsBalance] = useState(user?.totalPoints ?? 0);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    getMyPoints()
      .then(({ summary }) => {
        if (active) setPointsBalance(summary.balance);
      })
      .catch((error) => console.error("Failed to load partner jeton balance:", error));
    return () => {
      active = false;
    };
  }, [location.pathname, user?.id]);

  useEffect(() => {
    setAccountOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!accountOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setAccountOpen(false);
    }
    function onClickOutside(event: MouseEvent) {
      if (!accountRef.current?.contains(event.target as Node)) setAccountOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    // Use click (not mousedown) so menu item clicks register before outside-close.
    document.addEventListener("click", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("click", onClickOutside);
    };
  }, [accountOpen]);

  async function handleLogout() {
    setAccountOpen(false);
    await logout();
    navigate("/login", { replace: true });
  }

  const mainLinks = [
    { to: "/factures/nouvelle", label: messages.nav.addInvoice },
    { to: "/cadeaux", label: messages.nav.gifts },
    { to: "/points", label: messages.nav.points },
    { to: "/historique", label: messages.nav.history },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <div className="fixed inset-x-0 top-0 z-50">
        <div className="h-1 bg-sika-yellow" />
        <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-sika-yellow bg-white px-4 py-2.5 shadow-sm sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
            <Link to="/factures/nouvelle" className="shrink-0">
              <img
                src="/images/logo-club.png"
                alt={messages.meta.title}
                className="h-14 w-auto object-contain sm:h-16 md:h-[4.5rem]"
              />
            </Link>

            <div className="min-w-0">
              <p className="truncate text-sm font-bold uppercase text-[#6C1A1A] sm:text-base">
                {user?.firstName} {user?.surname}
              </p>
              <div className="mt-1 flex items-center gap-1">
                <span className="text-xs font-medium text-muted">{messages.points.eyebrow}</span>
                <p className="text-sm font-bold tabular-nums leading-none text-ink sm:text-base">
                  {formatPoints(pointsBalance, locale)}
                </p>
                <img src="/images/currency.png" alt={messages.nav.points} className="h-4 w-4 object-contain sm:h-5 sm:w-5" />
              </div>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-3 sm:gap-4 xl:gap-6">
            <nav className="hidden items-center gap-3 lg:flex xl:gap-5" aria-label={messages.nav.main}>
              {mainLinks.map((item, index) => (
                <span key={item.to} className="flex items-center gap-3 xl:gap-5">
                  {index > 0 ? <span className="h-5 w-px shrink-0 bg-line" aria-hidden="true" /> : null}
                  <Link to={item.to} className={topNavClass(location.pathname === item.to)}>
                    {item.label}
                  </Link>
                </span>
              ))}
            </nav>

            <div ref={accountRef} className="relative">
              <button
                type="button"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-line text-ink hover:bg-canvas"
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                aria-label={messages.nav.menu}
                onClick={(event) => {
                  event.stopPropagation();
                  setAccountOpen((open) => !open);
                }}
              >
                <MenuIcon />
              </button>

              {accountOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-[60] mt-2 w-56 overflow-hidden rounded-lg border border-line bg-white py-1 shadow-lg"
                  onClick={(event) => event.stopPropagation()}
                >
                  <div className="lg:hidden">
                    {mainLinks.map((item) => (
                      <Link
                        key={item.to}
                        role="menuitem"
                        to={item.to}
                        className={`block px-4 py-2.5 text-sm font-semibold ${
                          location.pathname === item.to
                            ? "bg-[#6C1A1A]/5 text-[#6C1A1A]"
                            : "text-ink hover:bg-canvas"
                        }`}
                        onClick={() => setAccountOpen(false)}
                      >
                        {item.label}
                      </Link>
                    ))}
                    <div className="my-1 border-t border-line" />
                  </div>

                  <Link
                    role="menuitem"
                    to="/profil"
                    className="block px-4 py-2.5 text-sm font-semibold text-ink hover:bg-[#6C1A1A]/5 hover:text-[#6C1A1A]"
                    onClick={() => setAccountOpen(false)}
                  >
                    {messages.dashboard.editProfile}
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    className="block w-full px-4 py-2.5 text-left text-sm font-semibold text-[#6C1A1A] hover:bg-[#6C1A1A]/5"
                    onClick={() => void handleLogout()}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                      className="mr-2 inline h-4 w-4 align-[-2px]"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    >
                      <path d="M10 17l5-5-5-5M15 12H3m9-8h5a4 4 0 014 4v8a4 4 0 01-4 4h-5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {messages.nav.logout}
                  </button>

                </div>
              ) : null}
            </div>
          </div>
        </header>
      </div>

      <div className="relative flex min-w-0 flex-1 flex-col pt-[5.75rem] sm:pt-[6.25rem] md:pt-[6.75rem]">
        <AdsRail variant="mobile" />
        <div className="flex min-h-0 flex-1">
          <main
            className={
              location.pathname === "/historique"
                ? "min-w-0 w-full flex-1 px-3 py-6 sm:px-4 lg:px-6 lg:py-8"
                : "mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10"
            }
          >
            <Outlet />
          </main>
          <AdsRail variant="desktop" />
        </div>
      </div>
      <AuthFooter />
    </div>
  );
}
