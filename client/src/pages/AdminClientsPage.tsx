import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { AdminPageTabs } from "../components/AdminPageTabs";
import { Alert } from "../components/Alert";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useLanguage } from "../context/LanguageContext";
import {
  ApiError,
  banClient,
  getClients,
  getLeaderboard,
  unbanClient,
} from "../lib/api";
import { formatPoints } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { PublicUser } from "../types";

type LeaderboardUser = PublicUser & {
  rank: number;
  lifetimePoints: number;
  currentPoints: number;
};

type ClientSort = "name" | "status";
type ClientGroupTone = "active" | "banned" | "rejected";

const clientGroupClasses: Record<ClientGroupTone, { section: string; heading: string; count: string }> = {
  active: {
    section: "border-emerald-200",
    heading: "bg-emerald-50 text-emerald-900",
    count: "bg-white text-emerald-800",
  },
  banned: {
    section: "border-red-200",
    heading: "bg-red-50 text-red-900",
    count: "bg-white text-red-800",
  },
  rejected: {
    section: "border-amber-200",
    heading: "bg-amber-50 text-amber-900",
    count: "bg-white text-amber-800",
  },
};

function matchesQuery(user: PublicUser, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    user.firstName,
    user.surname,
    `${user.firstName} ${user.surname}`,
    user.companyName,
    user.email,
    user.phone,
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

function fullName(user: PublicUser) {
  return `${user.firstName} ${user.surname}`.trim();
}

function statusBadgeClass(status: PublicUser["status"]) {
  if (status === "approved") return "bg-emerald-50 text-emerald-800";
  if (status === "banned") return "bg-red-50 text-red-800";
  if (status === "rejected") return "bg-amber-50 text-amber-900";
  if (status === "pending") return "bg-sky-50 text-sky-800";
  return "bg-slate-100 text-slate-700";
}

function sortClients(list: PublicUser[], sortBy: ClientSort) {
  const collator = new Intl.Collator("fr", { sensitivity: "base" });
  return [...list].sort((a, b) => {
    if (sortBy === "status") {
      const statusCmp = collator.compare(a.status, b.status);
      if (statusCmp !== 0) return statusCmp;
    }
    return collator.compare(fullName(a), fullName(b));
  });
}

export function AdminClientsPage() {
  const { locale, messages } = useLanguage();
  const copy = messages.admin;
  const [tab, setTab] = useState<"form" | "list">("form");
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardUser[]>([]);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<ClientSort>("name");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [banTarget, setBanTarget] = useState<PublicUser | null>(null);
  const [banBusy, setBanBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [clientsResult, leaderboardResult] = await Promise.all([getClients(), getLeaderboard()]);
      setUsers(clientsResult.users);
      setLeaderboard(leaderboardResult.users);
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [copy.loadFailed, messages]);

  useEffect(() => {
    void load();
  }, [load]);

  const { activeUsers, bannedUsers, rejectedUsers } = useMemo(() => {
    const matched = users.filter((user) => matchesQuery(user, query));
    const active = sortClients(
      matched.filter((user) => user.status !== "banned" && user.status !== "rejected"),
      sortBy,
    );
    const banned = sortClients(
      matched.filter((user) => user.status === "banned"),
      sortBy === "status" ? "name" : sortBy,
    );
    const rejected = sortClients(
      matched.filter((user) => user.status === "rejected"),
      sortBy === "status" ? "name" : sortBy,
    );
    return { activeUsers: active, bannedUsers: banned, rejectedUsers: rejected };
  }, [users, query, sortBy]);

  async function confirmBanToggle() {
    if (!banTarget) return;
    const isBanned = banTarget.status === "banned";
    setBanBusy(true);
    setError(null);
    setMessage(null);
    try {
      if (isBanned) {
        const result = await unbanClient(banTarget.id);
        setMessage(result.message || copy.clientUnbanned);
      } else if (banTarget.status === "approved") {
        const result = await banClient(banTarget.id);
        setMessage(result.message || copy.clientBanned);
      }
      setBanTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.actionFailed);
    } finally {
      setBanBusy(false);
    }
  }

  function renderClientRows(list: PublicUser[]): ReactNode {
    return list.map((user) => (
      <tr key={user.id} className="border-b border-line/80 transition-colors last:border-0 hover:bg-sika-yellow-soft/45">
          <td className="px-4 py-3 font-medium text-ink">
            {user.firstName} {user.surname}
          </td>
          <td className="px-4 py-3">{user.companyName}</td>
          <td className="px-4 py-3">{user.email}</td>
          <td className="px-4 py-3">{user.phone}</td>
          <td className="px-4 py-3">
            <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusBadgeClass(user.status)}`}>
              {copy.statusLabels[user.status]}
            </span>
          </td>
          <td className="px-4 py-3 font-semibold tabular-nums text-sika-red">
            {formatPoints(user.totalPoints, locale)}
          </td>
          <td className="px-4 py-3">
            <div className="flex flex-wrap gap-3">
              <Link
                to={`/admin/clients/${user.id}`}
                className="inline-flex min-h-9 items-center rounded-lg border border-sika-yellow/60 bg-white px-3 text-sm font-semibold text-sika-red-dark shadow-sm transition hover:border-sika-red/30 hover:bg-sika-yellow-soft"
              >
                {copy.clientDetails}
              </Link>
              {user.status === "approved" || user.status === "banned" ? (
                <button
                  type="button"
                  onClick={() => setBanTarget(user)}
                  title={user.status === "banned" ? copy.unbanClient : copy.banClient}
                  aria-label={user.status === "banned" ? copy.unbanClient : copy.banClient}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-md border transition-colors ${
                    user.status === "banned"
                      ? "border-emerald-600/40 text-emerald-700 hover:bg-emerald-50"
                      : "border-sika-red/40 text-sika-red hover:bg-sika-red/5"
                  }`}
                >
                  {user.status === "banned" ? (
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="9" />
                      <path d="M9 12l2 2 4-4" />
                    </svg>
                  ) : (
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="9" />
                      <path d="M5.6 5.6l12.8 12.8" />
                    </svg>
                  )}
                </button>
              ) : null}
            </div>
          </td>
        </tr>
    ));
  }

  function renderClientGroup(
    list: PublicUser[],
    title: string,
    tone: ClientGroupTone,
  ): ReactNode {
    if (list.length === 0) return null;
    const styles = clientGroupClasses[tone];

    return (
      <section className={`overflow-hidden rounded-xl border bg-white shadow-sm ${styles.section}`}>
        <div className={`flex items-center justify-between gap-3 border-b border-line/60 px-4 py-3 ${styles.heading}`}>
          <h2 className="font-semibold">{title}</h2>
          <span className={`rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${styles.count}`}>
            {list.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[68rem] w-full text-left text-sm">
            <thead className="border-b border-line bg-sika-yellow-soft/70 text-[11px] uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3">{copy.name}</th>
                <th className="px-4 py-3">{messages.auth.company}</th>
                <th className="px-4 py-3">{messages.auth.email}</th>
                <th className="px-4 py-3">{messages.auth.phone}</th>
                <th className="px-4 py-3">{copy.status}</th>
                <th className="px-4 py-3">{copy.pointsCurrent}</th>
                <th className="px-4 py-3">{copy.actions}</th>
              </tr>
            </thead>
            <tbody>{renderClientRows(list)}</tbody>
          </table>
        </div>
      </section>
    );
  }

  const hasResults = activeUsers.length > 0 || bannedUsers.length > 0 || rejectedUsers.length > 0;
  const banIsUnban = banTarget?.status === "banned";

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={copy.clients}
        description={copy.clientsDescription}
        backTo="/admin"
        backLabel={copy.backToDashboard}
      />

      <AdminPageTabs
        formLabel={copy.tabClients}
        listLabel={copy.tabLeaderboard}
        active={tab}
        onChange={setTab}
      />

      {error ? <Alert>{error}</Alert> : null}
      {message ? <Alert tone="warning">{message}</Alert> : null}

      {tab === "form" ? (
        <div className="space-y-6">
          <div className="flex flex-col gap-4 rounded-xl border border-sika-yellow/40 bg-gradient-to-r from-sika-yellow-soft/70 to-white p-4 shadow-sm sm:flex-row sm:items-end">
            <label className="block max-w-xl flex-1 text-sm font-medium text-ink">
              {copy.searchClients}
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={copy.searchClientsPlaceholder}
                className="mt-1.5 h-11 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-sika-red focus:ring-2 focus:ring-sika-red/20"
              />
            </label>
            <label className="block text-sm font-medium text-ink sm:w-56">
              {copy.sortBy}
              <select
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as ClientSort)}
                className="mt-1.5 h-11 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink outline-none focus:border-sika-red focus:ring-2 focus:ring-sika-red/20"
              >
                <option value="name">{copy.sortByName}</option>
                <option value="status">{copy.sortByStatus}</option>
              </select>
            </label>
          </div>
          {loading ? (
            <p className="text-sm text-muted">{messages.nav.loading}</p>
          ) : !hasResults ? (
            <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">
              {users.length === 0 ? copy.noClients : copy.noSearchResults}
            </p>
          ) : (
            <div className="space-y-5">
              {renderClientGroup(activeUsers, copy.activeClientsSection, "active")}
              {renderClientGroup(bannedUsers, copy.bannedClientsSection, "banned")}
              {renderClientGroup(rejectedUsers, copy.rejectedClientsSection, "rejected")}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">{copy.leaderboardDescription}</p>
          {loading ? (
            <p className="text-sm text-muted">{messages.nav.loading}</p>
          ) : leaderboard.length === 0 ? (
            <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">{copy.noLeaderboard}</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-sika-yellow/40 bg-white shadow-sm">
              <table className="min-w-[44rem] w-full text-left text-sm">
                <thead className="border-b border-line bg-canvas text-[11px] uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3">{copy.rank}</th>
                    <th className="px-4 py-3">{copy.name}</th>
                    <th className="px-4 py-3">{messages.auth.company}</th>
                    <th className="px-4 py-3">{copy.pointsLifetime}</th>
                    <th className="px-4 py-3">{copy.pointsCurrent}</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.map((user) => (
                    <tr key={user.id} className="border-b border-line last:border-0">
                      <td className="px-4 py-3 font-bold text-sika-red">{user.rank}</td>
                      <td className="px-4 py-3 font-medium text-ink">
                        {user.firstName} {user.surname}
                      </td>
                      <td className="px-4 py-3">{user.companyName}</td>
                      <td className="px-4 py-3 font-semibold tabular-nums text-sika-red">
                        {formatPoints(user.lifetimePoints, locale)}
                      </td>
                      <td className="px-4 py-3 font-semibold tabular-nums">
                        {formatPoints(user.currentPoints, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(banTarget)}
        title={messages.admin.confirmTitle}
        message={banIsUnban ? copy.unbanConfirm : copy.banConfirm}
        confirmLabel={banIsUnban ? copy.unbanClient : copy.banClient}
        cancelLabel={copy.cancel}
        busy={banBusy}
        tone={banIsUnban ? "primary" : "danger"}
        onCancel={() => {
          if (!banBusy) setBanTarget(null);
        }}
        onConfirm={() => void confirmBanToggle()}
      />
    </div>
  );
}
