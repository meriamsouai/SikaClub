import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Alert } from "../components/Alert";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { useLanguage } from "../context/LanguageContext";
import { ApiError, getAdminClientDetails, resolveMediaUrl } from "../lib/api";
import { formatPoints, formatTnd } from "../lib/format";
import { translateError } from "../i18n/translations";
import type { AdminClientDetails, InvoiceStatus, RedemptionStatus } from "../types";

function statusClass(status: InvoiceStatus | RedemptionStatus | string) {
  if (status === "approved" || status === "claimed") {
    return "bg-emerald-50 text-emerald-800";
  }
  if (status === "rejected" || status === "cancelled" || status === "banned") {
    return "bg-red-50 text-red-800";
  }
  return "bg-amber-50 text-amber-800";
}

function dateTime(value: string) {
  return new Date(value).toLocaleString("fr-FR");
}

function dateOnly(value: string) {
  return new Date(value).toLocaleDateString("fr-FR");
}

export function AdminClientDetailPage() {
  const { id = "" } = useParams();
  const { locale, messages } = useLanguage();
  const copy = messages.admin;
  const [details, setDetails] = useState<AdminClientDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) {
      setError(copy.loadFailed);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      setDetails(await getAdminClientDetails(id));
    } catch (err) {
      setError(err instanceof ApiError ? translateError(err.code, err.message, messages) : copy.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [copy.loadFailed, id, messages]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-5">
        <AdminPageHeader
          title={copy.clientDetailTitle}
          description=""
          backTo="/admin/clients"
          backLabel={copy.backToClients}
        />
        <div className="rounded-xl border border-sika-yellow/40 bg-gradient-to-r from-sika-yellow-soft/50 to-white p-5 text-sm text-muted shadow-sm">
          {messages.nav.loading}
        </div>
      </div>
    );
  }

  if (error || !details) {
    return (
      <div className="space-y-5">
        <AdminPageHeader
          title={copy.clientDetailTitle}
          description=""
          backTo="/admin/clients"
          backLabel={copy.backToClients}
        />
        <Alert>{error ?? copy.loadFailed}</Alert>
      </div>
    );
  }

  const { user, invoices, redemptions, pointEntries, auditEvents } = details;
  const empty = messages.invoices.adminNoteEmpty;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={`${user.firstName} ${user.surname}`}
        description={`${copy.clientDetailTitle} · ${user.companyName}`}
        backTo="/admin/clients"
        backLabel={copy.backToClients}
      />
      <div className="-mt-4 flex justify-end">
        <span className={`inline-flex w-fit rounded-full px-3 py-1 text-sm font-semibold ${statusClass(user.status)}`}>
          {copy.statusLabels[user.status]}
        </span>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label={copy.accountDetails}>
        <div className="rounded-xl border border-sika-yellow/40 bg-gradient-to-br from-white to-sika-yellow-soft/35 p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{messages.auth.email}</p>
          <p className="mt-1 break-all font-medium text-ink">{user.email}</p>
        </div>
        <div className="rounded-xl border border-sika-yellow/40 bg-gradient-to-br from-white to-sika-yellow-soft/35 p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{messages.auth.phone}</p>
          <p className="mt-1 font-medium text-ink">{user.phone || empty}</p>
        </div>
        <div className="rounded-xl border border-sika-red/20 bg-gradient-to-br from-white to-red-50/60 p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{copy.currentBalance}</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-sika-red">
            {formatPoints(user.totalPoints, locale)} {copy.pointsShort}
          </p>
        </div>
        <div className="rounded-xl border border-sika-yellow/40 bg-gradient-to-br from-white to-sika-yellow-soft/35 p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{copy.joinedOn}</p>
          <p className="mt-1 font-medium text-ink">{dateOnly(user.createdAt)}</p>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-sika-yellow/40 bg-white shadow-sm">
        <div className="border-b border-sika-yellow/30 bg-sika-yellow-soft/60 px-4 py-3">
          <h2 className="font-semibold text-ink">{copy.invoiceHistory} ({invoices.length})</h2>
        </div>
        {invoices.length === 0 ? (
          <p className="px-4 py-5 text-sm text-muted">{copy.noClientInvoices}</p>
        ) : (
          <div className="divide-y divide-line">
            {invoices.map((invoice) => (
              <article key={invoice.id} className="space-y-3 p-4">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                  <div>
                    <p className="font-semibold text-ink">{invoice.reference}</p>
                    <p className="mt-0.5 text-sm text-muted">
                      {messages.invoices.date}:{" "}
                      {invoice.invoiceDate ? dateOnly(invoice.invoiceDate) : messages.invoices.datePending} ·{" "}
                      {invoice.distributor}
                    </p>
                  </div>
                  <span className={`inline-flex w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(invoice.status)}`}>
                    {messages.invoices.statusLabels[invoice.status]}
                  </span>
                </div>
                <div className="grid gap-2 text-sm sm:grid-cols-3">
                  <p>
                    <span className="text-muted">{copy.billedAmount}: </span>
                    <span className="font-medium">{invoice.billedAmountCents === undefined ? empty : formatTnd(invoice.billedAmountCents / 100, locale)}</span>
                  </p>
                  <p>
                    <span className="text-muted">{copy.pointsAwarded}: </span>
                    <span className="font-semibold tabular-nums text-sika-red">
                      {formatPoints(invoice.pointsAwarded, locale)}
                    </span>
                  </p>
                  <p>
                    <span className="text-muted">{copy.updatedOn}: </span>
                    <span>{dateTime(invoice.updatedAt)}</span>
                  </p>
                </div>
                <div className="text-sm">
                  <p className="font-medium text-ink">{messages.invoices.products}</p>
                  <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-muted">
                    {invoice.products.map((product, index) => (
                      <li key={`${product.productId}-${index}`}>
                        {product.productName} · {product.quantity} {product.quantityUnit} · {product.distributor}
                      </li>
                    ))}
                  </ul>
                </div>
                {invoice.adminNote ? (
                  <p className="rounded-md bg-canvas px-3 py-2 text-sm">
                    <span className="font-medium">{messages.invoices.adminNote}: </span>
                    {invoice.adminNote}
                  </p>
                ) : null}
                {invoice.clientProblemReport ? (
                  <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <span className="font-medium">{copy.clientReport}: </span>
                    {invoice.clientProblemReport}
                  </p>
                ) : null}
                {invoice.fileUrls.length > 0 ? (
                  <div className="space-y-1 text-sm">
                    <p className="font-medium text-ink">{copy.invoiceDocuments}</p>
                    <div className="flex flex-wrap gap-3">
                      {invoice.fileUrls.map((url, index) => (
                        <a
                          key={`${url}-${index}`}
                          href={resolveMediaUrl(url)}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-sika-red-dark underline underline-offset-2"
                        >
                          {messages.invoices.viewFileN.replace("{n}", String(index + 1))}
                        </a>
                      ))}
                    </div>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border border-sika-yellow/40 bg-white shadow-sm">
        <div className="border-b border-sika-yellow/30 bg-sika-yellow-soft/60 px-4 py-3">
          <h2 className="font-semibold text-ink">{copy.redemptionHistory} ({redemptions.length})</h2>
        </div>
        {redemptions.length === 0 ? (
          <p className="px-4 py-5 text-sm text-muted">{copy.noClientRedemptions}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[48rem] w-full text-left text-sm">
              <thead className="border-b border-line bg-canvas text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3">{messages.gifts.redemptionReference}</th>
                  <th className="px-4 py-3">{messages.gifts.redemptionGift}</th>
                  <th className="px-4 py-3">{messages.gifts.redemptionPoints}</th>
                  <th className="px-4 py-3">{copy.giftValue}</th>
                  <th className="px-4 py-3">{messages.gifts.redemptionStatus}</th>
                  <th className="px-4 py-3">{copy.updatedOn}</th>
                </tr>
              </thead>
              <tbody>
                {redemptions.map((redemption) => (
                  <tr key={redemption.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3 font-semibold text-sika-red">{redemption.reference}</td>
                    <td className="px-4 py-3">{redemption.giftName}</td>
                    <td className="px-4 py-3 tabular-nums">{formatPoints(redemption.pointsSpent, locale)}</td>
                    <td className="px-4 py-3">{formatTnd(redemption.giftValueTnd, locale)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(redemption.status)}`}>
                        {messages.gifts.statusLabels[redemption.status]}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{dateTime(redemption.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border border-sika-yellow/40 bg-white shadow-sm">
        <div className="border-b border-sika-yellow/30 bg-sika-yellow-soft/60 px-4 py-3">
          <h2 className="font-semibold text-ink">{copy.pointHistory} ({pointEntries.length})</h2>
        </div>
        {pointEntries.length === 0 ? (
          <p className="px-4 py-5 text-sm text-muted">{copy.noClientPointEntries}</p>
        ) : (
          <ul className="divide-y divide-line">
            {pointEntries.map((entry) => (
              <li key={entry.id} className="flex flex-col justify-between gap-2 px-4 py-3 sm:flex-row sm:items-center">
                <div>
                  <p className="font-medium text-ink">{entry.label}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {dateTime(entry.createdAt)}
                    {entry.year ? ` · ${entry.year}` : ""}
                    {entry.expiresOn ? ` · ${copy.pointExpiry} ${dateOnly(entry.expiresOn)}` : ""}
                  </p>
                </div>
                <span className={`font-semibold tabular-nums ${entry.points >= 0 ? "text-emerald-700" : "text-red-700"}`}>
                  {entry.points > 0 ? "+" : ""}
                  {formatPoints(entry.points, locale)} {copy.pointsShort}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border border-sika-yellow/40 bg-white shadow-sm">
        <div className="border-b border-sika-yellow/30 bg-sika-yellow-soft/60 px-4 py-3">
          <h2 className="font-semibold text-ink">{copy.adminHistory} ({auditEvents.length})</h2>
        </div>
        {auditEvents.length === 0 ? (
          <p className="px-4 py-5 text-sm text-muted">{copy.noClientAdminEvents}</p>
        ) : (
          <ul className="divide-y divide-line">
            {auditEvents.map((event) => (
              <li key={event.id} className="flex flex-col justify-between gap-1 px-4 py-3 sm:flex-row sm:items-center">
                <div>
                  <p className="font-medium text-ink">{event.summary}</p>
                  <p className="mt-0.5 text-xs text-muted">{event.actorEmail} · {event.action}</p>
                </div>
                <time className="whitespace-nowrap text-sm text-muted">{dateTime(event.createdAt)}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
