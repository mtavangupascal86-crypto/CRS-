import { useState, type FormEvent } from "react";
import { AlertCircle, ArrowRight, ClipboardCheck, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import { apiRequest, type CampusUser } from "../../lib/api";
import CampusSlideshow from "./CampusSlideshow";
import ThemeToggle from "../theme/ThemeToggle";
import LanguageToggle from "../language/LanguageToggle";
import { useLanguage } from "../language/LanguageProvider";

interface LoginResponse {
  accessToken: string;
  user: CampusUser;
}

interface LoginScreenProps {
  onLogin: (token: string, user: CampusUser) => void;
  notice?: string;
}

export default function LoginScreen({ onLogin, notice }: LoginScreenProps) {
  const { t } = useLanguage();
  const [ssoId, setSsoId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await apiRequest<LoginResponse>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ ssoId, password }),
      });
      onLogin(result.accessToken, result.user);
    } catch (loginError) {
      setError(t(loginError instanceof Error ? loginError.message : "Imeshindikana kuingia. Jaribu tena."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="app-canvas page-enter min-h-screen bg-[#f8fafc] p-4 text-slate-900 sm:p-8">
      <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl overflow-hidden rounded-[2rem] bg-white shadow-[0_24px_80px_-36px_rgba(15,76,67,0.28)] lg:grid-cols-[1.05fr_0.95fr]">
        <section className="relative flex min-h-64 flex-col justify-between overflow-hidden bg-[#0f172a] p-7 text-white sm:p-10 lg:p-12">
          <CampusSlideshow />
          <div className="absolute -right-20 -top-20 z-[1] h-72 w-72 rounded-full border border-white/10" />
          <div className="absolute -right-8 -top-8 z-[1] h-48 w-48 rounded-full border border-white/10" />
          <div className="absolute -bottom-32 -left-20 z-[1] h-80 w-80 rounded-full bg-[#1d4ed8]/30 blur-2xl" />
          <div className="relative z-10 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20">
              <ClipboardCheck size={26} aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-100">{t("University of Dodoma")}</p>
              <p className="mt-0.5 text-lg font-bold">{t("CIVE Campus Care")}</p>
            </div>
          </div>

          <div className="relative z-10 my-12 max-w-lg lg:my-0">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-emerald-50 ring-1 ring-white/15">
              <span className="h-2 w-2 rounded-full bg-emerald-300" />
              {t("Mfumo wa taarifa za campus")}
            </div>
            <h1 className="text-4xl font-semibold leading-[1.12] tracking-tight sm:text-5xl">
              {t("Tatizo lako linafikishwa")} <span className="text-emerald-200">{t("sehemu sahihi.")}</span>
            </h1>
            <p className="mt-5 max-w-md text-base leading-7 text-emerald-50/80">
              {t("Ripoti changamoto za ndani au nje ya campus. Timu husika itaelekezwa moja kwa moja.")}
            </p>
          </div>

          <div className="relative z-10 flex flex-wrap gap-3 pr-14 text-xs text-emerald-50/80 sm:pr-16">
            <span className="inline-flex items-center gap-2 rounded-full bg-black/10 px-3 py-2">
              <ShieldCheck size={15} aria-hidden="true" /> {t("Taarifa zako zinalindwa")}
            </span>
            <span className="inline-flex items-center gap-2 rounded-full bg-black/10 px-3 py-2">
              <LockKeyhole size={15} aria-hidden="true" /> {t("Unaweza kuficha jina lako kwenye ripoti")}
            </span>
          </div>
        </section>

        <section className="login-panel flex items-center justify-center px-6 py-10 sm:px-12 lg:px-14">
          <div className="w-full max-w-md">
            <div className="mb-5 flex justify-end gap-2">
              <LanguageToggle />
              <ThemeToggle />
            </div>
            <p className="text-sm font-semibold text-[#1d4ed8]">{t("Karibu CIVE")}</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight">{t("Ingia kwenye akaunti")}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              {t("Tumia namba yako ya usajili au PF Number ya UDOM.")}
            </p>

            <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
              {notice && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900" role="status">
                  {notice}
                </div>
              )}
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-700">{t("Namba ya usajili / PF Number")}</span>
                <input
                  autoComplete="username"
                  className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10"
                  onChange={(event) => setSsoId(event.target.value)}
                  placeholder={t("Mfano: T23-03-04512")}
                  required
                  value={ssoId}
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-700">{t("Nenosiri")}</span>
                <span className="relative block">
                  <input
                    autoComplete="current-password"
                    className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 pr-12 text-sm outline-none transition placeholder:text-slate-400 focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10"
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={t("Weka nenosiri lako")}
                    required
                    type={showPassword ? "text" : "password"}
                    value={password}
                  />
                  <button
                    aria-label={showPassword ? t("Ficha nenosiri") : t("Onyesha nenosiri")}
                    className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-slate-400 transition hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1d4ed8]"
                    onClick={() => setShowPassword((visible) => !visible)}
                    type="button"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </span>
              </label>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800" role="alert">
                  <AlertCircle className="mt-0.5 shrink-0" size={17} aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <button
                className="ui-button-primary flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2563eb] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1d4ed8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563eb] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={busy}
                type="submit"
              >
                {busy ? t("Inaingia...") : t("Ingia")}
                {!busy && <ArrowRight size={17} aria-hidden="true" />}
              </button>
            </form>

            <details className="mt-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-slate-700">
                {t("Angalia hatua za kuripoti")}
              </summary>
              <ol className="space-y-2 pb-2 pl-5 text-xs leading-5 text-slate-600">
                <li>{t("Chagua aina ya changamoto inayofanana na tatizo.")}</li>
                <li>{t("Weka jengo au eneo la nje ya campus.")}</li>
                <li>{t("Eleza tatizo, ongeza picha kwa hiari, kisha tuma.")}</li>
              </ol>
              <p className="border-t border-slate-200 pt-3 text-xs leading-5 text-slate-500">
                {t("Ingia ili kutuma ripoti na kufuatilia hatua zinazochukuliwa.")}
              </p>
            </details>

            <p className="mt-7 text-center text-xs leading-5 text-slate-400">
              {t("Kwa akaunti ya kujaribu, angalia taarifa za demo kwenye README ya mradi.")}
            </p>
          </div>
        </section>
      </div>
      <p className="mx-auto mt-5 max-w-6xl px-2 text-xs text-slate-400">
        {t("CIVE · College of Informatics and Virtual Education")}
      </p>
    </main>
  );
}
