import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { isSuperAdmin } from "../lib/roles";
import {
  getAdminPointFollowUpCases,
  getAdminRedemptions,
  getPendingAvoirs,
  getPendingAccounts,
  getPendingInvoices,
} from "../lib/api";
import { AuthFooter } from "./AuthFooter";

function navClass(isActive: boolean) {
  return `flex items-center gap-3 whitespace-nowrap border-l-2 py-2.5 text-sm font-medium transition-colors ${
    isActive
      ? "border-[#6C1A1A] bg-[#6C1A1A]/5 text-[#6C1A1A]"
      : "border-transparent text-muted hover:bg-[#6C1A1A]/5 hover:text-[#6C1A1A]"
  }`;
}

export function AdminShell() {
  const { user, logout } = useAuth();
  const { messages } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState({
    pending: 0,
    invoices: 0,
    avoirs: 0,
    pointFollowUps: 0,
    redemptions: 0,
  });

  const navItems = [
    { to: "/admin", label: messages.admin.dashboard },
    { to: "/admin/compte", label: messages.admin.myAccount },
    { to: "/admin/comptes-en-attente", label: messages.admin.pending },
    { to: "/admin/factures", label: messages.admin.invoices },
    { to: "/admin/avoirs", label: messages.admin.avoirs },
    { to: "/admin/suivi-jetons", label: messages.admin.pointFollowUps },
    { to: "/admin/echanges", label: messages.admin.redemptions },
    { to: "/admin/clients", label: messages.admin.clients },
    { to: "/admin/produits", label: messages.admin.products },
    { to: "/admin/cadeaux", label: messages.admin.gifts },
    { to: "/admin/publicites", label: messages.admin.ads },
    ...(isSuperAdmin(user?.role)
      ? [
          { to: "/admin/equipe", label: messages.admin.staff },
          { to: "/admin/journal", label: messages.admin.auditLog },
        ]
      : []),
  ];

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    const loadNotifications = () =>
      Promise.all([
        getPendingAccounts(),
        getPendingInvoices(),
        getPendingAvoirs(),
        getAdminPointFollowUpCases("open"),
        getAdminRedemptions(),
      ])
      .then(([accounts, invoices, avoirs, pointFollowUps, redemptions]) => {
        if (active) {
          setNotifications({
            pending: accounts.users.length,
            invoices: invoices.invoices.length,
            avoirs: avoirs.avoirs.length,
            pointFollowUps: pointFollowUps.cases.length,
            redemptions: redemptions.redemptions.filter((item) => item.status === "en_cours").length,
          });
        }
      })
      .catch((error) => {
        console.error("Failed to load admin notification counts:", error);
      });
    void loadNotifications();
    const interval = window.setInterval(() => void loadNotifications(), 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [location.pathname]);

  function notificationCount(path: string) {
    if (path === "/admin/comptes-en-attente") return notifications.pending;
    if (path === "/admin/factures") return notifications.invoices;
    if (path === "/admin/avoirs") return notifications.avoirs;
    if (path === "/admin/suivi-jetons") return notifications.pointFollowUps;
    if (path === "/admin/echanges") return notifications.redemptions;
    return 0;
  }

  function renderNavLabel(item: (typeof navItems)[number]) {
    const count = notificationCount(item.to);
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate">{item.label}</span>
        {count > 0 ? (
          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
            {count}
          </span>
        ) : null}
      </span>
    );
  }

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-sika-yellow-soft/50 via-canvas to-white">
      <div className="h-1 shrink-0 bg-sika-yellow" />
      <div className="flex flex-1">
        <aside className="relative z-20 hidden w-64 shrink-0 lg:block">
          <div className="absolute inset-y-0 left-0 flex w-64 flex-col overflow-hidden border-r border-sika-yellow/60 bg-gradient-to-b from-sika-yellow-soft via-white to-white shadow-sm">
            <div className="flex items-center justify-center border-b border-sika-yellow/40 px-3 py-4">
              <img
                src="/images/logo-club.png"
                alt={messages.meta.title}
                className="h-auto w-24 shrink-0 object-contain"
              />
            </div>
            <p className="px-4 pt-3 text-xs font-semibold uppercase tracking-wide text-muted">
              {messages.admin.workspace}
            </p>
            <nav className="flex-1 space-y-1 overflow-hidden px-2 py-4" aria-label={messages.nav.main}>
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === "/admin"}
                  title={item.label}
                  className={({ isActive }) => `${navClass(isActive)} px-4`}
                >
                  {renderNavLabel(item)}
                </NavLink>
              ))}
            </nav>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between gap-3 border-b border-sika-yellow/50 bg-gradient-to-r from-sika-yellow-soft/80 via-white to-white px-3 py-2.5 sm:px-5">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink sm:text-base">
                {messages.dashboard.hello},{" "}
                <span className="text-sky-700">{user?.firstName}</span>
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex flex-col items-center gap-0.5 text-[#6C1A1A] hover:opacity-80"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
                  <path
                    d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                  <path
                    d="M14 12H21M18 8l4 4-4 4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="text-xs font-semibold sm:text-sm">{messages.nav.logout}</span>
              </button>
              <button
                type="button"
                className="rounded-md border border-line px-3 py-2 text-sm font-medium lg:hidden"
                onClick={() => setMenuOpen((open) => !open)}
              >
                {messages.nav.menu}
              </button>
            </div>
          </header>
          <div aria-hidden="true" className="h-px shrink-0 bg-gradient-to-r from-sika-red via-sika-yellow to-transparent" />
          <main className="admin-main mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-5 lg:px-8 lg:py-7">
            <Outlet />
          </main>
        </div>
      </div>
      <AuthFooter />

      {menuOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-ink/40"
            aria-label={messages.nav.closeMenu}
            onClick={() => setMenuOpen(false)}
          />
          <div className="relative flex h-full w-72 max-w-[85vw] flex-col border-r border-sika-yellow/50 bg-gradient-to-b from-sika-yellow-soft via-white to-white shadow-xl">
            <div className="flex items-center justify-center gap-2 border-b border-sika-yellow/40 px-4 py-4">
              <div className="text-center">
                <img src="/images/logo-club.png" alt={messages.meta.title} className="mx-auto h-auto w-24 object-contain" />
                <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted">{messages.admin.workspace}</p>
              </div>
            </div>
            <nav className="flex-1 space-y-1 px-3 py-4" aria-label={messages.nav.main}>
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === "/admin"}
                  className={({ isActive }) => `${navClass(isActive)} px-4`}
                >
                  {renderNavLabel(item)}
                </NavLink>
              ))}
            </nav>
          </div>
        </div>
      ) : null}
    </div>
  );
}
