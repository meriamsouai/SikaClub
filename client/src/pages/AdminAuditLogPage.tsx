import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { Alert } from "../components/Alert";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { ApiError, getAuditLogs } from "../lib/api";
import { isSuperAdmin } from "../lib/roles";
import { translateError } from "../i18n/translations";
import type { PublicAdminAuditLog } from "../types";

export function AdminAuditLogPage() {
  const { user } = useAuth();
  const { messages } = useLanguage();
  const copy = messages.admin;
  const [entries, setEntries] = useState<PublicAdminAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getAuditLogs(200);
      setEntries(result.entries);
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [copy.loadFailed, messages]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isSuperAdmin(user?.role)) {
    return <Navigate to="/admin" replace />;
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={copy.auditLog}
        description={copy.auditLogDescription}
        backTo="/admin"
        backLabel={copy.backToDashboard}
      />

      {error ? <Alert>{error}</Alert> : null}

      {loading ? (
        <p className="text-sm text-muted">{messages.nav.loading}</p>
      ) : entries.length === 0 ? (
        <p className="rounded-lg border border-line bg-white px-5 py-6 text-sm text-muted">{copy.noAuditLogs}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-sika-yellow/40 bg-white shadow-sm">
          <table className="min-w-[44rem] w-full text-left text-sm">
            <thead className="border-b border-line bg-canvas text-[11px] uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3">{copy.auditWhen}</th>
                <th className="px-4 py-3">{copy.auditActor}</th>
                <th className="px-4 py-3">{copy.auditAction}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-b border-line/80 last:border-0 align-top transition-colors hover:bg-sika-yellow-soft/50">
                  <td className="whitespace-nowrap px-3 py-2.5 text-muted">
                    {new Date(entry.createdAt).toLocaleString("fr-FR")}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="font-medium text-ink">{entry.actorEmail}</span>
                    <span className="mt-0.5 block text-xs text-muted">{entry.actorRole}</span>
                  </td>
                  <td className="px-3 py-2.5">
                    <p className="text-ink">{entry.summary}</p>
                    <p className="mt-0.5 text-xs text-muted">{entry.action}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
