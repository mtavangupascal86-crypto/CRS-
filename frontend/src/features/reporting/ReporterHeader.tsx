import { ClipboardList, FilePlus2, ShieldCheck } from "lucide-react";
import type { CampusUser } from "../../lib/api";
import UserAccountMenu from "../account/UserAccountMenu";
import { useLanguage } from "../language/LanguageProvider";

type ReporterView = "report" | "dashboard";

interface ReporterHeaderProps {
  user: CampusUser;
  token: string;
  activeView: ReporterView;
  onUserUpdated: (user: CampusUser) => void;
  onNavigate: (view: ReporterView) => void;
  onLogout: () => void;
}

export default function ReporterHeader({ user, token, activeView, onNavigate, onUserUpdated, onLogout }: ReporterHeaderProps) {
  const { t } = useLanguage();
  return (
    <header className="app-header border-b border-slate-200/80 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:min-h-[72px] sm:px-7 sm:py-0">
        <a className="flex items-center gap-3" href="/" aria-label={t("CIVE Campus Care mwanzo")}>
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#2563eb] text-white shadow-sm">
            <ShieldCheck size={21} aria-hidden="true" />
          </span>
          <span>
            <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#1d4ed8]">{t("UDOM · CIVE")}</span>
            <span className="block text-sm font-bold text-slate-800">{t("Campus Care")}</span>
          </span>
        </a>

        <nav aria-label={t("Menyu ya reporter")} className="order-3 grid basis-full grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:order-none sm:basis-auto">
          <button
            aria-current={activeView === "report" ? "page" : undefined}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold transition ${
              activeView === "report" ? "bg-white text-[#1d4ed8] shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
            onClick={() => onNavigate("report")}
            type="button"
          >
            <FilePlus2 size={16} aria-hidden="true" />
            {t("Ripoti tatizo")}
          </button>
          <button
            aria-current={activeView === "dashboard" ? "page" : undefined}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold transition ${
              activeView === "dashboard" ? "bg-white text-[#1d4ed8] shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
            onClick={() => onNavigate("dashboard")}
            type="button"
          >
            <ClipboardList size={16} aria-hidden="true" />
            {t("Ripoti zangu")}
          </button>
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <UserAccountMenu onLogout={onLogout} onUserUpdated={onUserUpdated} token={token} user={user} />
        </div>
      </div>
    </header>
  );
}
