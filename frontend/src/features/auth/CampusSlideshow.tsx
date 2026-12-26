import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../language/LanguageProvider";

const slides = [
  "/images/cive-campus.svg",
  "/images/cive-lab.svg",
  "/images/cive-grounds.svg",
];

export default function CampusSlideshow() {
  const { t } = useLanguage();
  const [frame, setFrame] = useState<{ current: number; previous: number | null }>({
    current: 0,
    previous: null,
  });
  const [paused, setPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const cleanupTimeout = useRef<number | null>(null);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setPrefersReducedMotion(preference.matches);
    preference.addEventListener("change", updatePreference);
    return () => preference.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    if (paused || prefersReducedMotion) return;

    const interval = window.setInterval(() => {
      setFrame((current) => ({
        current: (current.current + 1) % slides.length,
        previous: current.current,
      }));
      if (cleanupTimeout.current !== null) window.clearTimeout(cleanupTimeout.current);
      cleanupTimeout.current = window.setTimeout(() => {
        setFrame((current) => ({ ...current, previous: null }));
        cleanupTimeout.current = null;
      }, 1100);
    }, 30_000);

    return () => {
      window.clearInterval(interval);
      if (cleanupTimeout.current !== null) window.clearTimeout(cleanupTimeout.current);
    };
  }, [paused, prefersReducedMotion]);

  return (
    <div className="pointer-events-none absolute inset-0">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {frame.previous !== null && (
          <img
            alt=""
            className="campus-slide campus-slide-exit"
            src={slides[frame.previous]}
          />
        )}
        <img
          alt=""
          className={`campus-slide campus-slide-current${frame.previous !== null ? " campus-slide-enter" : ""}${paused && frame.previous === null ? " campus-slide-paused" : ""}`}
          key={frame.current}
          src={slides[frame.current]}
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#0f172a]/80 via-[#1e293b]/65 to-[#0f172a]/90" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0f172a]/40 via-transparent to-[#0f172a]/20" />
      </div>
      {!prefersReducedMotion && (
        <div className="pointer-events-none absolute bottom-5 right-6 z-20 flex items-center gap-2 sm:bottom-7 sm:right-8">
          <button
            aria-label={paused ? t("Endeleza slaidi za picha za campus") : t("Simamisha slaidi za picha za campus")}
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#0f172a]/55 text-white ring-1 ring-white/30 transition hover:bg-[#0f172a]/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            onClick={() => setPaused((current) => !current)}
            title={paused ? t("Endeleza slaidi") : t("Simamisha slaidi")}
            type="button"
          >
            {paused ? <Play size={15} fill="currentColor" aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
          </button>
          <div aria-hidden="true" className="flex items-center gap-1.5">
            {slides.map((slide, index) => (
              <span
                className={`h-1.5 rounded-full transition-all duration-500 ${index === frame.current ? "w-6 bg-white" : "w-1.5 bg-white/45"}`}
                key={slide}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
