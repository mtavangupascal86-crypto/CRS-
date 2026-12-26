import { Languages } from "lucide-react";
import { useLanguage } from "./LanguageProvider";

export default function LanguageToggle() {
  const { language, setLanguage } = useLanguage();
  return (
    <label className="language-toggle" title={language === "sw" ? "Change language" : "Badilisha lugha"}>
      <Languages size={16} aria-hidden="true" />
      <span className="sr-only">{language === "sw" ? "Lugha" : "Language"}</span>
      <select
        aria-label={language === "sw" ? "Chagua lugha" : "Choose language"}
        onChange={(event) => setLanguage(event.target.value as "sw" | "en-US")}
        value={language}
      >
        <option value="sw">Kiswahili</option>
        <option value="en-US">English (US)</option>
      </select>
    </label>
  );
}
