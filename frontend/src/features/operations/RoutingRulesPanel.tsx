import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Clock3, RefreshCw, Route, Save, Search, Settings2 } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { useLanguage } from "../language/LanguageProvider";

interface RoutingRule {
  id: number;
  categoryId: number;
  zoneType: string;
  assignedUnit: string;
  slaHours: number;
  category: { id: number; name: string };
}

interface RoutingRulesPanelProps {
  token: string;
}

const units = ["ESTATES", "ICT", "WARDEN", "SECURITY", "ENVIRONMENT", "ADMIN_OFFICE"];
const unitNames: Record<string, string> = {
  ESTATES: "Miundombinu",
  ICT: "TEHAMA",
  WARDEN: "Kitengo cha Hosteli",
  SECURITY: "Usalama",
  ENVIRONMENT: "Mazingira",
  ADMIN_OFFICE: "Utawala",
};
const zoneNames: Record<string, string> = {
  HOSTEL: "Hosteli",
  LAB: "Maabara",
  LECTURE_HALL: "Ukumbi wa mihadhara",
  OFFICE: "Ofisi",
  OUTDOOR_PATH_ROAD: "Njia / barabara za nje",
  OUTDOOR_GROUNDS: "Viwanja vya nje",
  ANY: "Eneo lolote (kanuni ya jumla)",
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Imeshindikana kupakia sheria za uelekezaji.";
}

export default function RoutingRulesPanel({ token }: RoutingRulesPanelProps) {
  const { language, t } = useLanguage();
  const [rules, setRules] = useState<RoutingRule[]>([]);
  const [savedRules, setSavedRules] = useState<RoutingRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingId, setSavingId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [reload, setReload] = useState(0);

  const loadRules = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest<{ data: RoutingRule[] }>("/api/routing-rules", { token });
      setRules(result.data);
      setSavedRules(result.data);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [reload, token]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const visibleRules = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return rules;
    return rules.filter((rule) =>
      [
        rule.category.name,
        t(rule.category.name),
        zoneNames[rule.zoneType] ?? rule.zoneType,
        t(zoneNames[rule.zoneType] ?? rule.zoneType),
        unitNames[rule.assignedUnit] ?? rule.assignedUnit,
        t(unitNames[rule.assignedUnit] ?? rule.assignedUnit),
      ].some((value) => value.toLocaleLowerCase().includes(query)),
    );
  }, [rules, search, t]);

  function updateRule(id: number, changes: Partial<Pick<RoutingRule, "assignedUnit" | "slaHours">>) {
    setRules((current) => current.map((rule) => rule.id === id ? { ...rule, ...changes } : rule));
    setNotice("");
  }

  async function saveRule(rule: RoutingRule) {
    setSavingId(rule.id);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ data: RoutingRule }>(`/api/routing-rules/${rule.id}`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ assignedUnit: rule.assignedUnit, slaHours: rule.slaHours }),
      });
      setRules((current) => current.map((item) => item.id === rule.id ? result.data : item));
      setSavedRules((current) => current.map((item) => item.id === rule.id ? result.data : item));
      const ruleName = `${t(rule.category.name)} · ${t(zoneNames[rule.zoneType] ?? rule.zoneType)}`;
      setNotice(
        language === "sw"
          ? `Sheria ya “${ruleName}” imesasishwa.`
          : `Routing rule for “${ruleName}” was updated.`,
      );
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSavingId(null);
    }
  }

  return (
    <section className="ui-card overflow-hidden rounded-3xl border border-slate-200/80 bg-white">
      <div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-7">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Settings2 size={19} className="text-[#2563eb]" aria-hidden="true" /> {t("Sheria za uelekezaji")}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">{t("Chagua kitengo kitakachopokea kila aina ya changamoto na muda wake wa kushughulikia (SLA).")}</p>
        </div>
        <label className="relative block w-full sm:max-w-xs">
          <span className="sr-only">{t("Tafuta sheria")}</span>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} aria-hidden="true" />
          <input className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10" onChange={(event) => setSearch(event.target.value)} placeholder={t("Tafuta aina, eneo au kitengo")} value={search} />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3 sm:px-7">
        <p className="text-xs text-slate-500">{loading ? t("Inapakia sheria...") : `${rules.length} ${t("sheria za uelekezaji")}`}</p>
        <button aria-label={t("Sasisha sheria")} className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50" onClick={() => setReload((current) => current + 1)} type="button"><RefreshCw className={loading ? "animate-spin" : ""} size={15} aria-hidden="true" /></button>
      </div>

      {notice && <p className="mx-5 mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 sm:mx-7" role="status">{notice}</p>}
      {error && <div className="mx-5 mt-4 flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:mx-7" role="alert"><AlertCircle className="mt-0.5 shrink-0" size={17} aria-hidden="true" />{t(error)}</div>}

      {loading ? (
        <div aria-busy="true" aria-label={t("Inapakia sheria za uelekezaji")} className="grid gap-3 p-5 sm:grid-cols-2 sm:p-7" role="status">
          {Array.from({ length: 4 }, (_, index) => <div aria-hidden="true" className="h-48 animate-pulse rounded-2xl bg-slate-100" key={index} />)}
        </div>
      ) : visibleRules.length === 0 ? (
        <div className="px-5 py-14 text-center"><Route className="mx-auto text-slate-400" size={28} aria-hidden="true" /><p className="mt-3 font-semibold">{t("Hakuna sheria iliyopatikana")}</p><p className="mt-1 text-sm text-slate-500">{t("Badilisha maneno ya utafutaji au hakikisha kuna sheria kwenye mfumo.")}</p></div>
      ) : (
        <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-7 xl:grid-cols-3">
          {visibleRules.map((rule) => {
            const original = savedRules.find((item) => item.id === rule.id);
            const changed = original?.assignedUnit !== rule.assignedUnit || original?.slaHours !== rule.slaHours;
            return (
              <article className="rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-[#bfdbfe] hover:shadow-[0_12px_30px_-24px_rgba(10,64,55,0.4)]" key={rule.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{t(rule.category.name)}</p><p className="mt-1 text-xs text-slate-500">{t(zoneNames[rule.zoneType] ?? rule.zoneType)}</p></div>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#eff6ff] text-[#2563eb]"><Route size={17} aria-hidden="true" /></span>
                </div>
                <label className="mt-4 grid gap-1.5 text-xs font-semibold text-slate-500">{t("Kitengo kinachopokea")}
                  <select className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10" onChange={(event) => updateRule(rule.id, { assignedUnit: event.target.value })} value={rule.assignedUnit}>
                    {units.map((unit) => <option key={unit} value={unit}>{t(unitNames[unit])}</option>)}
                  </select>
                </label>
                <label className="mt-3 grid gap-1.5 text-xs font-semibold text-slate-500"><span className="flex items-center gap-1.5"><Clock3 size={14} aria-hidden="true" /> {t("SLA (saa)")}</span>
                  <input className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10" max={720} min={1} onChange={(event) => updateRule(rule.id, { slaHours: Number(event.target.value) })} step={1} type="number" value={rule.slaHours} />
                </label>
                <button className="ui-button-primary mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45" disabled={!changed || savingId === rule.id || !Number.isInteger(rule.slaHours) || rule.slaHours < 1 || rule.slaHours > 720} onClick={() => void saveRule(rule)} type="button">
                  <Save size={15} aria-hidden="true" />{savingId === rule.id ? t("Inahifadhi...") : changed ? t("Hifadhi mabadiliko") : t("Limesasishwa")}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
