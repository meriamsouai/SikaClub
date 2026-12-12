import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";

type AdminPageHeaderProps = {
  title: string;
  description: string;
  backTo?: string;
  backLabel?: string;
};

export function AdminPageHeader({ title, description, backTo, backLabel }: AdminPageHeaderProps) {
  const { messages } = useLanguage();

  return (
    <header className="relative overflow-hidden rounded-2xl border border-sika-yellow/60 bg-gradient-to-r from-sika-yellow-soft via-white to-white px-5 py-5 shadow-sm sm:px-7 sm:py-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-sika-red/5 blur-2xl"
      />
      <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <div className="mb-2 flex items-center gap-2">
            <span aria-hidden="true" className="h-1 w-7 rounded-full bg-sika-red" />
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-sika-red-dark">
              {messages.admin.workspace}
            </p>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
          {description ? <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">{description}</p> : null}
        </div>
        {backTo && backLabel ? (
          <Link
            to={backTo}
            className="inline-flex min-h-10 shrink-0 items-center gap-2 self-start rounded-lg border border-sika-yellow/70 bg-white px-3.5 text-sm font-semibold text-sika-red-dark shadow-sm transition hover:border-sika-red/30 hover:bg-sika-yellow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sika-red/30 sm:self-center"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {backLabel}
          </Link>
        ) : null}
      </div>
    </header>
  );
}
