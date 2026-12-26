import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { apiRequest, ApiError, type CampusUser } from "./lib/api";
import { useLanguage } from "./features/language/LanguageProvider";

const LoginScreen = lazy(() => import("./features/auth/LoginScreen"));
const ReporterDashboard = lazy(() => import("./features/reporting/ReporterDashboard"));
const ReportWizard = lazy(() => import("./features/reporting/ReportWizard"));
const HandlerDashboard = lazy(() => import("./features/operations/HandlerDashboard"));

interface Session {
  token: string;
  user: CampusUser;
}

const TOKEN_KEY = "cive.accessToken";
const USER_KEY = "cive.campusUser";

function LoadingFallback({ label }: { label: string }) {
  return (
    <main className="app-canvas flex min-h-screen items-center justify-center bg-[#f8fafc]">
      <div className="flex items-center gap-3 text-sm font-medium text-slate-500">
        <LoaderCircle className="animate-spin text-[#2563eb]" size={20} aria-hidden="true" />
        {label}
      </div>
    </main>
  );
}

export default function App() {
  const { t } = useLanguage();
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [loginNotice, setLoginNotice] = useState("");
  const [reporterView, setReporterView] = useState<"report" | "dashboard">("report");
  const [focusTicketId, setFocusTicketId] = useState<string | null>(null);

  useEffect(() => {
    const storedToken = sessionStorage.getItem(TOKEN_KEY);
    const storedUser = sessionStorage.getItem(USER_KEY);
    if (!storedToken || !storedUser) {
      setCheckingSession(false);
      return;
    }

    let active = true;
    try {
      const cachedUser = JSON.parse(storedUser) as CampusUser;
      apiRequest<{ user: CampusUser }>("/api/auth/me", { token: storedToken })
        .then(({ user }) => {
          if (!active) return;
          sessionStorage.setItem(USER_KEY, JSON.stringify(user));
          setSession({ token: storedToken, user });
        })
        .catch((error: unknown) => {
          if (!active) return;
          if (error instanceof ApiError && error.status === 401) {
            sessionStorage.removeItem(TOKEN_KEY);
            sessionStorage.removeItem(USER_KEY);
            setLoginNotice("Muda wako wa kuingia umeisha. Tafadhali ingia tena.");
          } else {
            setSession({ token: storedToken, user: cachedUser });
          }
        })
        .finally(() => {
          if (active) setCheckingSession(false);
        });
    } catch {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
      setCheckingSession(false);
    }

    return () => {
      active = false;
    };
  }, []);

  function handleLogin(token: string, user: CampusUser) {
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    setLoginNotice("");
    setReporterView("report");
    setFocusTicketId(null);
    setSession({ token, user });
  }

  function handleLogout() {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    setReporterView("report");
    setFocusTicketId(null);
    setSession(null);
  }

  function handleUserUpdated(user: CampusUser) {
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    setSession((current) => current ? { ...current, user } : current);
  }

  const openDashboard = useCallback((ticketId?: string) => {
    setFocusTicketId(ticketId ?? null);
    setReporterView("dashboard");
  }, []);

  const consumeInitialTicket = useCallback(() => {
    setFocusTicketId(null);
  }, []);

  if (checkingSession) {
    return <LoadingFallback label={t("Tunakagua akaunti...")} />;
  }

  return (
    <Suspense fallback={<LoadingFallback label={t("Tunakagua akaunti...")} />}>
      {!session ? (
        <LoginScreen onLogin={handleLogin} notice={loginNotice ? t(loginNotice) : ""} />
      ) : session.user.role === "UNIT_HANDLER" || session.user.role === "ADMIN" ? (
        <HandlerDashboard token={session.token} user={session.user} onUserUpdated={handleUserUpdated} onLogout={handleLogout} />
      ) : reporterView === "dashboard" ? (
        <ReporterDashboard
          token={session.token}
          user={session.user}
          onUserUpdated={handleUserUpdated}
          onLogout={handleLogout}
          onNewReport={() => setReporterView("report")}
          initialTicketId={focusTicketId}
          onConsumeInitialTicket={consumeInitialTicket}
        />
      ) : (
        <ReportWizard
          token={session.token}
          user={session.user}
          onUserUpdated={handleUserUpdated}
          onLogout={handleLogout}
          onOpenDashboard={openDashboard}
        />
      )}
    </Suspense>
  );
}
