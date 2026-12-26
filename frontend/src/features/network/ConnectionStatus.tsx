import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw, Wifi, WifiOff } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { useLanguage } from "../language/LanguageProvider";

type ConnectionState = "online" | "offline" | "service-unavailable";

export default function ConnectionStatus() {
  const { t } = useLanguage();
  const [connection, setConnection] = useState<ConnectionState>(() =>
    navigator.onLine ? "online" : "offline",
  );
  const [checking, setChecking] = useState(false);
  const checkingRef = useRef(false);
  const connectionRef = useRef(connection);

  const checkConnection = useCallback(async (showProgress = false) => {
    if (checkingRef.current) return;
    if (!navigator.onLine) {
      setConnection("offline");
      setChecking(false);
      return;
    }

    checkingRef.current = true;
    if (showProgress) setChecking(true);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4000);
    try {
      const result = await apiRequest<{ status: string }>("/api/health", {
        cache: "no-store",
        signal: controller.signal,
      });
      setConnection(result.status === "ok" ? "online" : "service-unavailable");
    } catch {
      setConnection("service-unavailable");
    } finally {
      window.clearTimeout(timeout);
      checkingRef.current = false;
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    connectionRef.current = connection;
  }, [connection]);

  useEffect(() => {
    const handleOffline = () => {
      setConnection("offline");
      setChecking(false);
    };
    const handleOnline = () => void checkConnection();
    const interval = window.setInterval(() => {
      if (connectionRef.current !== "online") void checkConnection();
    }, 8000);

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    void checkConnection();
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [checkConnection]);

  if (connection === "online") return null;

  return (
    <aside
      aria-label={t("Hali ya mtandao")}
      aria-live="polite"
      className="network-notice"
      role="status"
    >
      <span className="network-mark" aria-hidden="true">
        {checking || connection === "service-unavailable" ? <Wifi className="network-waves" size={21} /> : <WifiOff size={21} />}
        <span className="network-orbit" />
      </span>
      <span className="network-copy">
        <strong>{checking ? t("Inatafuta mtandao...") : connection === "offline" ? t("Mtandao haupatikani") : t("Huduma haipatikani")}</strong>
        <span>{checking ? t("Inaunganisha tena kwenye huduma.") : connection === "offline" ? t("Ripoti yako inaweza kuhifadhiwa na kutumwa mtandao ukirejea.") : t("Mtandao upo, lakini seva ya programu haipatikani kwa sasa.")}</span>
      </span>
      <button
        aria-label={t("Jaribu kuunganisha tena")}
        className="network-retry"
        disabled={checking}
        onClick={() => void checkConnection(true)}
        type="button"
      >
        {checking ? <LoaderCircle className="animate-spin" size={17} aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />}
        <span>{checking ? t("Inajaribu") : t("Jaribu tena")}</span>
      </button>
    </aside>
  );
}
