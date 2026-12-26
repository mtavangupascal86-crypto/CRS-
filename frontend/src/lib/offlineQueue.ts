export interface ReportSubmission {
  categoryId: number;
  locationId: number;
  description: string;
  isAnonymous: boolean;
  gpsLat: number | null;
  gpsLng: number | null;
  customSpotNote: string | null;
  evidenceUrl: string | null;
}

export interface PendingReport {
  id: string;
  reporterId: string;
  submission: ReportSubmission;
  image: Blob | null;
  createdAt: string;
  lastError: string | null;
}

const DATABASE_NAME = "cive-report-queue";
const STORE_NAME = "pending-reports";
let databasePromise: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  if (!("indexedDB" in window)) {
    return Promise.reject(new Error("Hifadhi ya offline haipatikani kwenye kivinjari hiki."));
  }
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error ?? new Error("Imeshindikana kufungua hifadhi ya offline."));
      request.onblocked = () => reject(new Error("Hifadhi ya offline inatumika kwenye kichupo kingine."));
    });
  }
  return databasePromise;
}

export async function listPendingReports(): Promise<PendingReport[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).getAll() as IDBRequest<PendingReport[]>;
    request.onsuccess = () => resolve(request.result.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
    request.onerror = () => reject(request.error ?? new Error("Imeshindikana kusoma ripoti zilizohifadhiwa."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Usomaji wa hifadhi ya offline umeshindikana."));
  });
}

export async function savePendingReport(report: PendingReport): Promise<void> {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(report);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Imeshindikana kuhifadhi ripoti offline."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Uhifadhi wa ripoti offline umeshindikana."));
  });
}

export async function removePendingReport(id: string): Promise<void> {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Imeshindikana kuondoa ripoti iliyosawazishwa."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Kuondoa ripoti kwenye foleni kumeshindikana."));
  });
}
