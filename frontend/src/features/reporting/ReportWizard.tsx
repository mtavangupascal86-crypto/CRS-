import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BedDouble,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  Copy,
  Droplets,
  FileImage,
  Footprints,
  Globe2,
  House,
  LoaderCircle,
  MapPin,
  Navigation,
  ShieldAlert,
  ShieldCheck,
  Trees,
  Trash2,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  apiRequest,
  ApiError,
  uploadEvidence,
  type CampusLocation,
  type CampusUser,
  type Category,
  type Ticket,
} from "../../lib/api";
import {
  listPendingReports,
  removePendingReport,
  savePendingReport,
  type PendingReport,
  type ReportSubmission,
} from "../../lib/offlineQueue";
import ReporterHeader from "./ReporterHeader";
import { useLanguage } from "../language/LanguageProvider";

interface ReportWizardProps {
  token: string;
  user: CampusUser;
  onUserUpdated: (user: CampusUser) => void;
  onLogout: () => void;
  onOpenDashboard: (ticketId?: string) => void;
}

interface CategoryCopy {
  swahili: string;
  description: string;
}

type SubmissionResult =
  | { kind: "submitted"; ticketId: string; ticketCode: string }
  | { kind: "queued"; id: string };

const categoryIcons: Record<string, LucideIcon> = {
  Droplets,
  Zap,
  Wifi,
  Building2,
  BedDouble,
  Trees,
  ShieldAlert,
};

const categoryCopy: Record<string, CategoryCopy> = {
  "Water, Plumbing & Drainage": {
    swahili: "Maji, mabomba na mifereji",
    description: "Uvujaji, bomba au mifereji iliyoziba",
  },
  "Electricity, Lighting & Power": {
    swahili: "Umeme na taa",
    description: "Soketi, hitilafu ya umeme au taa",
  },
  "Internet, Wi-Fi & Lab Equipment": {
    swahili: "Intaneti na vifaa vya maabara",
    description: "Wi-Fi, kompyuta au projekta",
  },
  "Buildings, Furniture & Offices": {
    swahili: "Majengo, samani na ofisi",
    description: "Milango, madirisha, madawati au AC",
  },
  "Hostel & Accommodation": {
    swahili: "Hosteli na malazi",
    description: "Vitanda, bafu au kufuli la chumba",
  },
  "Environment, Sanitation & Grounds": {
    swahili: "Usafi na mazingira",
    description: "Taka, njia au eneo la nje",
  },
  "Security & Emergency Safety": {
    swahili: "Usalama na dharura",
    description: "Hatari, tukio au eneo lisilo salama",
  },
};

const steps = [
  { title: "Tatizo", subtitle: "Chagua kinachohitaji msaada" },
  { title: "Eneo", subtitle: "Tueleze kilipo" },
  { title: "Maelezo", subtitle: "Eleza na tuma" },
];

function getApiMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Imeshindikana kukamilisha ombi. Jaribu tena.";
}

function isNetworkError(error: unknown): boolean {
  return !navigator.onLine || error instanceof TypeError;
}

function makeCanvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Kivinjari kimeshindwa kubana picha hii."));
      },
      type,
      quality,
    );
  });
}

async function compressImage(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const maxBytes = 180 * 1024;
  let scale = Math.min(1, 900 / image.width);
  let quality = 0.75;

  try {
    for (let attempt = 0; attempt < 18; attempt += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Kivinjari hiki hakiwezi kuandaa picha.");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      let blob = await makeCanvasBlob(canvas, "image/webp", quality);
      if (blob.type !== "image/webp" || blob.size > maxBytes) {
        const jpegBlob = await makeCanvasBlob(canvas, "image/jpeg", quality);
        if (jpegBlob.size < blob.size) blob = jpegBlob;
      }
      if (blob.size <= maxBytes && ["image/webp", "image/jpeg", "image/png"].includes(blob.type)) {
        return blob;
      }

      if (quality > 0.5) {
        quality = Math.max(0.5, quality - 0.1);
      } else {
        scale *= 0.82;
        quality = 0.75;
      }
      if (canvas.width <= 320 && blob.size > maxBytes) break;
    }
  } finally {
    image.close();
  }

  throw new Error("Picha imeshindwa kubanwa chini ya 180 KB. Chagua picha ndogo zaidi.");
}

function getLocationLabel(location: CampusLocation, translate: (text: string) => string): string {
  const building = translate(location.buildingOrZoneName);
  const spot = location.specificSpot ? translate(location.specificSpot) : "";
  return [building, spot && spot !== building ? spot : ""].filter(Boolean).join(" · ");
}

export default function ReportWizard({ token, user, onUserUpdated, onLogout, onOpenDashboard }: ReportWizardProps) {
  const { language, t } = useLanguage();
  const [categories, setCategories] = useState<Category[]>([]);
  const [locations, setLocations] = useState<CampusLocation[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [step, setStep] = useState(0);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [environment, setEnvironment] = useState<"INDOOR" | "OUTDOOR">("INDOOR");
  const [building, setBuilding] = useState("");
  const [locationId, setLocationId] = useState<number | null>(null);
  const [qrLocation, setQrLocation] = useState<CampusLocation | null>(null);
  const [qrError, setQrError] = useState("");
  const [gps, setGps] = useState<{ latitude: number; longitude: number } | null>(null);
  const [gpsError, setGpsError] = useState("");
  const [capturingGps, setCapturingGps] = useState(false);
  const [description, setDescription] = useState("");
  const [customSpotNote, setCustomSpotNote] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [image, setImage] = useState<Blob | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [imageError, setImageError] = useState("");
  const [compressing, setCompressing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [submission, setSubmission] = useState<SubmissionResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [pendingReports, setPendingReports] = useState<PendingReport[]>([]);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [queueError, setQueueError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState("");
  const imageInput = useRef<HTMLInputElement>(null);
  const syncingRef = useRef(false);
  const qrSlug = useMemo(() => new URLSearchParams(window.location.search).get("loc"), []);

  const selectedLocation = locations.find((item) => item.id === locationId) ?? null;
  const verifiedQrLocation = qrLocation && selectedLocation?.id === qrLocation.id ? qrLocation : null;
  const buildings = useMemo(
    () =>
      [...new Set(locations.filter((item) => item.environmentType === environment).map((item) => item.buildingOrZoneName))].sort(),
    [environment, locations],
  );
  const locationOptions = useMemo(
    () =>
      locations.filter(
        (item) =>
          item.environmentType === environment &&
          (environment === "OUTDOOR" || !building || item.buildingOrZoneName === building),
      ),
    [building, environment, locations],
  );

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError("");
    try {
      const [categoryResult, locationResult] = await Promise.all([
        apiRequest<{ data: Category[] }>("/api/categories"),
        apiRequest<{ data: CampusLocation[] }>("/api/locations"),
      ]);
      setCategories(categoryResult.data);
      setLocations(locationResult.data);
    } catch (error) {
      setCatalogError(getApiMessage(error));
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    if (!qrSlug) return;
    let active = true;
    apiRequest<{ data: CampusLocation }>(`/api/locations/qr/${encodeURIComponent(qrSlug)}`)
      .then(({ data }) => {
        if (!active) return;
        setQrLocation(data);
        setLocationId(data.id);
        setEnvironment(data.environmentType);
        setBuilding(data.buildingOrZoneName);
        setQrError("");
      })
      .catch((error: unknown) => {
        if (active) setQrError(getApiMessage(error));
      });
    return () => {
      active = false;
    };
  }, [qrSlug]);

  useEffect(() => {
    if (!imagePreview) return;
    return () => URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  const refreshPending = useCallback(async () => {
    const allReports = await listPendingReports();
    setPendingReports(allReports.filter((item) => item.reporterId === user.id));
  }, [user.id]);

  const syncPending = useCallback(async () => {
    if (!token || !navigator.onLine || syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    setQueueError("");
    setSyncNotice("");
    try {
      const allReports = await listPendingReports();
      const ownedReports = allReports.filter((item) => item.reporterId === user.id);
      for (const queued of ownedReports) {
        if (queued.lastError) continue;
        try {
          const evidenceUrl =
            queued.submission.evidenceUrl ??
            (queued.image ? await uploadEvidence(token, queued.image) : null);
          const result = await apiRequest<{ data: Ticket }>("/api/tickets", {
            method: "POST",
            token,
            body: JSON.stringify({
              ...queued.submission,
              evidenceUrl,
              clientRequestId: queued.id,
            }),
          });
          await removePendingReport(queued.id);
          setSubmission((current) =>
            current?.kind === "queued" && current.id === queued.id
              ? { kind: "submitted", ticketId: result.data.id, ticketCode: result.data.ticketCode }
              : current,
          );
          setSyncNotice(
            language === "sw"
              ? `Ripoti iliyokuwa imehifadhiwa imetumwa. Namba ya ufuatiliaji: ${result.data.ticketCode}`
              : `Offline report synced. Tracking number: ${result.data.ticketCode}`,
          );
        } catch (error) {
          if (error instanceof ApiError && error.status < 500) {
            await savePendingReport({ ...queued, lastError: error.message });
          } else {
            break;
          }
        }
      }
      await refreshPending();
    } catch (error) {
      setQueueError(getApiMessage(error));
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [language, refreshPending, token, user.id]);

  useEffect(() => {
    let active = true;
    const loadAndSync = async () => {
      try {
        await refreshPending();
        if (active && navigator.onLine) void syncPending();
      } catch (error) {
        if (active) setQueueError(getApiMessage(error));
      }
    };
    const handleOnline = () => {
      setIsOnline(true);
      void syncPending();
    };
    const handleOffline = () => setIsOnline(false);
    void loadAndSync();
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [refreshPending, syncPending]);

  function chooseEnvironment(value: "INDOOR" | "OUTDOOR") {
    setEnvironment(value);
    setBuilding("");
    setLocationId(null);
    setGps(null);
    setGpsError("");
  }

  function chooseLocation(value: string) {
    const id = Number(value);
    const selected = locations.find((item) => item.id === id);
    setLocationId(selected?.id ?? null);
    if (selected) setBuilding(selected.buildingOrZoneName);
  }

  function goForward() {
    setFormError("");
    if (step === 0) {
      if (!categoryId) {
        setFormError(t("Chagua aina ya tatizo ili kuendelea."));
        return;
      }
      if (qrLocation && locationId === qrLocation.id) {
        setStep(2);
      } else {
        setStep(1);
      }
      return;
    }
    if (step === 1) {
      if (!locationId) {
        setFormError(t("Chagua jengo au eneo la nje."));
        return;
      }
      setStep(2);
    }
  }

  async function handleGps() {
    setGpsError("");
    if (!navigator.geolocation) {
      setGpsError(t("Kifaa hiki hakiungi mkono kupata GPS."));
      return;
    }
    setCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setGps({ latitude: Number(coords.latitude.toFixed(7)), longitude: Number(coords.longitude.toFixed(7)) });
        setGpsError("");
        setCapturingGps(false);
      },
      (error) => {
        setGpsError(
          error.code === error.PERMISSION_DENIED
            ? t("Ruhusu location kwenye browser ili kuongeza GPS.")
            : t("GPS haikupatikana. Jaribu tena au endelea bila GPS."),
        );
        setCapturingGps(false);
      },
      { enableHighAccuracy: true, maximumAge: 60_000, timeout: 12_000 },
    );
  }

  async function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImageError("");
    if (!file.type.startsWith("image/")) {
      setImageError(t("Chagua picha ya JPEG, PNG au WebP."));
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setImageError(t("Picha ghafi haiwezi kuzidi 20 MB."));
      return;
    }
    setCompressing(true);
    try {
      const compressed = await compressImage(file);
      setImage(compressed);
      setImagePreview(URL.createObjectURL(compressed));
    } catch (error) {
      // Keep the current attachment if replacing it fails to compress.
      setImageError(getApiMessage(error));
    } finally {
      setCompressing(false);
    }
  }

  function buildSubmission(evidenceUrl: string | null = null): ReportSubmission {
    if (!categoryId || !locationId) {
      throw new Error("Chagua tatizo na eneo kabla ya kutuma ripoti.");
    }
    return {
      categoryId,
      locationId,
      description: description.trim(),
      isAnonymous,
      gpsLat: gps?.latitude ?? null,
      gpsLng: gps?.longitude ?? null,
      customSpotNote: customSpotNote.trim() || null,
      evidenceUrl,
    };
  }

  async function saveToOfflineQueue(evidenceUrl: string | null = null, requestId = crypto.randomUUID()) {
    const queued: PendingReport = {
      id: requestId,
      reporterId: user.id,
      submission: buildSubmission(evidenceUrl),
      image,
      createdAt: new Date().toISOString(),
      lastError: null,
    };
    await savePendingReport(queued);
    await refreshPending();
    setSubmission({ kind: "queued", id: queued.id });
  }

  async function submitReport() {
    setFormError("");
    if (description.trim().length < 10) {
      setFormError(t("Maelezo yawe na angalau herufi 10."));
      return;
    }
    if (!categoryId || !locationId) {
      setFormError(t("Chagua tatizo na eneo kabla ya kutuma ripoti."));
      return;
    }

    setBusy(true);
    try {
      const requestId = crypto.randomUUID();
      if (!navigator.onLine) {
        await saveToOfflineQueue(null, requestId);
        return;
      }
      let evidenceUrl: string | null = null;
      try {
        if (image) evidenceUrl = await uploadEvidence(token, image);
        const result = await apiRequest<{ data: Ticket }>("/api/tickets", {
          method: "POST",
          token,
          body: JSON.stringify({ ...buildSubmission(evidenceUrl), evidenceUrl, clientRequestId: requestId }),
        });
        setSubmission({ kind: "submitted", ticketId: result.data.id, ticketCode: result.data.ticketCode });
      } catch (error) {
        if (isNetworkError(error)) {
          await saveToOfflineQueue(evidenceUrl, requestId);
          return;
        }
        throw error;
      }
    } catch (error) {
      setFormError(getApiMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function retryPending() {
    setQueueError("");
    try {
      const allReports = await listPendingReports();
      const ownedReports = allReports.filter((item) => item.reporterId === user.id);
      await Promise.all(ownedReports.map((item) => savePendingReport({ ...item, lastError: null })));
      await refreshPending();
      await syncPending();
    } catch (error) {
      setQueueError(getApiMessage(error));
    }
  }

  async function discardPending(id: string) {
    try {
      await removePendingReport(id);
      await refreshPending();
      if (submission?.kind === "queued" && submission.id === id) setSubmission(null);
    } catch (error) {
      setQueueError(getApiMessage(error));
    }
  }

  async function copyTicketCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setFormError("Browser haikuruhusu kunakili. Unaweza kuchagua namba na kuinakili mwenyewe.");
    }
  }

  function startAnotherReport() {
    setSubmission(null);
    setStep(0);
    setCategoryId(null);
    setDescription("");
    setCustomSpotNote("");
    setIsAnonymous(false);
    setGps(null);
    setFormError("");
    setImage(null);
    setImagePreview("");
    setImageError("");
    setCopied(false);
  }

  const selectedCategory = categories.find((item) => item.id === categoryId) ?? null;
  const selectedCategoryLabel = selectedCategory
    ? t(categoryCopy[selectedCategory.name]?.swahili ?? selectedCategory.name)
    : "";
  const selectedLocationLabel = selectedLocation ? getLocationLabel(selectedLocation, t) : "";

  return (
    <main className="app-canvas page-enter min-h-screen bg-[#f8fafc] pb-10 text-slate-900">
      <ReporterHeader
        activeView="report"
        onLogout={onLogout}
        onNavigate={(view) => view === "dashboard" && onOpenDashboard()}
        onUserUpdated={onUserUpdated}
        token={token}
        user={user}
      />

      <div className="mx-auto max-w-7xl px-4 pt-7 sm:px-7 sm:pt-10">
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#eff6ff] px-3 py-1.5 text-xs font-semibold text-[#2563eb]">
              <span className="h-2 w-2 rounded-full bg-[#2563eb]" />
              {t("CIVE ISSUE REPORTING")}
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.4rem]">{t("Tuarifu. Tutaelekeza.")}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500 sm:text-base">
              {t("Tuma changamoto ya campus kwa hatua chache. Timu sahihi itapokea taarifa yako.")}
            </p>
          </div>
          <div className="hidden items-center gap-2 text-xs font-medium text-slate-400 sm:flex">
            <ShieldCheck size={16} className="text-[#2563eb]" aria-hidden="true" />
            {t("Maelezo yako yanashughulikiwa kwa usalama")}
          </div>
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section className="ui-card overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_16px_50px_-40px_rgba(15,76,67,0.35)]">
            <div className="border-b border-slate-100 px-5 py-5 sm:px-8 sm:py-6">
              {submission ? (
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    {submission.kind === "submitted" ? <CheckCircle2 size={21} /> : <Clock3 size={21} />}
                  </span>
                  <div>
                    <p className="font-semibold">{submission.kind === "submitted" ? t("Ripoti imetumwa") : t("Ripoti imehifadhiwa")}</p>
                    <p className="text-sm text-slate-500">
                      {submission.kind === "submitted" ? t("Namba yako ya ufuatiliaji iko hapa chini.") : t("Itatumwa mtandao utakaporejea.")}
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2 sm:gap-4">
                    {steps.map((item, index) => {
                      const complete = index < step;
                      const active = index === step;
                      return (
                        <button
                          aria-current={active ? "step" : undefined}
                          className={`group flex min-h-12 items-center gap-2 rounded-xl px-2 text-left transition sm:gap-3 sm:px-3 ${
                            active ? "bg-[#eff6ff]" : "hover:bg-slate-50"
                          }`}
                          disabled={index > step}
                          key={item.title}
                          onClick={() => index < step && setStep(index)}
                          type="button"
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                              complete
                                ? "bg-[#2563eb] text-white"
                                : active
                                  ? "bg-[#2563eb] text-white"
                                  : "bg-slate-100 text-slate-400"
                            }`}
                          >
                            {complete ? <Check size={15} /> : index + 1}
                          </span>
                          <span className="min-w-0">
                            <span className={`block truncate text-xs font-semibold sm:text-sm ${active ? "text-[#1d4ed8]" : "text-slate-600"}`}>
                              {t(item.title)}
                            </span>
                            <span className="hidden truncate text-[11px] text-slate-400 md:block">{t(item.subtitle)}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div
                    aria-label={t("Maendeleo ya ripoti")}
                    aria-valuemax={steps.length}
                    aria-valuemin={1}
                    aria-valuenow={step + 1}
                    aria-valuetext={`${t("Hatua")} ${step + 1} ${t("kati ya")} ${steps.length}: ${t(steps[step].title)}`}
                    className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100"
                    role="progressbar"
                  >
                    <div
                      className="h-full rounded-full bg-[#2563eb] transition-[width] duration-300"
                      style={{ width: `${((step + 1) / steps.length) * 100}%` }}
                    />
                  </div>
                </>
              )}
            </div>

            {pendingReports.length > 0 && (
              <div className="mx-5 mt-5 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 sm:mx-8 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <Clock3 size={18} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-amber-950">
                      {pendingReports.length} {t(pendingReports.length === 1 ? "ripoti inasubiri" : "ripoti zinasubiri")} {t("kutumwa")}
                    </p>
                    <p className="mt-0.5 text-xs leading-5 text-amber-800">
                      {pendingReports.some((item) => item.lastError)
                        ? t("Kuna ripoti inayohitaji kujaribiwa tena.")
                        : t("Zitasawazishwa mtandao unapopatikana.")}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2 pl-7 sm:pl-0">
                  <button
                    className="min-h-11 rounded-lg bg-amber-800 px-3 text-xs font-semibold text-white hover:bg-amber-900 disabled:opacity-60"
                    disabled={syncing || !isOnline}
                    onClick={() => void retryPending()}
                    type="button"
                  >
                    {syncing ? t("Inatuma...") : t("Jaribu kutuma")}
                  </button>
                  {pendingReports.some((item) => item.lastError) && (
                    <button
                      aria-label={t("Ondoa ripoti zilizoshindwa kutumwa")}
                      className="flex h-11 w-11 items-center justify-center rounded-lg border border-amber-300 text-amber-900 hover:bg-amber-100"
                      onClick={() => void Promise.all(pendingReports.filter((item) => item.lastError).map((item) => discardPending(item.id)))}
                      type="button"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {queueError && (
              <div className="mx-5 mt-4 flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-800 sm:mx-8" role="alert">
                <AlertCircle size={16} aria-hidden="true" /> {t(queueError)}
              </div>
            )}
            {syncNotice && (
              <div className="mx-5 mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800 sm:mx-8" role="status">
                <CheckCircle2 size={16} aria-hidden="true" /> {syncNotice}
              </div>
            )}

            {submission ? (
              <div className="px-5 py-8 sm:px-8 sm:py-10">
                <div className="mx-auto max-w-lg text-center">
                  <span
                    className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl ${
                      submission.kind === "submitted" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {submission.kind === "submitted" ? <BadgeCheck size={34} /> : <Clock3 size={31} />}
                  </span>
                  <h2 aria-live="polite" className="mt-5 text-2xl font-semibold tracking-tight">
                    {submission.kind === "submitted" ? t("Asante kwa kuripoti") : t("Imehifadhiwa kwenye kifaa")}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    {submission.kind === "submitted"
                      ? t("Taarifa imeelekezwa kwa timu inayohusika. Tumia namba hii kufuatilia ripoti yako.")
                      : t("Ripoti yako itatumwa kiotomatiki utakapopata mtandao. Ipo salama kwenye foleni ya kifaa hiki.")}
                  </p>

                  {submission.kind === "submitted" ? (
                    <div className="mt-6 rounded-2xl border border-[#dbeafe] bg-[#f8fafc] p-5 text-left">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#1e40af]">{t("Namba ya ufuatiliaji")}</span>
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> {t("Imetumwa")}
                        </span>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <code className="break-all text-xl font-bold tracking-wide text-[#1e40af] sm:text-2xl">
                          {submission.ticketCode}
                        </code>
                        <button
                          className="inline-flex h-11 items-center gap-2 rounded-lg border border-[#bfdbfe] bg-white px-3 text-sm font-semibold text-[#1d4ed8] transition hover:bg-[#eff6ff]"
                          onClick={() => void copyTicketCode(submission.ticketCode)}
                          type="button"
                        >
                          {copied ? <Check size={16} /> : <Copy size={16} />}
                          {copied ? t("Imenakiliwa") : t("Nakili")}
                        </button>
                      </div>
                      <span aria-live="polite" className="sr-only">
                        {copied ? t("Namba ya ufuatiliaji imenakiliwa") : ""}
                      </span>
                    </div>
                  ) : (
                    <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left">
                      <p className="text-sm font-semibold text-amber-950">{t("Namba ya foleni")}</p>
                      <code className="mt-1 block text-base font-bold text-amber-900">OFFLINE-{submission.id.slice(0, 8).toUpperCase()}</code>
                      <p className="mt-2 text-xs leading-5 text-amber-800">{t("Hii si tracking code ya mwisho; utapokea code halisi baada ya kusawazisha.")}</p>
                    </div>
                  )}

                  <div className="mt-7 flex flex-wrap justify-center gap-3">
                    <button
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#2563eb] px-5 text-sm font-semibold text-white transition hover:bg-[#1d4ed8]"
                      onClick={startAnotherReport}
                      type="button"
                    >
                      {t("Tuma ripoti nyingine")} <ArrowRight size={16} aria-hidden="true" />
                    </button>
                    {submission.kind === "submitted" && (
                      <button
                        className="inline-flex h-12 items-center justify-center rounded-xl border border-[#bfdbfe] bg-white px-5 text-sm font-semibold text-[#1d4ed8] transition hover:bg-[#eff6ff]"
                        onClick={() => onOpenDashboard(submission.ticketId)}
                        type="button"
                      >
                        {t("Fuatilia ripoti zangu")}
                      </button>
                    )}
                  </div>
                  {formError && <p className="mt-3 text-sm text-rose-700" role="alert">{t(formError)}</p>}
                </div>
              </div>
            ) : loadingCatalog ? (
              <div aria-busy="true" aria-label={t("Inapakia aina za changamoto na maeneo")} className="animate-pulse px-5 py-8 sm:px-8" role="status">
                <div className="h-5 w-40 rounded bg-slate-100" />
                <div className="mt-3 h-4 w-64 rounded bg-slate-100" />
                <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {Array.from({ length: 6 }, (_, index) => (
                    <div className="h-28 rounded-2xl bg-slate-100" key={index} />
                  ))}
                </div>
              </div>
            ) : catalogError ? (
              <div className="px-5 py-12 text-center sm:px-8">
                <AlertCircle className="mx-auto text-rose-600" size={28} aria-hidden="true" />
                <p className="mt-3 font-semibold">{t("Imeshindikana kupakia taarifa")}</p>
                <p className="mt-1 text-sm text-slate-500">{t(catalogError)}</p>
                <button className="mt-5 h-11 rounded-xl bg-[#2563eb] px-4 text-sm font-semibold text-white" onClick={() => void loadCatalog()} type="button">
                  {t("Jaribu tena")}
                </button>
              </div>
            ) : (
              <>
                <div className="min-h-[400px] px-5 py-6 sm:px-8 sm:py-8">
                  {step === 0 && (
                    <div>
                      <div className="mb-5">
                        <h2 className="text-xl font-semibold">{t("Ni changamoto gani?")}</h2>
                        <p className="mt-1 text-sm text-slate-500">{t("Chagua aina moja inayokaribiana zaidi na tatizo.")}</p>
                      </div>
                      {qrLocation && (
                        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900">
                          <BadgeCheck size={18} className="shrink-0 text-emerald-700" aria-hidden="true" />
                          <span className="min-w-0">
                            {t("Eneo la QR limethibitishwa:")} <strong>{getLocationLabel(qrLocation, t)}</strong>
                          </span>
                        </div>
                      )}
                      {qrError && (
                        <p className="mb-4 flex items-center gap-2 text-sm text-rose-700" role="alert">
                          <AlertCircle size={16} /> {t("QR eneo haijathibitishwa:")} {t(qrError)}
                        </p>
                      )}
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {categories.map((item) => {
                          const Icon = (item.iconName && categoryIcons[item.iconName]) || CircleHelp;
                          const copy = categoryCopy[item.name] ?? { swahili: item.name, description: "Chagua kundi hili ikiwa linafaa." };
                          const selected = item.id === categoryId;
                          return (
                            <button
                              aria-pressed={selected}
                              className={`category-option group relative min-h-[126px] rounded-2xl border p-3.5 text-left transition sm:p-4 ${
                                selected
                                  ? "border-[#2563eb] bg-[#eff6ff] ring-2 ring-[#2563eb]/15"
                                  : "border-slate-200 bg-white hover:border-[#93c5fd] hover:bg-[#f8fafc]"
                              }`}
                              key={item.id}
                              onClick={() => {
                                setCategoryId(item.id);
                                setFormError("");
                              }}
                              type="button"
                            >
                              {selected && (
                                <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-[#2563eb] text-white">
                                  <Check size={12} strokeWidth={3} />
                                </span>
                              )}
                              <span className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${selected ? "bg-[#eff6ff] text-[#2563eb]" : "bg-slate-100 text-slate-600 group-hover:bg-[#eff6ff] group-hover:text-[#1d4ed8]"}`}>
                                <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
                              </span>
                              <span className="block text-sm font-semibold leading-5 text-slate-800">{t(copy.swahili)}</span>
                              <span className="mt-1 block text-[11px] leading-4 text-slate-500">{t(copy.description)}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {step === 1 && (
                    <div>
                      <h2 className="text-xl font-semibold">{t("Tatizo lipo wapi?")}</h2>
                      <p className="mt-1 text-sm text-slate-500">{t("Chagua eneo ndani ya jengo au mazingira ya nje ya campus.")}</p>
                      <div className="mt-5 grid grid-cols-2 gap-3 rounded-2xl bg-slate-100 p-1.5">
                        <button
                          aria-pressed={environment === "INDOOR"}
                          className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition ${
                            environment === "INDOOR" ? "bg-white text-[#1d4ed8] shadow-sm" : "text-slate-500 hover:text-slate-700"
                          }`}
                          onClick={() => chooseEnvironment("INDOOR")}
                          type="button"
                        >
                          <Building2 size={17} aria-hidden="true" /> {t("Ndani ya jengo")}
                        </button>
                        <button
                          aria-pressed={environment === "OUTDOOR"}
                          className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition ${
                            environment === "OUTDOOR" ? "bg-white text-[#1d4ed8] shadow-sm" : "text-slate-500 hover:text-slate-700"
                          }`}
                          onClick={() => chooseEnvironment("OUTDOOR")}
                          type="button"
                        >
                          <Footprints size={17} aria-hidden="true" /> {t("Nje ya majengo")}
                        </button>
                      </div>

                      {environment === "INDOOR" && (
                        <label className="mt-5 block">
                          <span className="mb-2 block text-sm font-semibold text-slate-700">{t("Jengo / block")}</span>
                          <span className="relative block">
                            <select
                              className="h-12 w-full appearance-none rounded-xl border border-slate-200 bg-white px-4 pr-10 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10"
                              onChange={(event) => {
                                setBuilding(event.target.value);
                                setLocationId(null);
                              }}
                              value={building}
                            >
                              <option value="">{t("Chagua jengo")}</option>
                              {buildings.map((item) => <option key={item} value={item}>{t(item)}</option>)}
                            </select>
                            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
                          </span>
                        </label>
                      )}

                      <label className="mt-4 block">
                        <span className="mb-2 block text-sm font-semibold text-slate-700">
                          {environment === "INDOOR" ? t("Chumba / sehemu maalum") : t("Eneo / barabara / landmark")}
                        </span>
                        <span className="relative block">
                          <select
                            className="h-12 w-full appearance-none rounded-xl border border-slate-200 bg-white px-4 pr-10 text-sm outline-none focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
                            disabled={environment === "INDOOR" && !building}
                            onChange={(event) => chooseLocation(event.target.value)}
                            value={locationId ?? ""}
                          >
                            <option value="">
                              {environment === "INDOOR" && !building ? t("Chagua jengo kwanza") : t("Chagua eneo")}
                            </option>
                            {locationOptions.map((item) => (
                              <option key={item.id} value={item.id}>
                                {t(item.specificSpot || item.buildingOrZoneName)}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
                        </span>
                      </label>

                      {selectedLocation && (
                        <div className={`mt-4 flex items-start gap-3 rounded-xl border px-3.5 py-3 ${
                          verifiedQrLocation ? "border-emerald-200 bg-emerald-50" : "border-[#dbeafe] bg-[#f8fafc]"
                        }`}>
                          {verifiedQrLocation ? <BadgeCheck size={19} className="mt-0.5 text-emerald-700" /> : <MapPin size={19} className="mt-0.5 text-[#1d4ed8]" />}
                          <div>
                            <p className="text-sm font-semibold text-slate-800">{selectedLocationLabel}</p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {verifiedQrLocation ? t("Eneo limethibitishwa kupitia QR code.") : selectedLocation.environmentType === "INDOOR" ? t("Eneo la ndani ya jengo.") : t("Eneo la nje ya campus.")}
                            </p>
                          </div>
                        </div>
                      )}

                      {environment === "OUTDOOR" && (
                        <div className="mt-5 rounded-2xl border border-slate-200 p-4">
                          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                            <div>
                              <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                                <Navigation size={16} className="text-[#1d4ed8]" aria-hidden="true" />
                                {t("Ongeza GPS (hiari)")}
                              </p>
                              <p className="mt-1 text-xs leading-5 text-slate-500">{t("Inasaidia timu kutambua sehemu sahihi ya nje.")}</p>
                            </div>
                            <button
                              className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#bfdbfe] px-3.5 text-sm font-semibold text-[#1d4ed8] hover:bg-[#eff6ff] disabled:opacity-60"
                              disabled={capturingGps}
                              onClick={() => void handleGps()}
                              type="button"
                            >
                              {capturingGps ? <LoaderCircle className="animate-spin" size={16} /> : <MapPin size={16} />}
                              {gps ? t("Sasisha GPS") : t("Tumia GPS yangu")}
                            </button>
                          </div>
                          {gps && (
                            <p className="mt-3 rounded-lg bg-[#eff6ff] px-3 py-2 font-mono text-xs text-[#334155]">
                              {gps.latitude.toFixed(6)}, {gps.longitude.toFixed(6)}
                              <button className="ml-3 font-sans font-semibold text-[#2563eb] underline" onClick={() => setGps(null)} type="button">
                                {t("Ondoa")}
                              </button>
                            </p>
                          )}
                          {gpsError && <p className="mt-2 text-xs text-rose-700" role="alert">{gpsError}</p>}
                        </div>
                      )}
                    </div>
                  )}

                  {step === 2 && (
                    <div>
                      <h2 className="text-xl font-semibold">{t("Tupe maelezo machache")}</h2>
                      <p className="mt-1 text-sm text-slate-500">{t("Maelezo wazi husaidia timu kutatua tatizo mapema.")}</p>

                      <div className={`mt-4 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 ${
                        verifiedQrLocation ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-slate-50"
                      }`}>
                        <span className="flex min-w-0 items-center gap-2.5">
                          {verifiedQrLocation ? <BadgeCheck className="shrink-0 text-emerald-700" size={19} /> : <MapPin className="shrink-0 text-[#1d4ed8]" size={18} />}
                          <span className="min-w-0">
                            <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              {selectedCategoryLabel ? `${selectedCategoryLabel} · ${t("Eneo la ripoti")}` : t("Eneo la ripoti")}
                            </span>
                            <span className="block truncate text-sm font-semibold text-slate-800">{selectedLocationLabel}</span>
                            {verifiedQrLocation && (
                              <span className="mt-0.5 block text-[11px] font-medium text-emerald-700">{t("Limethibitishwa kupitia QR code")}</span>
                            )}
                          </span>
                        </span>
                        <button
                          className="min-h-11 shrink-0 rounded-lg px-2 text-xs font-semibold text-[#1d4ed8] hover:bg-white/70"
                          onClick={() => {
                            setStep(1);
                            setFormError("");
                          }}
                          type="button"
                        >
                          {t("Badili")}
                        </button>
                      </div>

                      <label className="mt-5 block">
                        <span className="mb-2 flex items-center justify-between gap-3 text-sm font-semibold text-slate-700">
                          {t("Eleza tatizo")}
                          <span className={`text-xs font-normal ${description.length > 4800 ? "text-amber-700" : "text-slate-400"}`}>
                            {description.length}/5000
                          </span>
                        </span>
                        <textarea
                          className="min-h-32 w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-6 outline-none placeholder:text-slate-400 focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10"
                          maxLength={5000}
                          onChange={(event) => setDescription(event.target.value)}
                          placeholder={t("Mfano: Taa ya nje haifanyi kazi karibu na njia ya Hostel C, hivyo njia huwa na giza jioni.")}
                          value={description}
                        />
                      </label>

                      <label className="mt-4 block">
                        <span className="mb-2 block text-sm font-semibold text-slate-700">{t("Alama ya karibu (hiari)")}</span>
                        <input
                          className="h-12 w-full rounded-xl border border-slate-200 px-4 text-sm outline-none placeholder:text-slate-400 focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10"
                          maxLength={150}
                          onChange={(event) => setCustomSpotNote(event.target.value)}
                          placeholder={t("Mfano: karibu na nguzo ya taa #4")}
                          value={customSpotNote}
                        />
                      </label>

                      <div className="mt-5">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-sm font-semibold text-slate-700">{t("Picha ya ushahidi (hiari)")}</span>
                          <span className="text-[11px] text-slate-400">{t("Hadi 180 KB baada ya kubanwa")}</span>
                        </div>
                        <input
                          accept="image/*"
                          className="sr-only"
                          onChange={(event) => void handleImageChange(event)}
                          ref={imageInput}
                          type="file"
                        />
                        {imagePreview ? (
                          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                            <img alt={t("Picha ya ushahidi")} className="h-16 w-16 rounded-xl object-cover" src={imagePreview} />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-slate-800">{t("Picha imebanwa na iko tayari")}</p>
                              <p className="mt-1 text-xs text-slate-500">{((image?.size ?? 0) / 1024).toFixed(0)} KB · {t("max 900px")}</p>
                            </div>
                            <button
                              className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-[#1d4ed8] hover:bg-[#eff6ff] disabled:opacity-60"
                              disabled={compressing}
                              onClick={() => imageInput.current?.click()}
                              type="button"
                            >
                              {compressing ? t("Tunabana picha...") : t("Badili picha")}
                            </button>
                            <button
                              aria-label={t("Ondoa picha")}
                              disabled={compressing}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                              onClick={() => {
                                setImage(null);
                                setImagePreview("");
                              }}
                              type="button"
                            >
                              <Trash2 size={17} />
                            </button>
                          </div>
                        ) : (
                          <button
                            className="flex min-h-[76px] w-full items-center gap-3 rounded-2xl border border-dashed border-slate-300 px-4 text-left transition hover:border-[#93c5fd] hover:bg-[#f8fafc] disabled:opacity-60"
                            disabled={compressing}
                            onClick={() => imageInput.current?.click()}
                            type="button"
                          >
                            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eff6ff] text-[#1d4ed8]">
                              {compressing ? <LoaderCircle className="animate-spin" size={19} /> : <Camera size={19} />}
                            </span>
                            <span>
                              <span className="block text-sm font-semibold text-slate-700">{compressing ? t("Tunabana picha...") : t("Piga picha au chagua kwenye kifaa")}</span>
                              <span className="mt-0.5 block text-xs text-slate-400">{t("Picha itapunguzwa ukubwa kabla ya kutumwa.")}</span>
                            </span>
                            <FileImage className="ml-auto hidden text-slate-300 sm:block" size={19} />
                          </button>
                        )}
                        {imageError && <p className="mt-2 text-xs text-rose-700" role="alert">{t(imageError)}</p>}
                      </div>

                      <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 p-4 transition hover:border-[#bfdbfe] hover:bg-[#f8fafc]">
                        <input
                          checked={isAnonymous}
                          className="mt-1 h-4 w-4 accent-[#2563eb]"
                          onChange={(event) => setIsAnonymous(event.target.checked)}
                          type="checkbox"
                        />
                        <span className="flex-1">
                          <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                            <ShieldCheck size={16} className="text-[#1d4ed8]" aria-hidden="true" />
                            {t("Ficha jina langu")}
                          </span>
                          <span className="mt-1 block text-xs leading-5 text-slate-500">
                            {t("Jina na taarifa zako zitafichwa kwa timu inayoshughulikia ripoti. Bado utaiona kwenye ripoti zako.")}
                          </span>
                        </span>
                      </label>
                    </div>
                  )}

                  {formError && (
                    <p className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800" role="alert">
                      <AlertCircle className="mt-0.5 shrink-0" size={17} aria-hidden="true" />
                      {t(formError)}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-8">
                  <button
                    className="flex min-h-12 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-slate-600 transition hover:bg-white hover:text-slate-900 disabled:invisible"
                    disabled={step === 0}
                    onClick={() => {
                      setStep(step === 2 && qrLocation && locationId === qrLocation.id ? 0 : step - 1);
                      setFormError("");
                    }}
                    type="button"
                  >
                    <ArrowLeft size={17} aria-hidden="true" /> {t("Nyuma")}
                  </button>
                  {step < 2 ? (
                    <button
                      className="ui-button-primary flex min-h-12 min-w-36 items-center justify-center gap-2 rounded-xl bg-[#2563eb] px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1d4ed8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563eb]"
                      onClick={goForward}
                      type="button"
                    >
                      {t("Endelea")} <ArrowRight size={17} aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      className="ui-button-primary flex min-h-12 min-w-40 items-center justify-center gap-2 rounded-xl bg-[#2563eb] px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1d4ed8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563eb] disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={busy || compressing}
                      onClick={() => void submitReport()}
                      type="button"
                    >
                      {busy ? <LoaderCircle className="animate-spin" size={17} /> : <CheckCircle2 size={17} />}
                      {busy ? t("Inatuma...") : isOnline ? t("Tuma ripoti") : t("Hifadhi offline")}
                    </button>
                  )}
                </div>
              </>
            )}
          </section>

          <aside className="space-y-4">
            <section className="overflow-hidden rounded-3xl bg-[#1e40af] p-5 text-white sm:p-6">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-200">{t("CIVE support")}</p>
                  <h2 className="mt-2 text-xl font-semibold">{t("Mlango mmoja.")}<br />{t("Msaada sahihi.")}</h2>
                </div>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10">
                  <House size={20} aria-hidden="true" />
                </span>
              </div>
              <p className="mt-4 text-sm leading-6 text-emerald-50/80">
                {t("Huhitaji kujua ofisi inayohusika. Tuambie tatizo na eneo; mfumo utaelekeza ripoti kwa timu husika.")}
              </p>
              <div className="mt-5 flex items-center gap-2 border-t border-white/15 pt-4 text-xs text-emerald-100/80">
                <Globe2 size={15} aria-hidden="true" /> {t("Campus · Buildings · Grounds")}
              </div>
            </section>

            <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
              <h3 className="text-sm font-semibold text-slate-800">{t("Inavyofanya kazi")}</h3>
              <ol className="mt-4 space-y-4">
                {[
                  { icon: CircleHelp, title: "Chagua tatizo", note: "Maji, umeme, vifaa na mengine." },
                  { icon: MapPin, title: "Weka eneo", note: "Ndani ya jengo au nje ya campus." },
                  { icon: Wrench, title: "Timu inashughulikia", note: "Ripoti inapelekwa kwa kitengo sahihi." },
                ].map(({ icon: Icon, title, note }, index) => (
                  <li className="flex gap-3" key={title}>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#eff6ff] text-[#1d4ed8]">
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-slate-700">{index + 1}. {t(title)}</span>
                      <span className="mt-0.5 block text-xs leading-5 text-slate-500">{t(note)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>

            <div className="flex items-start gap-3 rounded-2xl border border-[#e2e8f0] bg-[#f1f5f9] p-4">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-[#1d4ed8]" aria-hidden="true" />
              <p className="text-xs leading-5 text-slate-500">
                {t("Ripoti za dharura au hatari ya moja kwa moja zinahitaji kuwasilishwa pia kwa usalama wa campus.")}
              </p>
            </div>
          </aside>
        </div>

        <footer className="mt-7 flex flex-col justify-between gap-2 px-1 text-xs text-slate-400 sm:flex-row">
          <span>{t("© University of Dodoma · CIVE")}</span>
          <span className="inline-flex items-center gap-1.5"><ShieldCheck size={13} /> {t("Taarifa zako zinahifadhiwa kwa usalama")}</span>
        </footer>
      </div>
    </main>
  );
}
