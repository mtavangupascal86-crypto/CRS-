import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  ClipboardList,
  Clock3,
  MapPin,
  RefreshCw,
  TicketCheck,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  apiRequest,
  type CampusUser,
  type ReporterTicket,
  type ReporterTicketDetail,
  type TicketStatus,
  type TicketStatusCounts,
} from "../../lib/api";
import ProtectedImage from "../../components/ProtectedImage";
import ReporterHeader from "./ReporterHeader";
import { useLanguage } from "../language/LanguageProvider";

interface ReporterDashboardProps {
  token: string;
  user: CampusUser;
  onUserUpdated: (user: CampusUser) => void;
  onLogout: () => void;
  onNewReport: () => void;
  initialTicketId?: string | null;
  onConsumeInitialTicket?: () => void;
}

type StatusFilter = "ALL" | TicketStatus;

const PAGE_SIZE = 10;
const statusLabels: Record<TicketStatus, string> = {
  SUBMITTED: "Imepokelewa",
  IN_PROGRESS: "Inashughulikiwa",
  RESOLVED: "Imetatuliwa",
  REOPENED: "Imefunguliwa tena",
  CLOSED: "Imefungwa",
};
const statusStyles: Record<TicketStatus, string> = {
  SUBMITTED: "bg-sky-50 text-sky-800 ring-sky-200",
  IN_PROGRESS: "bg-amber-50 text-amber-800 ring-amber-200",
  RESOLVED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  REOPENED: "bg-violet-50 text-violet-800 ring-violet-200",
  CLOSED: "bg-slate-100 text-slate-700 ring-slate-200",
};
const priorityLabels: Record<string, string> = {
  LOW: "Chini",
  MEDIUM: "Kawaida",
  HIGH: "Juu",
  CRITICAL: "Dharura",
};
const unitLabels: Record<string, string> = {
  ESTATES: "Miundombinu",
  ICT: "TEHAMA",
  WARDEN: "Kitengo cha Hosteli",
  SECURITY: "Usalama",
  ENVIRONMENT: "Mazingira",
  ADMIN_OFFICE: "Utawala",
};
const actionLabels: Record<string, string> = {
  CREATED: "Ripoti imewasilishwa",
  STATUS_CHANGED: "Hali ya ripoti imebadilika",
  RESOLVED: "Ripoti imetatuliwa",
  CLOSED: "Mtoa taarifa amefunga ripoti",
  DISPUTED: "Uamuzi umepingwa",
  ESCALATED: "Ripoti imepelekwa ngazi ya juu",
};
const filters: Array<{ value: StatusFilter; label: string }> = [
  { value: "ALL", label: "Zote" },
  { value: "SUBMITTED", label: "Imepokelewa" },
  { value: "IN_PROGRESS", label: "Inashughulikiwa" },
  { value: "REOPENED", label: "Imefunguliwa tena" },
  { value: "RESOLVED", label: "Imetatuliwa" },
  { value: "CLOSED", label: "Imefungwa" },
];

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Imeshindikana kupakia ripoti zako.";
}

function formatDate(value: string, language: "sw" | "en-US"): string {
  return new Intl.DateTimeFormat(language === "sw" ? "sw-TZ" : "en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function getLocationLabel(ticket: ReporterTicket, translate: (text: string) => string): string {
  const building = translate(ticket.location.buildingOrZoneName);
  const spot = ticket.location.specificSpot ? translate(ticket.location.specificSpot) : "";
  return spot && spot !== building ? `${building} · ${spot}` : building;
}

function StatusBadge({ status }: { status: TicketStatus }) {
  const { t } = useLanguage();
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${statusStyles[status]}`}>
      {status === "RESOLVED" || status === "CLOSED" ? (
        <CheckCircle2 size={13} aria-hidden="true" />
      ) : status === "IN_PROGRESS" || status === "REOPENED" ? (
        <Clock3 size={13} aria-hidden="true" />
      ) : (
        <CircleDashed size={13} aria-hidden="true" />
      )}
      {t(statusLabels[status])}
    </span>
  );
}

export default function ReporterDashboard({
  token,
  user,
  onUserUpdated,
  onLogout,
  onNewReport,
  initialTicketId = null,
  onConsumeInitialTicket,
}: ReporterDashboardProps) {
  const { t, tActor, language } = useLanguage();
  const [tickets, setTickets] = useState<ReporterTicket[]>([]);
  const [summary, setSummary] = useState<TicketStatusCounts | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialTicketId);
  const [ticketDetail, setTicketDetail] = useState<ReporterTicketDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");
  const [disputing, setDisputing] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState("");
  const [disputeError, setDisputeError] = useState("");
  const [disputeNotice, setDisputeNotice] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    if (!initialTicketId) return;
    setSelectedTicketId(initialTicketId);
    onConsumeInitialTicket?.();
  }, [initialTicketId, onConsumeInitialTicket]);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setListError("");
    try {
      const query = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (filter !== "ALL") query.set("status", filter);
      const result = await apiRequest<{
        data: ReporterTicket[];
        pagination: { total: number };
        summary?: TicketStatusCounts;
      }>(`/api/tickets/mine?${query}`, { token });
      setTickets(result.data);
      setTotal(result.pagination.total);
      setSummary(result.summary ?? null);
    } catch (error) {
      setListError(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [filter, page, refreshVersion, token]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    setDisputeOpen(false);
    setDisputeReason("");
    setDisputeError("");
    setDisputeNotice("");
  }, [selectedTicketId]);

  useEffect(() => {
    if (!selectedTicketId) {
      setTicketDetail(null);
      setDetailError("");
      return;
    }
    let active = true;
    setDetailLoading(true);
    setDetailError("");
    apiRequest<{ data: ReporterTicketDetail }>(`/api/tickets/${encodeURIComponent(selectedTicketId)}`, { token })
      .then(({ data }) => {
        if (active) setTicketDetail(data);
      })
      .catch((error: unknown) => {
        if (active) setDetailError(getErrorMessage(error));
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshVersion, selectedTicketId, token]);

  const summaryLoading = loading && summary === null;
  const allCount = summary
    ? Object.values(summary).reduce((sum, count) => sum + (count ?? 0), 0)
    : loading
      ? "—"
      : filter === "ALL" && !listError
      ? total
      : "—";
  const activeCount = summary
    ? (summary.SUBMITTED ?? 0) + (summary.IN_PROGRESS ?? 0) + (summary.REOPENED ?? 0)
    : "—";
  const resolvedCount = summary ? (summary.RESOLVED ?? 0) + (summary.CLOSED ?? 0) : "—";
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasNoReports = summary ? allCount === 0 : filter === "ALL" && total === 0;

  function refresh() {
    setRefreshVersion((current) => current + 1);
  }

  async function submitDispute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ticketDetail) return;
    const reason = disputeReason.trim();
    if (reason.length < 10) {
      setDisputeError(t("Sababu iwe na angalau herufi 10."));
      return;
    }
    setDisputing(true);
    setDisputeError("");
    setDisputeNotice("");
    try {
      const result = await apiRequest<{ data: ReporterTicketDetail }>(
        `/api/tickets/${encodeURIComponent(ticketDetail.id)}/dispute`,
        {
          method: "POST",
          token,
          body: JSON.stringify({ dispute_reason: reason }),
        },
      );
      setTicketDetail(result.data);
      setDisputeOpen(false);
      setDisputeReason("");
      setDisputeNotice("Ripoti imefunguliwa tena kwa ufuatiliaji wa haraka.");
      refresh();
    } catch (error) {
      setDisputeError(getErrorMessage(error));
    } finally {
      setDisputing(false);
    }
  }

  async function confirmResolution() {
    if (!ticketDetail || !window.confirm(t("Je, umeridhika kuwa tatizo limetatuliwa na unataka kufunga ripoti?"))) return;
    setClosing(true);
    setCloseError("");
    setDisputeNotice("");
    try {
      const result = await apiRequest<{ data: ReporterTicketDetail }>(
        `/api/tickets/${encodeURIComponent(ticketDetail.id)}/close`,
        { method: "POST", token },
      );
      setTicketDetail(result.data);
      setDisputeNotice("Umeridhia utatuzi na ripoti imefungwa.");
      refresh();
    } catch (error) {
      setCloseError(getErrorMessage(error));
    } finally {
      setClosing(false);
    }
  }

  return (
    <main className="app-canvas page-enter min-h-screen bg-[#f8fafc] pb-10 text-slate-900">
      <ReporterHeader
        activeView="dashboard"
        onLogout={onLogout}
        onNavigate={(view) => view === "report" && onNewReport()}
        onUserUpdated={onUserUpdated}
        token={token}
        user={user}
      />

      <div className="mx-auto max-w-7xl px-4 pt-7 sm:px-7 sm:pt-10">
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#eff6ff] px-3 py-1.5 text-xs font-semibold text-[#2563eb]">
              <span className="h-2 w-2 rounded-full bg-[#2563eb]" />
              {t("AKAUNTI YANGU")}
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.4rem]">{t("Ripoti zangu")}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500 sm:text-base">
              {t("Angalia hali, maelezo na hatua zilizochukuliwa kwa kila ripoti yako.")}
            </p>
          </div>
          <button
            className="ui-button-primary inline-flex min-h-11 shrink-0 items-center justify-center gap-2 self-start whitespace-nowrap rounded-xl bg-[#2563eb] px-4 text-sm font-semibold text-white transition hover:bg-[#1d4ed8] sm:self-auto"
            onClick={onNewReport}
            type="button"
          >
            <TicketCheck size={17} aria-hidden="true" />
            {t("Tuma ripoti mpya")}
          </button>
        </div>

        <section
          aria-busy={summaryLoading}
          aria-label={t("Muhtasari wa ripoti")}
          className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          {[
            { label: "Ripoti zote", value: allCount, icon: ClipboardList, color: "text-[#2563eb]", bg: "bg-[#eff6ff]" },
            { label: "Zinazoshughulikiwa", value: activeCount, icon: Clock3, color: "text-amber-700", bg: "bg-amber-50" },
            { label: "Zilizokamilika", value: resolvedCount, icon: BadgeCheck, color: "text-emerald-700", bg: "bg-emerald-50" },
          ].map(({ label, value, icon: Icon, color, bg }) => (
            <div className="dashboard-stat ui-card flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm" key={label}>
              <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${bg} ${color}`}>
                <Icon size={20} aria-hidden="true" />
              </span>
              <span>
                <span aria-hidden={summaryLoading} className="block text-2xl font-semibold tracking-tight text-slate-900">
                  {summaryLoading ? <span className="block h-7 w-12 animate-pulse rounded bg-slate-100" /> : value}
                </span>
                {summaryLoading && <span className="sr-only">{t("Inapakia takwimu")}</span>}
                <span className="block text-xs font-medium text-slate-500">{t(label)}</span>
              </span>
            </div>
          ))}
        </section>

        {summary === null && !loading && !listError && (
          <p className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
            {t("Takwimu na vichujio vya hali havipatikani kwenye API inayoendesha sasa. Anzisha upya backend ili kutumia toleo jipya.")}
          </p>
        )}

        {selectedTicketId ? (
        <section className="ui-card overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-7">
              <button
                className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-[#1d4ed8] hover:bg-[#eff6ff]"
                onClick={() => setSelectedTicketId(null)}
                type="button"
              >
                <ArrowLeft size={17} aria-hidden="true" />
                {t("Rudi kwenye orodha")}
              </button>
              <button
                aria-label={t("Sasisha maelezo ya ripoti")}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                onClick={refresh}
                type="button"
              >
                <RefreshCw className={detailLoading ? "animate-spin" : ""} size={16} aria-hidden="true" />
              </button>
            </div>

            {detailLoading && !ticketDetail ? (
              <div aria-busy="true" aria-label={t("Inapakia maelezo ya ripoti")} className="grid gap-8 p-5 sm:p-7 lg:grid-cols-[minmax(0,1.15fr)_minmax(280px,0.85fr)]" role="status">
                <div aria-hidden="true" className="animate-pulse">
                  <div className="h-7 w-48 rounded bg-slate-100" />
                  <div className="mt-3 h-4 w-56 rounded bg-slate-100" />
                  <div className="mt-6 grid gap-3 sm:grid-cols-2">
                    {Array.from({ length: 4 }, (_, index) => (
                      <div className="h-20 rounded-xl bg-slate-100" key={index} />
                    ))}
                  </div>
                  <div className="mt-5 h-32 rounded-2xl bg-slate-100" />
                </div>
                <div aria-hidden="true" className="animate-pulse">
                  <div className="h-6 w-40 rounded bg-slate-100" />
                  <div className="mt-5 space-y-4">
                    {Array.from({ length: 3 }, (_, index) => (
                      <div className="flex gap-3" key={index}>
                        <span className="h-5 w-5 shrink-0 rounded-full bg-slate-100" />
                        <span className="h-16 flex-1 rounded-xl bg-slate-100" />
                      </div>
                    ))}
                  </div>
                </div>
                <span className="sr-only">{t("Tunakupakia maelezo ya ripoti...")}</span>
              </div>
            ) : detailError ? (
              <div className="px-5 py-12 text-center sm:px-8">
                <AlertCircle className="mx-auto text-rose-600" size={28} aria-hidden="true" />
                <p className="mt-3 font-semibold">{t("Imeshindikana kupakia maelezo")}</p>
                <p className="mt-1 text-sm text-slate-500">{t(detailError)}</p>
                <button className="mt-5 h-11 rounded-xl bg-[#2563eb] px-4 text-sm font-semibold text-white" onClick={refresh} type="button">
                  {t("Jaribu tena")}
                </button>
              </div>
            ) : ticketDetail ? (
              <div className="grid gap-8 p-5 sm:p-7 lg:grid-cols-[minmax(0,1.15fr)_minmax(280px,0.85fr)]">
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="break-all text-2xl font-bold tracking-tight text-slate-900">{ticketDetail.ticketCode}</h2>
                    <StatusBadge status={ticketDetail.status} />
                  </div>
                    <p className="mt-2 text-sm text-slate-500">
                    {t("Imetumwa")} {formatDate(ticketDetail.createdAt, language)} · {t("Kipaumbele")}: {t(priorityLabels[ticketDetail.priority] ?? ticketDetail.priority)}
                  </p>

                  <div className="mt-6 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("Aina ya tatizo")}</p>
                      <p className="mt-1 text-sm font-semibold text-slate-800">{t(ticketDetail.category.name)}</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("Eneo")}</p>
                      <p className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-slate-800">
                        <MapPin className="mt-0.5 shrink-0 text-[#1d4ed8]" size={15} aria-hidden="true" />
                        {getLocationLabel(ticketDetail, t)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("Kitengo kinachoshughulikia")}</p>
                      <p className="mt-1 text-sm font-semibold text-slate-800">{t(unitLabels[ticketDetail.assignedUnit] ?? ticketDetail.assignedUnit)}</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("Imesasishwa")}</p>
                      <p className="mt-1 text-sm font-semibold text-slate-800">{formatDate(ticketDetail.updatedAt, language)}</p>
                    </div>
                  </div>

                  <div className="mt-5 rounded-2xl border border-slate-200 p-4">
                    <h3 className="text-sm font-semibold text-slate-800">{t("Maelezo ya tatizo")}</h3>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{ticketDetail.description}</p>
                    {ticketDetail.customSpotNote && (
                      <p className="mt-3 rounded-lg bg-[#eff6ff] px-3 py-2 text-xs text-[#334155]">
                        {t("Alama ya karibu")}: {ticketDetail.customSpotNote}
                      </p>
                    )}
                  </div>
                  {ticketDetail.evidenceUrl && (
                    <div className="mt-4 space-y-2">
                      <p className="flex items-center gap-2 rounded-xl bg-[#eff6ff] px-4 py-3 text-xs font-medium text-[#334155]">
                        <BadgeCheck size={16} aria-hidden="true" />
                        {t("Picha ya ushahidi imeambatanishwa na ripoti hii.")}
                      </p>
                      <ProtectedImage alt={t("Picha ya ushahidi")} src={ticketDetail.evidenceUrl} token={token} />
                    </div>
                  )}

                  {disputeNotice && (
                    <p className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">
                      <CheckCircle2 size={16} aria-hidden="true" />
                      {t(disputeNotice)}
                    </p>
                  )}

                  {ticketDetail.status === "RESOLVED" && (
                    <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                            <AlertTriangle size={16} className="shrink-0 text-amber-700" aria-hidden="true" />
                            {t("Hakiki utatuzi wa ripoti")}
                          </h3>
                          <p className="mt-1 text-xs leading-5 text-amber-800">
                            {t("Ikiwa tatizo limerekebishwa, lifunge. Kama bado lipo, pinga utatuzi ili timu ifuatilie tena.")}
                          </p>
                        </div>
                        {!disputeOpen && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
                              disabled={closing || disputing}
                              onClick={() => void confirmResolution()}
                              type="button"
                            >
                              {closing ? <RefreshCw className="animate-spin" size={15} aria-hidden="true" /> : <CheckCircle2 size={15} aria-hidden="true" />}
                              {closing ? t("Inafunga ripoti...") : t("Nimeridhika, funga ripoti")}
                            </button>
                            <button
                              className="min-h-11 shrink-0 rounded-xl border border-amber-300 bg-white px-4 text-xs font-semibold text-amber-950 transition hover:bg-amber-100 disabled:opacity-60"
                              disabled={closing || disputing}
                              onClick={() => {
                                setDisputeOpen(true);
                                setDisputeError("");
                              }}
                              type="button"
                            >
                              {t("Tatizo bado lipo")}
                            </button>
                          </div>
                        )}
                      </div>

                      {closeError && <p className="mt-3 text-xs text-rose-700" role="alert">{t(closeError)}</p>}

                      {disputeOpen && (
                        <form className="mt-4 space-y-3 border-t border-amber-200/80 pt-4" onSubmit={(event) => void submitDispute(event)}>
                          <label className="block">
                            <span className="mb-1.5 block text-xs font-semibold text-amber-950">
                              {t("Sababu ya kupinga (angalau herufi 10)")}
                            </span>
                            <textarea
                              className="min-h-24 w-full rounded-xl border border-amber-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10"
                              maxLength={5000}
                              minLength={10}
                              onChange={(event) => setDisputeReason(event.target.value)}
                              placeholder={t("Mfano: Bomba bado linavuja kwenye sinki la pili.")}
                              required
                              value={disputeReason}
                            />
                          </label>
                          {disputeError && (
                            <p className="flex items-center gap-2 text-xs text-rose-700" role="alert">
                              <AlertCircle size={15} aria-hidden="true" />
                              {t(disputeError)}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <button
                              className="ui-button-primary min-h-11 rounded-xl px-4 text-xs font-semibold text-white disabled:opacity-60"
                              disabled={disputing || disputeReason.trim().length < 10}
                              type="submit"
                            >
                              {disputing ? t("Inatuma pingamizi...") : t("Fungua upya ripoti")}
                            </button>
                            <button
                              className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                              disabled={disputing}
                              onClick={() => {
                                setDisputeOpen(false);
                                setDisputeError("");
                              }}
                              type="button"
                            >
                              {t("Ghairi")}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-lg font-semibold text-slate-900">{t("Historia ya ripoti")}</h3>
                  <p className="mt-1 text-sm text-slate-500">{t("Masasisho na hatua zilizochukuliwa.")}</p>
                  {ticketDetail.history.length > 0 ? (
                    <ol className="mt-5 space-y-0">
                      {ticketDetail.history.map((entry, index) => (
                        <li className="relative flex gap-3 pb-6 last:pb-0" key={entry.id}>
                          {index < ticketDetail.history.length - 1 && (
                            <span className="absolute left-[9px] top-5 h-full w-px bg-slate-200" aria-hidden="true" />
                          )}
                          <span className="relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#eff6ff] text-[#2563eb] ring-4 ring-white">
                            {index === 0 ? <BadgeCheck size={13} aria-hidden="true" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                              <p className="text-sm font-semibold text-slate-800">{t(actionLabels[entry.actionType] ?? entry.actionType)}</p>
                              <time className="text-[11px] text-slate-400">{formatDate(entry.createdAt, language)}</time>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">{tActor(entry.actorDisplayLabel)}</p>
                            <p className="mt-1 text-sm leading-5 text-slate-600">{t(entry.note)}</p>
                            {entry.attachmentUrl && (
                              <div className="mt-3">
                                <ProtectedImage alt={t("Picha ya uthibitisho")} src={entry.attachmentUrl} token={token} />
                              </div>
                            )}
                            {entry.oldStatus && entry.oldStatus !== entry.newStatus && (
                              <p className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                                <span className="text-slate-500">{t(statusLabels[entry.oldStatus])}</span>
                                <ArrowRight size={13} className="text-slate-400" aria-hidden="true" />
                                <span className="font-semibold text-[#1d4ed8]">{t(statusLabels[entry.newStatus])}</span>
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">{t("Bado hakuna masasisho ya ziada.")}</p>
                  )}
                </div>
              </div>
            ) : null}
          </section>
        ) : (
          <section className="ui-card overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm">
            <div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-5 sm:px-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">{t("Orodha ya ripoti")}</h2>
                  <p aria-live="polite" className="mt-1 text-xs text-slate-500">
                    {loading ? t("Tunakagua ripoti zako...") : `${total} ${t(total === 1 ? "ripoti moja" : "ripoti")} ${t("kwenye kichujio hiki")}`}
                  </p>
                </div>
                <button
                  aria-label={t("Sasisha orodha ya ripoti")}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                  onClick={refresh}
                  type="button"
                >
                  <RefreshCw className={loading ? "animate-spin" : ""} size={16} aria-hidden="true" />
                </button>
              </div>
              <div aria-label={t("Chuja ripoti kwa hali")} className="flex flex-wrap gap-2">
                {filters.map((item) => (
                  <button
                    aria-pressed={filter === item.value}
                    className={`min-h-11 shrink-0 rounded-full px-3 text-xs font-semibold transition ${
                      filter === item.value
                        ? "bg-[#2563eb] text-white"
                        : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                    key={item.value}
                    onClick={() => {
                      setFilter(item.value);
                      setPage(0);
                    }}
                    type="button"
                  >
                    {t(item.label)}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div aria-busy="true" aria-label={t("Inapakia ripoti zako")} className="divide-y divide-slate-100" role="status">
                {Array.from({ length: 3 }, (_, index) => (
                  <div aria-hidden="true" className="animate-pulse px-5 py-5 sm:px-7" key={index}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="h-4 w-36 rounded bg-slate-100" />
                        <span className="h-6 w-24 rounded-full bg-slate-100" />
                      </div>
                      <span className="h-3 w-28 rounded bg-slate-100" />
                    </div>
                    <div className="mt-4 flex flex-wrap gap-3">
                      <span className="h-3 w-36 rounded bg-slate-100" />
                      <span className="h-3 w-44 rounded bg-slate-100" />
                    </div>
                    <span className="mt-4 block h-4 w-3/4 rounded bg-slate-100" />
                  </div>
                ))}
                <span className="sr-only">{t("Tunakupakia ripoti zako...")}</span>
              </div>
            ) : listError ? (
              <div className="px-5 py-12 text-center sm:px-8">
                <AlertCircle className="mx-auto text-rose-600" size={28} aria-hidden="true" />
                <p className="mt-3 font-semibold">{t("Imeshindikana kupakia ripoti")}</p>
                <p className="mt-1 text-sm text-slate-500">{t(listError)}</p>
                <button className="mt-5 h-11 rounded-xl bg-[#2563eb] px-4 text-sm font-semibold text-white" onClick={refresh} type="button">
                  {t("Jaribu tena")}
                </button>
              </div>
            ) : tickets.length === 0 ? (
              <div className="px-5 py-14 text-center sm:px-8">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#eff6ff] text-[#2563eb]">
                  <ClipboardList size={25} aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-lg font-semibold text-slate-900">
                  {t(hasNoReports ? "Bado hujatuma ripoti" : "Hakuna ripoti kwenye kichujio hiki")}
                </h3>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                  {hasNoReports
                    ? t("Ripoti utakazotuma zitaonekana hapa ili uweze kufuatilia hatua zinazochukuliwa.")
                    : `${t("Huna ripoti zenye hali ya")} “${t(filters.find((item) => item.value === filter)?.label ?? "Zote")}.”`}
                </p>
                {hasNoReports && (
                  <button className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-[#2563eb] px-4 text-sm font-semibold text-white" onClick={onNewReport} type="button">
                    {t("Tuma ripoti ya kwanza")} <ArrowRight size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-100">
                  {tickets.map((ticket) => (
                    <button
                      className="report-list-item group flex w-full flex-col gap-3 px-5 py-5 text-left transition hover:bg-[#f8fafc] sm:px-7 sm:py-5"
                      key={ticket.id}
                      onClick={() => setSelectedTicketId(ticket.id)}
                      type="button"
                    >
                      <span className="flex flex-wrap items-center justify-between gap-3">
                        <span className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-sm font-bold tracking-wide text-[#1e40af]">{ticket.ticketCode}</span>
                          <StatusBadge status={ticket.status} />
                        </span>
                        <span className="flex items-center gap-2 text-xs text-slate-400">
                          {formatDate(ticket.createdAt, language)}
                          <ArrowRight className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-[#2563eb]" size={16} aria-hidden="true" />
                        </span>
                      </span>
                      <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-500">
                        <span>{t(ticket.category.name)}</span>
                        <span className="inline-flex items-center gap-1"><MapPin size={13} aria-hidden="true" />{getLocationLabel(ticket, t)}</span>
                        <span>{t("Kipaumbele")}: {t(priorityLabels[ticket.priority] ?? ticket.priority)}</span>
                      </span>
                      <span className="line-clamp-2 text-sm leading-5 text-slate-600">{ticket.description}</span>
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4 sm:px-7">
                  <p className="text-xs text-slate-500">
                    {t("Ukurasa")} {page + 1} {t("kati ya")} {pageCount}
                  </p>
                  <div className="flex gap-2">
                    <button
                      aria-label={t("Ukurasa uliotangulia")}
                      className="flex h-11 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      disabled={page === 0}
                      onClick={() => setPage((current) => current - 1)}
                      type="button"
                    >
                    <ChevronLeft size={15} aria-hidden="true" /> {t("Nyuma")}
                    </button>
                    <button
                      aria-label={t("Ukurasa unaofuata")}
                      className="flex h-11 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      disabled={page + 1 >= pageCount}
                      onClick={() => setPage((current) => current + 1)}
                      type="button"
                    >
                      {t("Mbele")} <ChevronRight size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
