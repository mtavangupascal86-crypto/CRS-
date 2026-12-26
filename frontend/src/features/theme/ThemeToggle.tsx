import { Moon, Sun } from "lucide-react";
import { useTheme } from "./ThemeProvider";
import { useLanguage } from "../language/LanguageProvider";

export default function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const { t } = useLanguage();
  const isDark = theme === "dark";
  const label = isDark ? t("Washa hali ya mwanga") : t("Washa hali ya giza");

  return (
    <button
      aria-label={label}
      aria-pressed={isDark}
      className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-[#93c5fd] hover:bg-slate-50 hover:text-[#2563eb]"
      onClick={toggleTheme}
      title={label}
      type="button"
    >
      {isDark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
    </button>
  );
}
