type AdminPageTabsProps = {
  formLabel: string;
  listLabel: string;
  active: "form" | "list";
  onChange: (tab: "form" | "list") => void;
};

export function AdminPageTabs({ formLabel, listLabel, active, onChange }: AdminPageTabsProps) {
  return (
    <div
      className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-sika-yellow/50 bg-sika-yellow-soft/70 p-1.5 shadow-sm"
      role="tablist"
    >
      <button
        type="button"
        role="tab"
        aria-selected={active === "form"}
        onClick={() => onChange("form")}
        className={`shrink-0 rounded-lg px-4 py-2.5 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C1A1A]/30 ${
          active === "form"
            ? "bg-white text-[#6C1A1A] shadow-sm ring-1 ring-[#6C1A1A]/20"
            : "text-muted hover:bg-white/70 hover:text-[#6C1A1A]"
        }`}
      >
        {formLabel}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={active === "list"}
        onClick={() => onChange("list")}
        className={`shrink-0 rounded-lg px-4 py-2.5 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C1A1A]/30 ${
          active === "list"
            ? "bg-white text-[#6C1A1A] shadow-sm ring-1 ring-[#6C1A1A]/20"
            : "text-muted hover:bg-white/70 hover:text-[#6C1A1A]"
        }`}
      >
        {listLabel}
      </button>
    </div>
  );
}
