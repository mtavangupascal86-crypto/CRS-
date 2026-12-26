import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Camera, ChevronDown, LoaderCircle, LogOut, Trash2, UserRound } from "lucide-react";
import ProtectedImage from "../../components/ProtectedImage";
import { apiRequest, uploadEvidence, type CampusUser } from "../../lib/api";
import LanguageToggle from "../language/LanguageToggle";
import { useLanguage } from "../language/LanguageProvider";
import ThemeToggle from "../theme/ThemeToggle";

interface UserAccountMenuProps {
  token: string;
  user: CampusUser;
  onUserUpdated: (user: CampusUser) => void;
  onLogout: () => void;
}

async function prepareAvatar(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Kivinjari hiki hakiwezi kuandaa picha.");
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Picha imeshindwa kuandaliwa.")), "image/jpeg", 0.82);
    });
    return blob;
  } finally {
    bitmap.close();
  }
}

export default function UserAccountMenu({ token, user, onUserUpdated, onLogout }: UserAccountMenuProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function saveAvatar(avatarUrl: string | null) {
    const result = await apiRequest<{ user: CampusUser }>("/api/auth/profile", {
      method: "PATCH",
      token,
      body: JSON.stringify({ avatarUrl }),
    });
    onUserUpdated(result.user);
  }

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    if (!file.type.startsWith("image/")) {
      setError(t("Chagua picha ya JPEG, PNG au WebP."));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError(t("Picha ya wasifu haiwezi kuzidi 10 MB."));
      return;
    }
    setSaving(true);
    try {
      const compressed = await prepareAvatar(file);
      const avatarUrl = await uploadEvidence(token, compressed);
      await saveAvatar(avatarUrl);
    } catch (failure) {
      setError(failure instanceof Error ? t(failure.message) : t("Imeshindikana kuhifadhi picha ya wasifu."));
    } finally {
      setSaving(false);
    }
  }

  async function removePhoto() {
    setSaving(true);
    setError("");
    try {
      await saveAvatar(null);
    } catch (failure) {
      setError(failure instanceof Error ? t(failure.message) : t("Imeshindikana kuhifadhi picha ya wasifu."));
    } finally {
      setSaving(false);
    }
  }

  const initials = user.fullName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");

  return (
    <div className="relative" ref={rootRef}>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t("Simamia akaunti")}
        className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white py-1 pl-1 pr-2 text-slate-700 transition hover:border-[#93c5fd] hover:bg-slate-50"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        {user.avatarUrl ? (
          <span className="block h-9 w-9 shrink-0 overflow-hidden rounded-lg"><ProtectedImage alt={t("Picha ya wasifu")} className="h-full w-full object-cover" src={user.avatarUrl} token={token} /></span>
        ) : (
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#eff6ff] text-sm font-bold text-[#1d4ed8]">{initials || <UserRound size={17} />}</span>
        )}
        <span className="hidden max-w-32 truncate text-xs font-semibold sm:block">{user.fullName}</span>
        <ChevronDown aria-hidden="true" size={15} />
      </button>

      {open && (
        <section aria-label={t("Akaunti na mipangilio")} className="absolute right-0 z-50 mt-2 w-[min(21rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl" role="dialog">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            {user.avatarUrl ? (
              <span className="block h-14 w-14 shrink-0 overflow-hidden rounded-xl"><ProtectedImage alt={t("Picha ya wasifu")} className="h-full w-full object-cover" src={user.avatarUrl} token={token} /></span>
            ) : (
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#eff6ff] text-lg font-bold text-[#1d4ed8]">{initials || <UserRound size={22} />}</span>
            )}
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-slate-800">{user.fullName}</h2>
              <p className="mt-0.5 truncate text-xs text-slate-500">{user.ssoId}</p>
              {user.departmentUnit && <p className="mt-0.5 truncate text-xs text-slate-500">{t(user.departmentUnit)}</p>}
            </div>
          </div>

          <div className="border-b border-slate-100 py-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t("Picha ya wasifu")}</h3>
            <input accept="image/*" className="sr-only" onChange={(event) => void handlePhotoChange(event)} ref={inputRef} type="file" />
            <div className="flex gap-2">
              <button className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#eff6ff] px-3 text-xs font-semibold text-[#1d4ed8] hover:bg-[#dbeafe] disabled:opacity-60" disabled={saving} onClick={() => inputRef.current?.click()} type="button">
                {saving ? <LoaderCircle className="animate-spin" size={16} /> : <Camera size={16} />}
                {user.avatarUrl ? t("Badili picha ya wasifu") : t("Weka picha ya wasifu")}
              </button>
              {user.avatarUrl && <button aria-label={t("Ondoa picha ya wasifu")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60" disabled={saving} onClick={() => void removePhoto()} type="button"><Trash2 size={16} /></button>}
            </div>
            {error && <p className="mt-2 text-xs text-rose-700" role="alert">{error}</p>}
          </div>

          <div className="space-y-3 border-b border-slate-100 py-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("Mipangilio ya akaunti")}</h3>
            <div className="flex items-center justify-between gap-3"><span className="text-sm text-slate-700">{t("Lugha")}</span><LanguageToggle /></div>
            <div className="flex items-center justify-between gap-3"><span className="text-sm text-slate-700">{t("Mandhari")}</span><ThemeToggle /></div>
          </div>

          <button className="mt-3 flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50" onClick={onLogout} type="button">
            <LogOut size={17} aria-hidden="true" /> {t("Toka")}
          </button>
        </section>
      )}
    </div>
  );
}
