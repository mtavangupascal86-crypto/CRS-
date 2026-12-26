import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { resolveApiUrl } from "../lib/api";
import { useLanguage } from "../features/language/LanguageProvider";

interface ProtectedImageProps {
  src: string;
  token: string;
  alt: string;
  className?: string;
}

/**
 * Fetches an auth-protected uploaded image with the Bearer token
 * and displays it via a short-lived blob URL.
 */
export default function ProtectedImage({ src, token, alt, className = "" }: ProtectedImageProps) {
  const { t } = useLanguage();
  const [objectUrl, setObjectUrl] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl = "";
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    setObjectUrl("");

    fetch(resolveApiUrl(src), {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Failed to load image");
        return response.blob();
      })
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      })
      .catch((error: unknown) => {
        if (!active || (error instanceof DOMException && error.name === "AbortError")) return;
        setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [src, token]);

  if (loading) {
    return (
      <div
        aria-label={t("Inapakia picha...")}
        className={`flex h-44 w-full animate-pulse items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-400 ${className}`}
        role="status"
      >
        {t("Inapakia picha...")}
      </div>
    );
  }

  if (failed || !objectUrl) {
    return (
      <div className={`flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-500 ${className}`}>
        <ImageOff size={15} aria-hidden="true" />
        <span>{t("Imeshindikana kupakia picha.")}</span>
      </div>
    );
  }

  return (
    <img
      alt={alt}
      className={`max-h-72 w-full rounded-xl border border-slate-200 bg-slate-50 object-contain ${className}`}
      src={objectUrl}
    />
  );
}
