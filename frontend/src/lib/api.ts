export interface CampusUser {
  id: string;
  ssoId: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  role: "STUDENT" | "STAFF" | "UNIT_HANDLER" | "ADMIN";
  departmentUnit: string | null;
}

export interface Category {
  id: number;
  name: string;
  iconName: string | null;
  defaultPriority: string;
}

export interface CampusLocation {
  id: number;
  qrCodeSlug: string;
  environmentType: "INDOOR" | "OUTDOOR";
  zoneType: string;
  buildingOrZoneName: string;
  specificSpot: string | null;
}

export interface Ticket {
  id: string;
  ticketCode: string;
  status: string;
  assignedUnit: string;
  priority: string;
  createdAt: string;
}

export type TicketStatus = "SUBMITTED" | "IN_PROGRESS" | "RESOLVED" | "REOPENED" | "CLOSED";

export interface ReporterTicket {
  id: string;
  ticketCode: string;
  status: TicketStatus;
  assignedUnit: string;
  priority: string;
  description: string;
  evidenceUrl: string | null;
  isAnonymous: boolean;
  customSpotNote: string | null;
  createdAt: string;
  updatedAt: string;
  category: {
    id: number;
    name: string;
    iconName: string | null;
  };
  location: {
    id: number;
    environmentType: "INDOOR" | "OUTDOOR";
    zoneType: string;
    buildingOrZoneName: string;
    specificSpot: string | null;
  };
}

export interface TicketHistoryEntry {
  id: number;
  actorDisplayLabel: string;
  actionType: "CREATED" | "STATUS_CHANGED" | "RESOLVED" | "DISPUTED" | "ESCALATED" | "CLOSED";
  oldStatus: TicketStatus | null;
  newStatus: TicketStatus;
  note: string;
  attachmentUrl: string | null;
  createdAt: string;
}

export interface ReporterTicketDetail extends ReporterTicket {
  history: TicketHistoryEntry[];
}

export type TicketStatusCounts = Partial<Record<TicketStatus, number>>;

interface ApiErrorBody {
  message?: string;
  error?: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";

export function resolveApiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<T> {
  const { token, ...requestOptions } = options;
  const headers = new Headers(requestOptions.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (requestOptions.body && !(requestOptions.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...requestOptions,
    headers,
  });
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const body = payload && typeof payload === "object" ? (payload as ApiErrorBody) : {};
    throw new ApiError(body.message ?? "Imeshindikana kuwasiliana na huduma.", response.status, body.error);
  }
  return payload as T;
}

export async function uploadEvidence(token: string, image: Blob): Promise<string> {
  const form = new FormData();
  const extension = image.type === "image/webp" ? "webp" : image.type === "image/png" ? "png" : "jpg";
  form.append("file", new File([image], `cive-evidence.${extension}`, { type: image.type }));
  const result = await apiRequest<{ url: string }>("/api/uploads", {
    method: "POST",
    token,
    body: form,
  });
  return result.url;
}
