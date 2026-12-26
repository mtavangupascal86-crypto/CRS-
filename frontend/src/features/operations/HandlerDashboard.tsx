import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  ClipboardList,
  Clock3,
  FileCheck2,
  MapPin,
  RefreshCw,
  Settings2,
  ShieldCheck,
  TicketCheck,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import UserAccountMenu from "../account/UserAccountMenu";
import { useLanguage } from "../language/LanguageProvider";
import ProtectedImage from "../../components/ProtectedImage";
import RoutingRulesPanel from "./RoutingRulesPanel";
import { apiRequest, type CampusUser, type ReporterTicket, type TicketHistoryEntry, type TicketStatus } from "../../lib/api";

type QueueTicket = ReporterTicket & {
  slaDeadline: string;
  isOverdue: boolean;
  reporter: { fullName: string; ssoId: string };
  assignedStaff: { id: string; fullName: string; departmentUnit: string | null } | null;
};
type QueueTicketDetail = QueueTicket & { history: TicketHistoryEntry[] };
type QueueFilter = "ALL" | TicketStatus;

interface HandlerDashboardProps {
  token: string;
  user: CampusUser;
  onUserUpdated: (user: CampusUser) => void;
  onLogout: () => void;
}

const PAGE_SIZE = 10;
const units = ["ESTATES", "ICT", "WARDEN", "SECURITY", "ENVIRONMENT", "ADMIN_OFFICE"];
const unitNames: Record<string, string> = {
  ESTATES: "Miundombinu",
  ICT: "TEHAMA",
  WARDEN: "Kitengo cha Hosteli",
  SECURITY: "Usalama",
  ENVIRONMENT: "Mazingira",
  ADMIN_OFFICE: "Utawala",
};
const statusNames: Record<TicketStatus, string> = {
  SUBMITTED: "Imepokelewa",
  IN_PROGRESS: "Inashughulikiwa",
  REOPENED: "Imefunguliwa tena",
  RESOLVED: "Imetatuliwa",
  CLOSED: "Imefungwa",
};
const statusColors: Record<TicketStatus, string> = {
  SUBMITTED: "bg-sky-50 text-sky-800 ring-sky-200",
  IN_PROGRESS: "bg-amber-50 text-amber-800 ring-amber-200",
  REOPENED: "bg-violet-50 text-violet-800 ring-violet-200",
  RESOLVED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  CLOSED: "bg-slate-100 text-slate-700 ring-slate-200",
};
const priorityNames: Record<string, string> = { LOW: "Chini", MEDIUM: "Kawaida", HIGH: "Juu", CRITICAL: "Dharura" };
const priorityColors: Record<string, string> = {
  LOW: "bg-slate-100 text-slate-600",
  MEDIUM: "bg-sky-50 text-sky-800",
  HIGH: "bg-amber-50 text-amber-800",
  CRITICAL: "bg-rose-50 text-rose-800",
};
const filters: Array<{ value: QueueFilter; label: string }> = [
  { value: "ALL", label: "Zote" },
  { value: "SUBMITTED", label: "Mpya" },
  { value: "IN_PROGRESS", label: "Zinashughulikiwa" },
  { value: "REOPENED", label: "Zilizofunguliwa tena" },
  { value: "RESOLVED", label: "Zilizotatuliwa" },
  { value: "CLOSED", label: "Zilizofungwa" },
];

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : "Imeshindikana kutekeleza ombi. Jaribu tena.";
}

function formatDate(value: string, language: "sw" | "en-US"): string {
  return new Intl.DateTimeFormat(language === "sw" ? "sw-TZ" : "en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function ticketLocation(ticket: ReporterTicket, translate: (text: string) => string): string {
  const building = translate(ticket.location.buildingOrZoneName);
  const spot = ticket.location.specificSpot ? translate(ticket.location.specificSpot) : "";
  return spot && spot !== building ? `${building} · ${spot}` : building;
}

export default function HandlerDashboard({ token, user, onUserUpdated, onLogout }: HandlerDashboardProps) {
  const { language, t, tActor } = useLanguage();
  const isAdmin = user.role === "ADMIN";
  const [adminSection, setAdminSection] = useState<"queue" | "rules">("queue");
  const [tickets, setTickets] = useState<QueueTicket[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<QueueFilter>("ALL");
  const [unit, setUnit] = useState(user.role === "ADMIN" ? "" : user.departmentUnit ?? "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<QueueTicketDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [startNote, setStartNote] = useState("");
  const [resolutionNote, setResolutionNote] = useState("");
  const [proofPhoto, setProofPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
    if (filter !== "ALL") query.set("status", filter);
    if (unit) query.set("assignedUnit", unit);
    try {
      const result = await apiRequest<{ data: QueueTicket[]; pagination: { total: number } }>(`/api/tickets/queue?${query}`, { token });
      setTickets(result.data);
      setTotal(result.pagination.total);
    } catch (queueError) {
      setError(messageFor(queueError));
    } finally {
      setLoading(false);
    }
  }, [filter, page, reload, token, unit]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setDetailError("");
      return;
    }
    let active = true;
    setDetailLoading(true);
    setDetailError("");
    apiRequest<{ data: QueueTicketDetail }>(`/api/tickets/${encodeURIComponent(selectedId)}`, { token })
      .then(({ data }) => {
        if (active) setDetail(data);
      })
      .catch((detailLoadError: unknown) => {
        if (active) setDetailError(messageFor(detailLoadError));
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reload, selectedId, token]);

  function refresh() {
    setReload((current) => current + 1);
  }

  async function startWork(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      await apiRequest(`/api/tickets/${encodeURIComponent(detail.id)}/status`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ status: "IN_PROGRESS", note: startNote.trim() }),
      });
      setStartNote("");
      setNotice("Ripoti imewekwa kuwa inashughulikiwa.");
      refresh();
    } catch (actionFailure) {
      setActionError(messageFor(actionFailure));
    } finally {
      setSaving(false);
    }
  }

  async function resolveTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    setSaving(true);
    setActionError("");
    setNotice("");
    const body = new FormData();
    body.set("resolution_note", resolutionNote.trim());
    if (proofPhoto) body.set("proof_photo", proofPhoto);
    try {
      await apiRequest(`/api/tickets/${encodeURIComponent(detail.id)}/resolve`, { method: "PATCH", token, body });
      setResolutionNote("");
      setProofPhoto(null);
      setNotice("Ripoti imetatuliwa na mrejesho umehifadhiwa.");
      refresh();
    } catch (actionFailure) {
      setActionError(messageFor(actionFailure));
    } finally {
      setSaving(false);
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const openCount = tickets.filter((ticket) => ticket.status === "SUBMITTED" || ticket.status === "REOPENED").length;
  const workingCount = tickets.filter((ticket) => ticket.status === "IN_PROGRESS").length;
  const overdueCount = tickets.filter((ticket) => ticket.isOverdue).length;

  return (
    <main className="app-canvas page-enter min-h-screen pb-10 text-slate-900">
      <header className="app-header border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:min-h-[72px] sm:px-7 sm:py-0">
          <a className="flex items-center gap-3" href="/" aria-label={t("CIVE Campus Care mwanzo")}>
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#2563eb] text-white shadow-sm"><ShieldCheck size={21} aria-hidden="true" /></span>
            <span><span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#1d4ed8]">{t("UDOM · CIVE")}</span><span className="block text-sm font-bold text-slate-800">{t("Campus Care")} · {isAdmin ? t("Usimamizi") : t("Kitengo")}</span></span>
          </a>
          {isAdmin && (
            <nav aria-label={t("Usimamizi")} className="order-3 grid basis-full grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:order-none sm:basis-auto">
              <button aria-current={adminSection === "queue" ? "page" : undefined} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold transition ${adminSection === "queue" ? "bg-white text-[#1d4ed8] shadow-sm" : "text-slate-500 hover:text-slate-800"}`} onClick={() => setAdminSection("queue")} type="button"><ClipboardList size={15} aria-hidden="true" /> {t("Foleni")}</button>
              <button aria-current={adminSection === "rules" ? "page" : undefined} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold transition ${adminSection === "rules" ? "bg-white text-[#1d4ed8] shadow-sm" : "text-slate-500 hover:text-slate-800"}`} onClick={() => setAdminSection("rules")} type="button"><Settings2 size={15} aria-hidden="true" /> {t("Uelekezaji")}</button>
            </nav>
          )}
          <div className="ml-auto flex items-center gap-3">
            <UserAccountMenu onLogout={onLogout} onUserUpdated={onUserUpdated} token={token} user={user} />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 pt-7 sm:px-7 sm:pt-10">
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#eff6ff] px-3 py-1.5 text-xs font-semibold text-[#2563eb]"><span className="h-2 w-2 rounded-full bg-[#2563eb]" /> {adminSection === "rules" ? t("MIPANGILIO YA MFUMO") : t("FOLENI YA KAZI")}</div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.4rem]">{adminSection === "rules" ? t("Uelekezaji wa ripoti") : t("Ripoti za kushughulikia")}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{adminSection === "rules" ? t("Simamia kitengo kinachopokea kila aina ya changamoto na muda wake wa SLA.") : t("Pitia taarifa, rekodi hatua za kazi na toa mrejesho wa utatuzi.")}</p>
          </div>
          {isAdmin && adminSection === "queue" && (
            <label className="grid gap-1.5 text-xs font-semibold text-slate-500">
              {t("Chagua kitengo")}
              <select className="h-11 min-w-48 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800" onChange={(event) => { setUnit(event.target.value); setPage(0); }} value={unit}>
                <option value="">{t("Vitengo vyote")}</option>
                {units.map((item) => <option key={item} value={item}>{t(unitNames[item])}</option>)}
              </select>
            </label>
          )}
        </div>

        {isAdmin && adminSection === "rules" ? <RoutingRulesPanel token={token} /> : <>
        <section aria-label={t("Muhtasari wa foleni hii")} className="mb-6 grid gap-3 sm:grid-cols-3">
          {[
            { title: "Ripoti kwenye ukurasa", value: loading ? "—" : tickets.length, icon: TicketCheck, color: "text-[#2563eb]", bg: "bg-[#eff6ff]" },
            { title: "Mpya / zilizofunguliwa", value: loading ? "—" : openCount, icon: CircleDashed, color: "text-sky-700", bg: "bg-sky-50" },
            { title: "Zilizochelewa", value: loading ? "—" : overdueCount, icon: Clock3, color: "text-rose-700", bg: "bg-rose-50" },
          ].map(({ title, value, icon: Icon, color, bg }) => (
            <div className="dashboard-stat ui-card flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4" key={title}>
              <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${bg} ${color}`}><Icon size={20} aria-hidden="true" /></span>
              <span><span className="block text-2xl font-semibold tracking-tight">{value}</span><span className="block text-xs font-medium text-slate-500">{t(title)}</span></span>
            </div>
          ))}
        </section>

        <section className="ui-card overflow-hidden rounded-3xl border border-slate-200/80 bg-white">
          {selectedId ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-7">
                <button className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-[#1d4ed8] hover:bg-[#eff6ff]" onClick={() => { setSelectedId(null); setNotice(""); setActionError(""); }} type="button"><ArrowLeft size={17} aria-hidden="true" /> {t("Rudi kwenye foleni")}</button>
                <button aria-label={t("Sasisha ripoti")} className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50" onClick={refresh} type="button"><RefreshCw className={detailLoading ? "animate-spin" : ""} size={16} aria-hidden="true" /></button>
              </div>
              {detailLoading && !detail ? (
                <div aria-label={t("Inapakia maelezo ya ripoti")} aria-busy="true" className="animate-pulse space-y-4 p-7" role="status"><div className="h-7 w-48 rounded bg-slate-100" /><div className="h-4 w-64 rounded bg-slate-100" /><div className="h-36 rounded-2xl bg-slate-100" /></div>
              ) : detailError ? (
                <div className="p-10 text-center"><AlertCircle className="mx-auto text-rose-600" size={28} aria-hidden="true" /><p className="mt-3 font-semibold">{t("Imeshindikana kupakia ripoti")}</p><p className="mt-1 text-sm text-slate-500">{t(detailError)}</p><button className="mt-4 h-11 rounded-xl bg-[#2563eb] px-4 text-sm font-semibold text-white" onClick={refresh} type="button">{t("Jaribu tena")}</button></div>
              ) : detail && (
                <div className="grid gap-8 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(300px,0.8fr)]">
                  <div>
                    <div className="flex flex-wrap items-center gap-3"><h2 className="break-all text-2xl font-bold tracking-tight">{detail.ticketCode}</h2><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${statusColors[detail.status]}`}>{t(statusNames[detail.status])}</span>{detail.isOverdue && <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800">{t("Imevuka muda")}</span>}</div>
                    <p className="mt-2 text-sm text-slate-500">{t(detail.category.name)} · {t(priorityNames[detail.priority] ?? detail.priority)} · {t("Imepokelewa")} {formatDate(detail.createdAt, language)}</p>
                    <div className="mt-5 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl bg-slate-50 p-4"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("Eneo")}</p><p className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-slate-800"><MapPin className="mt-0.5 shrink-0 text-[#1d4ed8]" size={15} aria-hidden="true" />{ticketLocation(detail, t)}</p></div>
                      <div className="rounded-xl bg-slate-50 p-4"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("Kitengo")}</p><p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Building2 size={15} aria-hidden="true" />{t(unitNames[detail.assignedUnit] ?? detail.assignedUnit)}</p></div>
                      <div className="rounded-xl bg-slate-50 p-4"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("Muda wa SLA")}</p><p className={`mt-1 text-sm font-semibold ${detail.isOverdue ? "text-rose-700" : "text-slate-800"}`}>{formatDate(detail.slaDeadline, language)}</p></div>
                      <div className="rounded-xl bg-slate-50 p-4"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t("Mtoa taarifa")}</p><p className="mt-1 text-sm font-semibold text-slate-800">{detail.isAnonymous ? t("Mtoa taarifa asiyejulikana") : t(detail.reporter.fullName)}</p><p className="text-xs text-slate-500">{detail.isAnonymous ? t("Amechagua kutotambulika") : detail.reporter.ssoId}</p></div>
                    </div>
                    <div className="mt-4 rounded-2xl border border-slate-200 p-4"><h3 className="text-sm font-semibold">{t("Maelezo ya tatizo")}</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{detail.description}</p>{detail.customSpotNote && <p className="mt-3 rounded-lg bg-[#eff6ff] px-3 py-2 text-xs text-[#334155]">{t("Alama ya karibu")}: {detail.customSpotNote}</p>}{detail.evidenceUrl && <div className="mt-3 space-y-2"><p className="flex items-center gap-2 text-xs font-medium text-[#334155]"><BadgeCheck size={16} aria-hidden="true" /> {t("Picha ya ushahidi imeambatanishwa na ripoti hii.")}</p><ProtectedImage alt={t("Picha ya ushahidi")} src={detail.evidenceUrl} token={token} /></div>}</div>
                    <div className="mt-6"><h3 className="text-lg font-semibold">{t("Historia ya hatua")}</h3>{detail.history.length ? <ol className="mt-4 space-y-4">{detail.history.map((entry) => <li className="flex gap-3" key={entry.id}><span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#eff6ff] text-[#2563eb]"><CheckCircle2 size={14} aria-hidden="true" /></span><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{t(entry.actionType === "CREATED" ? "Ripoti imepokelewa" : entry.actionType === "RESOLVED" ? "Ripoti imetatuliwa" : entry.actionType === "CLOSED" ? "Mtoa taarifa amefunga ripoti" : entry.actionType === "DISPUTED" ? "Imepingwa na mtoa taarifa" : "Hali ya ripoti imebadilika")}</p><p className="text-xs text-slate-500">{tActor(entry.actorDisplayLabel)} · {formatDate(entry.createdAt, language)}</p><p className="mt-1 text-sm leading-5 text-slate-600">{t(entry.note)}</p>{entry.attachmentUrl && <div className="mt-2"><ProtectedImage alt={t("Picha ya uthibitisho")} src={entry.attachmentUrl} token={token} /></div>}</div></li>)}</ol> : <p className="mt-3 text-sm text-slate-500">{t("Bado hakuna hatua.")}</p>}</div>
                  </div>

                  <aside className="space-y-4">
                    {notice && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{t(notice)}</p>}
                    {actionError && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">{t(actionError)}</p>}
                    {(detail.status === "SUBMITTED" || detail.status === "REOPENED") && (
                      <form className="rounded-2xl border border-slate-200 p-4" onSubmit={(event) => void startWork(event)}>
                        <h3 className="flex items-center gap-2 font-semibold"><Clock3 size={17} className="text-amber-700" aria-hidden="true" /> {t("Anza kushughulikia")}</h3>
                        <p className="mt-1 text-xs leading-5 text-slate-500">{t("Andika hatua ya kwanza ili mtoa taarifa aone kuwa kazi imeanza.")}</p>
                        <textarea className="mt-3 min-h-24 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10" maxLength={1000} minLength={3} onChange={(event) => setStartNote(event.target.value)} placeholder={t("Mfano: Tumepokea kazi na fundi atakagua eneo leo.")} required value={startNote} />
                        <button className="ui-button-primary mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={saving || startNote.trim().length < 3} type="submit">{saving ? t("Inahifadhi...") : t("Anza kazi")}<ArrowRight size={16} aria-hidden="true" /></button>
                      </form>
                    )}
                    {detail.status !== "RESOLVED" && detail.status !== "CLOSED" && (
                      <form className="rounded-2xl border border-slate-200 p-4" onSubmit={(event) => void resolveTicket(event)}>
                        <h3 className="flex items-center gap-2 font-semibold"><FileCheck2 size={17} className="text-emerald-700" aria-hidden="true" /> {t("Rekodi utatuzi")}</h3>
                        <p className="mt-1 text-xs leading-5 text-slate-500">{t("Eleza kilichofanyika. Maelezo ya utatuzi yanahitaji angalau herufi 15.")}</p>
                        <textarea className="mt-3 min-h-28 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10" maxLength={5000} minLength={15} onChange={(event) => setResolutionNote(event.target.value)} placeholder={t("Eleza hatua zilizochukuliwa na matokeo yake...")} required value={resolutionNote} />
                        <label className="mt-3 block text-xs font-semibold text-slate-600">{t("Picha ya uthibitisho")} <span className="font-normal text-slate-400">({t("hiari")})</span><input accept="image/jpeg,image/png,image/webp" className="mt-1.5 block w-full text-xs text-slate-500 file:mr-3 file:min-h-10 file:rounded-lg file:border-0 file:bg-[#eff6ff] file:px-3 file:font-semibold file:text-[#1d4ed8]" onChange={(event) => setProofPhoto(event.target.files?.[0] ?? null)} type="file" /></label>
                        <button className="ui-button-primary mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={saving || resolutionNote.trim().length < 15} type="submit">{saving ? t("Inahifadhi...") : t("Thibitisha utatuzi")}<BadgeCheck size={16} aria-hidden="true" /></button>
                      </form>
                    )}
                    {(detail.status === "RESOLVED" || detail.status === "CLOSED") && <div className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900"><p className="flex items-center gap-2 font-semibold"><BadgeCheck size={17} aria-hidden="true" /> {t("Ripoti imetatuliwa")}</p><p className="mt-1 text-xs leading-5">{t("Hatua za ziada za utatuzi zimezimwa kwa ripoti hii.")}</p></div>}
                  </aside>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-5 sm:px-7">
                <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">{t("Foleni ya kitengo")}</h2><p aria-live="polite" className="mt-1 text-xs text-slate-500">{loading ? t("Inapakia foleni...") : `${total} ${t(total === 1 ? "ripoti moja" : "ripoti")} ${t("kwenye foleni")}`}</p></div><button aria-label={t("Sasisha foleni")} className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50" onClick={refresh} type="button"><RefreshCw className={loading ? "animate-spin" : ""} size={16} aria-hidden="true" /></button></div>
                <div aria-label={t("Chuja foleni kwa hali")} className="flex flex-wrap gap-2">{filters.map((item) => <button aria-pressed={filter === item.value} className={`min-h-11 rounded-full px-3 text-xs font-semibold transition ${filter === item.value ? "bg-[#2563eb] text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`} key={item.value} onClick={() => { setFilter(item.value); setPage(0); }} type="button">{t(item.label)}</button>)}</div>
              </div>
              {error ? <div className="px-5 py-12 text-center"><AlertCircle className="mx-auto text-rose-600" size={28} aria-hidden="true" /><p className="mt-3 font-semibold">{t("Imeshindikana kupakia foleni")}</p><p className="mt-1 text-sm text-slate-500">{t(error)}</p><button className="mt-5 h-11 rounded-xl bg-[#2563eb] px-4 text-sm font-semibold text-white" onClick={refresh} type="button">{t("Jaribu tena")}</button></div>
                : loading ? <div aria-label={t("Inapakia foleni ya kazi")} aria-busy="true" className="divide-y divide-slate-100" role="status">{Array.from({ length: 3 }, (_, index) => <div aria-hidden="true" className="animate-pulse px-5 py-6 sm:px-7" key={index}><div className="h-4 w-52 rounded bg-slate-100" /><div className="mt-4 h-3 w-72 rounded bg-slate-100" /></div>)}</div>
                  : tickets.length === 0 ? <div className="px-5 py-14 text-center"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#eff6ff] text-[#2563eb]"><CheckCircle2 size={25} aria-hidden="true" /></span><h3 className="mt-4 text-lg font-semibold">{t("Hakuna ripoti kwenye kichujio hiki")}</h3><p className="mt-2 text-sm text-slate-500">{t("Ripoti mpya zikielekezwa hapa zitaonekana kwenye foleni.")}</p></div>
                    : <>
                      <div className="divide-y divide-slate-100">{tickets.map((ticket) => <button className="report-list-item group flex w-full flex-col gap-3 px-5 py-5 text-left hover:bg-[#f8fafc] sm:px-7" key={ticket.id} onClick={() => { setSelectedId(ticket.id); setNotice(""); setActionError(""); }} type="button"><span className="flex flex-wrap items-center justify-between gap-3"><span className="flex min-w-0 flex-wrap items-center gap-2"><strong className="text-sm font-bold text-slate-900">{ticket.ticketCode}</strong><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${priorityColors[ticket.priority] ?? "bg-slate-100 text-slate-600"}`}>{t(priorityNames[ticket.priority] ?? ticket.priority)}</span>{ticket.isOverdue && <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800">{t("Imevuka SLA")}</span>}</span><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${statusColors[ticket.status]}`}>{t(statusNames[ticket.status])}</span></span><span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500"><span>{t(ticket.category.name)}</span><span className="inline-flex items-center gap-1"><MapPin size={13} aria-hidden="true" />{ticketLocation(ticket, t)}</span><span>{formatDate(ticket.createdAt, language)}</span></span><span className="line-clamp-2 text-sm leading-5 text-slate-600">{ticket.description}</span><span className="flex items-center justify-between text-xs"><span className="text-slate-400">{ticket.isAnonymous ? t("Mtoa taarifa asiyejulikana") : t(ticket.reporter.fullName)}</span><span className="inline-flex items-center gap-1 font-semibold text-[#1d4ed8]">{t("Fungua")} <ArrowRight size={14} aria-hidden="true" /></span></span></button>)}</div>
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4 sm:px-7"><p className="text-xs text-slate-500">{t("Ukurasa")} {page + 1} {t("kati ya")} {pageCount} · {workingCount} {t("zinashughulikiwa kwenye ukurasa huu")}</p><div className="flex gap-2"><button aria-label={t("Ukurasa uliotangulia")} className="flex h-11 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 disabled:opacity-40" disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))} type="button"><ChevronLeft size={15} />{t("Nyuma")}</button><button aria-label={t("Ukurasa unaofuata")} className="flex h-11 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 disabled:opacity-40" disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage((current) => current + 1)} type="button">{t("Mbele")}<ChevronRight size={15} /></button></div></div>
                    </>}
            </>
          )}
        </section>
        </>}
      </div>
    </main>
  );
}
