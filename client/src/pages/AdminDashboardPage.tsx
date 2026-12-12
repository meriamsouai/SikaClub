import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Alert } from "../components/Alert";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { useLanguage } from "../context/LanguageContext";
import { ApiError, getAdminDashboardStats } from "../lib/api";
import { formatPoints, formatTnd } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { AdminDashboardStats } from "../types";

type StatTone = "yellow" | "red" | "green" | "blue" | "slate";

type StatCardProps = {
  label: string;
  value: string;
  detail?: string;
  tone: StatTone;
  href?: string;
};

const toneClasses: Record<StatTone, string> = {
  yellow: "border-sika-yellow/60 bg-gradient-to-br from-sika-yellow-soft to-white text-sika-red-dark",
  red: "border-red-200 bg-gradient-to-br from-red-50 to-white text-red-800",
  green: "border-emerald-200 bg-gradient-to-br from-emerald-50 to-white text-emerald-800",
  blue: "border-sky-200 bg-gradient-to-br from-sky-50 to-white text-sky-800",
  slate: "border-slate-200 bg-gradient-to-br from-slate-100 to-white text-slate-700",
};

function StatCard({ label, value, detail, tone, href }: StatCardProps) {
  const { messages } = useLanguage();
  const content = (
    <div className={`flex h-full flex-col rounded-xl border p-4 shadow-sm transition-all ${
      toneClasses[tone]
    } ${href ? "hover:-translate-y-0.5 hover:shadow-md" : ""}`}>
      <p className="text-xs font-bold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-2 text-3xl font-bold leading-none tabular-nums text-ink">{value}</p>
      {detail ? <p className="mt-2 text-xs leading-5 text-muted">{detail}</p> : null}
      {href ? (
        <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-semibold text-sika-red-dark">
          {messages.admin.dashboardView}
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M4 10h12m-5-5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      ) : null}
    </div>
  );

  return href ? (
    <Link to={href} className="block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sika-red/40">
      {content}
    </Link>
  ) : (
    content
  );
}

function StatSection({
  title,
  total,
  children,
}: {
  title: string;
  total?: number;
  children: ReactNode;
}) {
  const { messages } = useLanguage();

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3 border-b border-sika-yellow/50 pb-2">
        <h2 className="text-lg font-bold tracking-tight text-ink">{title}</h2>
        {total !== undefined ? (
          <span className="rounded-full bg-sika-yellow-soft px-3 py-1 text-xs font-bold tabular-nums text-sika-red-dark">
            {total} {messages.admin.dashboardTotalCount}
          </span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function AdminDashboardPage() {
  const { locale, messages } = useLanguage();
  const copy = messages.admin;
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      setStats(await getAdminDashboardStats());
    } catch (err) {
      setError(
        err instanceof ApiError
          ? translateError(err.code, err.message, messages)
          : copy.dashboardLoadFailed,
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [copy.dashboardLoadFailed, messages]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <AdminPageHeader title={copy.dashboard} description={copy.dashboardDescription} />

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => void load(true)}
          disabled={loading || refreshing}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-sika-yellow/60 bg-white px-3.5 text-sm font-semibold text-sika-red-dark shadow-sm transition hover:bg-sika-yellow-soft disabled:cursor-not-allowed disabled:opacity-60"
        >
          <svg viewBox="0 0 20 20" className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M16 8a6 6 0 0 0-10-3L4 7m0-4v4h4m-4 5a6 6 0 0 0 10 3l2-2m0 4v-4h-4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {refreshing ? messages.nav.loading : copy.dashboardRefresh}
        </button>
      </div>

      {error ? <Alert>{error}</Alert> : null}

      {loading && !stats ? (
        <div className="rounded-xl border border-sika-yellow/40 bg-white p-6 text-sm text-muted shadow-sm">
          {messages.nav.loading}
        </div>
      ) : stats ? (
        <div className="space-y-7">
          <StatSection title={copy.dashboardInvoiceStats} total={stats.invoices.total}>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label={copy.dashboardPending}
                value={formatPoints(stats.invoices.pending, locale)}
                detail={copy.invoicesPendingTab}
                tone="yellow"
                href="/admin/factures"
              />
              <StatCard
                label={copy.dashboardApproved}
                value={formatPoints(stats.invoices.approved, locale)}
                detail={`${copy.dashboardApprovedRevenue} · ${formatTnd(stats.invoices.approvedAmountCents / 100, locale)}`}
                tone="green"
              />
              <StatCard
                label={copy.dashboardRejected}
                value={formatPoints(stats.invoices.rejected, locale)}
                detail={messages.invoices.statusLabels.rejected}
                tone="red"
              />
              <StatCard
                label={copy.dashboardTotal}
                value={formatPoints(stats.invoices.total, locale)}
                detail={copy.dashboardInvoiceStats}
                tone="blue"
              />
            </div>
          </StatSection>

          <StatSection title={copy.dashboardAccountStats} total={stats.accounts.total}>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <StatCard
                label={copy.dashboardActive}
                value={formatPoints(stats.accounts.approved, locale)}
                detail={copy.statusLabels.approved}
                tone="green"
                href="/admin/clients"
              />
              <StatCard
                label={copy.dashboardPending}
                value={formatPoints(stats.accounts.pending, locale)}
                detail={copy.pending}
                tone="yellow"
                href="/admin/comptes-en-attente"
              />
              <StatCard
                label={copy.dashboardBanned}
                value={formatPoints(stats.accounts.banned, locale)}
                detail={copy.bannedClientsSection}
                tone="red"
                href="/admin/clients"
              />
              <StatCard
                label={copy.dashboardRejected}
                value={formatPoints(stats.accounts.rejected, locale)}
                detail={copy.rejectedClientsSection}
                tone="slate"
                href="/admin/clients"
              />
              <StatCard
                label={copy.dashboardDisabled}
                value={formatPoints(stats.accounts.disabled, locale)}
                detail={copy.statusLabels.disabled}
                tone="blue"
                href="/admin/clients"
              />
              <StatCard
                label={copy.dashboardTotal}
                value={formatPoints(stats.accounts.total, locale)}
                detail={copy.dashboardAccountStats}
                tone="yellow"
                href="/admin/clients"
              />
            </div>
          </StatSection>

          <StatSection title={copy.dashboardRedemptionStats} total={stats.redemptions.total}>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label={copy.dashboardInProgress}
                value={formatPoints(stats.redemptions.inProgress, locale)}
                detail={copy.dashboardRedemptionStats}
                tone="yellow"
                href="/admin/echanges"
              />
              <StatCard
                label={copy.dashboardClaimed}
                value={formatPoints(stats.redemptions.claimed, locale)}
                detail={messages.gifts.statusLabels.claimed}
                tone="green"
                href="/admin/echanges"
              />
              <StatCard
                label={copy.dashboardCancelled}
                value={formatPoints(stats.redemptions.cancelled, locale)}
                detail={messages.gifts.statusLabels.cancelled}
                tone="red"
                href="/admin/echanges"
              />
              <StatCard
                label={copy.dashboardPointsInCirculation}
                value={formatPoints(stats.points.inCirculationCents / 100, locale)}
                detail={copy.pointsShort}
                tone="blue"
                href="/admin/clients"
              />
            </div>
          </StatSection>

          <section className="rounded-xl border border-sika-yellow/50 bg-gradient-to-r from-sika-yellow-soft/70 to-white p-4 shadow-sm sm:p-5">
            <h2 className="font-bold text-ink">{copy.dashboardQuickActions}</h2>
            {stats.accounts.pending === 0 &&
            stats.invoices.pending === 0 &&
            stats.redemptions.inProgress === 0 ? (
              <p className="mt-2 text-sm text-emerald-800">{copy.dashboardNoPendingWork}</p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                to="/admin/comptes-en-attente"
                className="inline-flex min-h-10 items-center rounded-lg bg-sika-red px-4 text-sm font-semibold text-white transition hover:bg-sika-red-dark"
              >
                {copy.pending} · {formatPoints(stats.accounts.pending, locale)}
              </Link>
              <Link
                to="/admin/factures"
                className="inline-flex min-h-10 items-center rounded-lg border border-sika-yellow/70 bg-white px-4 text-sm font-semibold text-sika-red-dark transition hover:bg-sika-yellow-soft"
              >
                {copy.invoicesPendingTab} · {formatPoints(stats.invoices.pending, locale)}
              </Link>
              <Link
                to="/admin/echanges"
                className="inline-flex min-h-10 items-center rounded-lg border border-sika-yellow/70 bg-white px-4 text-sm font-semibold text-sika-red-dark transition hover:bg-sika-yellow-soft"
              >
                {messages.admin.redemptions} · {formatPoints(stats.redemptions.inProgress, locale)}
              </Link>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
