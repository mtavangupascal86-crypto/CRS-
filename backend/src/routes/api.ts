import {
  DepartmentUnit,
  Priority,
  Prisma,
  TicketActionType,
  TicketStatus,
  UserRole,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import express, { type Request, type Response } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";
import { ApiError, asyncRoute } from "../middleware/errors.js";
import { imageUpload, removeUploadedImage, saveUploadedImage } from "../utils/uploads.js";

const router = express.Router();
const reporterSelect = {
  id: true,
  ssoId: true,
  fullName: true,
  email: true,
  role: true,
} satisfies Prisma.UserSelect;

const ticketListInclude = {
  category: { select: { id: true, name: true, iconName: true } },
  location: {
    select: {
      id: true,
      qrCodeSlug: true,
      environmentType: true,
      zoneType: true,
      buildingOrZoneName: true,
      specificSpot: true,
    },
  },
  reporter: { select: reporterSelect },
  assignedStaff: { select: { id: true, fullName: true, departmentUnit: true } },
} as const satisfies Prisma.TicketInclude;

const ticketDetailInclude = {
  ...ticketListInclude,
  history: {
    select: {
      id: true,
      actorDisplayLabel: true,
      actionType: true,
      oldStatus: true,
      newStatus: true,
      note: true,
      attachmentUrl: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" as const },
  },
} as const satisfies Prisma.TicketInclude;

type TicketForResponse = {
  reporterId: string;
  isAnonymous: boolean;
  reporter: {
    id: string;
    ssoId: string;
    fullName: string;
    email: string;
    role: UserRole;
  };
  status: TicketStatus;
  slaDeadline: Date;
};

function serializeTicket<T extends TicketForResponse>(ticket: T, viewer: NonNullable<Request["auth"]>) {
  const hideReporter =
    ticket.isAnonymous && (viewer.role === UserRole.UNIT_HANDLER || viewer.role === UserRole.ADMIN);
  const { reporterId, reporter, ...safeTicket } = ticket;

  return {
    ...safeTicket,
    reporter: hideReporter ? { fullName: "Anonymous Campus User", ssoId: "HIDDEN" } : reporter,
    ...(hideReporter ? {} : { reporterId }),
    isOverdue:
      ticket.status !== TicketStatus.RESOLVED &&
      ticket.status !== TicketStatus.CLOSED &&
      ticket.slaDeadline.getTime() < Date.now(),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEnumValue<T extends Record<string, string>>(values: T, value: unknown): value is T[keyof T] {
  return typeof value === "string" && Object.values(values).includes(value);
}

function parsePage(request: Request): { limit: number; offset: number } {
  const { limit: rawLimit, offset: rawOffset } = request.query;
  const limit = rawLimit === undefined ? 15 : Number(rawLimit);
  const offset = rawOffset === undefined ? 0 : Number(rawOffset);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 15 ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 1_000_000
  ) {
    throw new ApiError(400, "INVALID_PAGINATION", "limit must be 1-15 and offset must be a non-negative integer.");
  }
  return { limit, offset };
}

function requireAuthUser(request: Request): NonNullable<Request["auth"]> {
  if (!request.auth) {
    throw new ApiError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
  }
  return request.auth;
}

function getRouteParam(request: Request, name: string): string {
  const value = request.params[name];
  if (typeof value !== "string" || value.length === 0) {
    throw new ApiError(400, "INVALID_ROUTE_PARAMETER", `Route parameter '${name}' is invalid.`);
  }
  return value;
}

function requireObjectBody(request: Request): Record<string, unknown> {
  if (!isRecord(request.body)) {
    throw new ApiError(400, "INVALID_REQUEST_BODY", "Request body must be a JSON object.");
  }
  return request.body;
}

function checkTicketAccess(
  ticket: { reporterId: string; assignedUnit: DepartmentUnit },
  viewer: NonNullable<Request["auth"]>,
): boolean {
  return (
    ticket.reporterId === viewer.id ||
    viewer.role === UserRole.ADMIN ||
    (viewer.role === UserRole.UNIT_HANDLER && viewer.departmentUnit === ticket.assignedUnit)
  );
}

function requireAssignedHandler(
  ticket: { assignedUnit: DepartmentUnit },
  viewer: NonNullable<Request["auth"]>,
): void {
  if (viewer.role === UserRole.ADMIN) {
    return;
  }
  if (viewer.role !== UserRole.UNIT_HANDLER || viewer.departmentUnit !== ticket.assignedUnit) {
    throw new ApiError(403, "UNIT_ACCESS_REQUIRED", "Only the assigned unit or an administrator can update this ticket.");
  }
}

function optionalCoordinate(value: unknown, minimum: number, maximum: number): number | null {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > maximum) {
    throw new ApiError(400, "INVALID_COORDINATE", "GPS coordinates must be valid numeric latitude/longitude values.");
  }
  return Number(value.toFixed(7));
}

function validEvidenceUrl(value: unknown): value is string {
  return typeof value === "string" && /^\/uploads\/[a-f0-9-]+\.(?:jpg|png|webp)$/i.test(value);
}

router.get("/health", (_request, response) => {
  response.json({ status: "ok", service: "CIVE Campus Issue Reporting API" });
});

router.post(
  "/auth/login",
  asyncRoute(async (request, response) => {
    const body = requireObjectBody(request);
    const ssoId = typeof body.ssoId === "string" ? body.ssoId.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!ssoId || !password || ssoId.length > 100 || password.length > 200) {
      throw new ApiError(400, "INVALID_CREDENTIALS", "Provide your campus ID and password.");
    }

    const user = await prisma.user.findUnique({
      where: { ssoId },
      select: {
        id: true,
        ssoId: true,
        fullName: true,
        email: true,
        avatarUrl: true,
        role: true,
        departmentUnit: true,
        passwordHash: true,
      },
    });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Campus ID or password is incorrect.");
    }

    const secret = process.env.JWT_SECRET;
    if (!secret || secret.length < 32) {
      throw new Error("JWT_SECRET must be configured with at least 32 characters.");
    }
    const accessToken = jwt.sign({ sub: user.id }, secret, {
      algorithm: "HS256",
      expiresIn: "8h",
    });
    const { passwordHash: _passwordHash, ...safeUser } = user;
    response.json({ accessToken, tokenType: "Bearer", expiresIn: 28800, user: safeUser });
  }),
);

router.get("/auth/me", requireAuth, (request, response) => {
  response.json({ user: requireAuthUser(request) });
});

router.patch(
  "/auth/profile",
  requireAuth,
  asyncRoute(async (request, response) => {
    const body = requireObjectBody(request);
    const viewer = requireAuthUser(request);
    if (!("avatarUrl" in body) || (body.avatarUrl !== null && !validEvidenceUrl(body.avatarUrl))) {
      throw new ApiError(400, "INVALID_AVATAR_URL", "Choose a valid uploaded profile photo or remove the current photo.");
    }
    const avatarUrl = body.avatarUrl as string | null;
    if (avatarUrl) {
      const upload = await prisma.uploadedMedia.findUnique({ where: { url: avatarUrl } });
      if (!upload || upload.uploaderId !== viewer.id) {
        throw new ApiError(400, "INVALID_AVATAR_URL", "Upload the profile photo with this account before saving it.");
      }
    }
    const user = await prisma.user.update({
      where: { id: viewer.id },
      data: { avatarUrl },
      select: { id: true, ssoId: true, fullName: true, email: true, avatarUrl: true, role: true, departmentUnit: true },
    });
    response.json({ user });
  }),
);

router.get(
  "/categories",
  asyncRoute(async (_request, response) => {
    const categories = await prisma.category.findMany({
      orderBy: { id: "asc" },
      select: { id: true, name: true, iconName: true, defaultPriority: true },
    });
    response.json({ data: categories });
  }),
);

router.get(
  "/locations",
  asyncRoute(async (request, response) => {
    const environmentType = request.query.environmentType;
    if (environmentType !== undefined && !["INDOOR", "OUTDOOR"].includes(String(environmentType))) {
      throw new ApiError(400, "INVALID_ENVIRONMENT_TYPE", "environmentType must be INDOOR or OUTDOOR.");
    }
    const locations = await prisma.location.findMany({
      where: environmentType ? { environmentType: String(environmentType) as "INDOOR" | "OUTDOOR" } : undefined,
      orderBy: [{ environmentType: "asc" }, { buildingOrZoneName: "asc" }, { specificSpot: "asc" }],
      select: {
        id: true,
        qrCodeSlug: true,
        environmentType: true,
        zoneType: true,
        buildingOrZoneName: true,
        specificSpot: true,
      },
    });
    response.json({ data: locations });
  }),
);

router.get(
  "/locations/qr/:slug",
  asyncRoute(async (request, response) => {
    const location = await prisma.location.findUnique({
      where: { qrCodeSlug: getRouteParam(request, "slug") },
      select: {
        id: true,
        qrCodeSlug: true,
        environmentType: true,
        zoneType: true,
        buildingOrZoneName: true,
        specificSpot: true,
      },
    });
    if (!location) {
      throw new ApiError(404, "LOCATION_NOT_FOUND", "The QR location was not found.");
    }
    response.json({ data: location });
  }),
);

router.post(
  "/uploads",
  requireAuth,
  imageUpload.single("file"),
  asyncRoute(async (request, response) => {
    if (!request.file) {
      throw new ApiError(400, "IMAGE_REQUIRED", "Attach an image using the 'file' field.");
    }
    const url = await saveUploadedImage(request.file, requireAuthUser(request).id);
    response.status(201).json({ url, mimeType: request.file.mimetype, size: request.file.size });
  }),
);

router.post(
  "/tickets",
  requireAuth,
  asyncRoute(async (request, response) => {
    const body = requireObjectBody(request);
    const viewer = requireAuthUser(request);
    const categoryId = body.categoryId;
    const locationId = body.locationId;
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const isAnonymous = body.isAnonymous === undefined ? false : body.isAnonymous;
    const clientRequestId =
      body.clientRequestId === undefined || body.clientRequestId === null
        ? null
        : typeof body.clientRequestId === "string" &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.clientRequestId)
          ? body.clientRequestId
          : null;
    if (body.clientRequestId !== undefined && body.clientRequestId !== null && !clientRequestId) {
      throw new ApiError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    }
    if (
      body.customSpotNote !== undefined &&
      body.customSpotNote !== null &&
      typeof body.customSpotNote !== "string"
    ) {
      throw new ApiError(400, "INVALID_SPOT_NOTE", "customSpotNote must be text.");
    }
    const customSpotNote = typeof body.customSpotNote === "string" ? body.customSpotNote.trim() : null;

    if (!Number.isInteger(categoryId) || (categoryId as number) < 1) {
      throw new ApiError(400, "INVALID_CATEGORY", "categoryId must be a positive integer.");
    }
    if (!Number.isInteger(locationId) || (locationId as number) < 1) {
      throw new ApiError(400, "INVALID_LOCATION", "locationId must be a positive integer.");
    }
    if (description.length < 10 || description.length > 5000) {
      throw new ApiError(400, "INVALID_DESCRIPTION", "Description must contain 10-5000 characters.");
    }
    if (typeof isAnonymous !== "boolean") {
      throw new ApiError(400, "INVALID_ANONYMITY", "isAnonymous must be true or false.");
    }
    if (customSpotNote !== null && customSpotNote.length > 150) {
      throw new ApiError(400, "INVALID_SPOT_NOTE", "customSpotNote cannot exceed 150 characters.");
    }
    if (clientRequestId) {
      const previousSubmission = await prisma.ticket.findUnique({
        where: { clientRequestId },
        include: ticketListInclude,
      });
      if (previousSubmission) {
        if (previousSubmission.reporterId !== viewer.id) {
          throw new ApiError(409, "REQUEST_ID_ALREADY_USED", "This request ID belongs to another account.");
        }
        response.json({ data: serializeTicket(previousSubmission, viewer), replayed: true });
        return;
      }
    }
    const gpsLat = optionalCoordinate(body.gpsLat, -90, 90);
    const gpsLng = optionalCoordinate(body.gpsLng, -180, 180);
    if ((gpsLat === null) !== (gpsLng === null)) {
      throw new ApiError(400, "INCOMPLETE_COORDINATES", "Provide both GPS coordinates or neither.");
    }
    if (body.evidenceUrl !== undefined && body.evidenceUrl !== null && !validEvidenceUrl(body.evidenceUrl)) {
      throw new ApiError(400, "INVALID_EVIDENCE_URL", "Use an image URL returned by the upload endpoint.");
    }

    const evidenceUrl = typeof body.evidenceUrl === "string" ? body.evidenceUrl : null;
    if (evidenceUrl) {
      const upload = await prisma.uploadedMedia.findUnique({ where: { url: evidenceUrl } });
      if (!upload || upload.uploaderId !== viewer.id) {
        throw new ApiError(400, "INVALID_EVIDENCE_URL", "Upload the evidence with this account before attaching it.");
      }
    }

    const [category, location] = await Promise.all([
      prisma.category.findUnique({ where: { id: categoryId as number } }),
      prisma.location.findUnique({ where: { id: locationId as number } }),
    ]);
    if (!category) {
      throw new ApiError(404, "CATEGORY_NOT_FOUND", "The selected issue category does not exist.");
    }
    if (!location) {
      throw new ApiError(404, "LOCATION_NOT_FOUND", "The selected campus location does not exist.");
    }
    if (gpsLat !== null && location.environmentType !== "OUTDOOR") {
      throw new ApiError(400, "GPS_REQUIRES_OUTDOOR_LOCATION", "GPS coordinates can only be attached to outdoor reports.");
    }

    const rule =
      (await prisma.routingRule.findUnique({
        where: { categoryId_zoneType: { categoryId: category.id, zoneType: location.zoneType } },
      })) ??
      (await prisma.routingRule.findUnique({
        where: { categoryId_zoneType: { categoryId: category.id, zoneType: "ANY" } },
      }));
    if (!rule) {
      throw new ApiError(422, "ROUTING_RULE_NOT_FOUND", "No routing rule is configured for this category and location.");
    }

    const isSecurityIssue = category.name === "Security & Emergency Safety";
    const createdAt = new Date();
    const ticketCode = `CIVE-${createdAt.getFullYear()}-${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
    let ticket: Prisma.TicketGetPayload<{ include: typeof ticketListInclude }>;
    try {
      ticket = await prisma.$transaction(async (transaction) => {
        const created = await transaction.ticket.create({
          data: {
            ticketCode,
            clientRequestId,
            reporterId: viewer.id,
            isAnonymous,
            categoryId: category.id,
            locationId: location.id,
            gpsLat,
            gpsLng,
            customSpotNote,
            assignedUnit: rule.assignedUnit,
            description,
            evidenceUrl,
            priority: isSecurityIssue ? Priority.CRITICAL : category.defaultPriority,
            slaDeadline: new Date(createdAt.getTime() + (isSecurityIssue ? 4 : rule.slaHours) * 60 * 60 * 1000),
            createdAt,
          },
        });
        await transaction.ticketHistory.create({
          data: {
            ticketId: created.id,
            actorId: viewer.id,
            actorDisplayLabel: isAnonymous ? "Anonymous Reporter" : `${viewer.role} (${viewer.ssoId})`,
            actionType: TicketActionType.CREATED,
            newStatus: TicketStatus.SUBMITTED,
            note: "Campus issue report submitted.",
          },
        });
        return transaction.ticket.findUniqueOrThrow({
          where: { id: created.id },
          include: ticketListInclude,
        });
      });
    } catch (error) {
      if (clientRequestId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const replay = await prisma.ticket.findUnique({
          where: { clientRequestId },
          include: ticketListInclude,
        });
        if (replay?.reporterId === viewer.id) {
          response.json({ data: serializeTicket(replay, viewer), replayed: true });
          return;
        }
        if (replay) {
          throw new ApiError(409, "REQUEST_ID_ALREADY_USED", "This request ID belongs to another account.");
        }
      }
      throw error;
    }

    response.status(201).json({ data: serializeTicket(ticket, viewer) });
  }),
);

router.get(
  "/tickets/mine",
  requireAuth,
  asyncRoute(async (request, response) => {
    const viewer = requireAuthUser(request);
    const { limit, offset } = parsePage(request);
    const requestedStatus = request.query.status;
    if (requestedStatus !== undefined && !isEnumValue(TicketStatus, requestedStatus)) {
      throw new ApiError(400, "INVALID_STATUS", "status is not a recognized ticket status.");
    }
    const where: Prisma.TicketWhereInput = {
      reporterId: viewer.id,
      ...(requestedStatus ? { status: requestedStatus } : {}),
    };
    const [tickets, total, statusCounts] = await Promise.all([
      prisma.ticket.findMany({
        where,
        include: ticketListInclude,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: offset,
        take: limit,
      }),
      prisma.ticket.count({ where }),
      prisma.ticket.groupBy({
        by: ["status"],
        where: { reporterId: viewer.id },
        _count: { _all: true },
      }),
    ]);
    const summary: Record<TicketStatus, number> = {
      [TicketStatus.SUBMITTED]: 0,
      [TicketStatus.IN_PROGRESS]: 0,
      [TicketStatus.RESOLVED]: 0,
      [TicketStatus.REOPENED]: 0,
      [TicketStatus.CLOSED]: 0,
    };
    for (const { status, _count } of statusCounts) {
      summary[status] = _count._all;
    }
    response.json({
      data: tickets.map((ticket) => serializeTicket(ticket, viewer)),
      pagination: { limit, offset, total },
      summary,
    });
  }),
);

router.get(
  "/tickets/queue",
  requireAuth,
  allowRoles(UserRole.UNIT_HANDLER, UserRole.ADMIN),
  asyncRoute(async (request, response) => {
    const viewer = requireAuthUser(request);
    const { limit, offset } = parsePage(request);
    const requestedUnit = request.query.assignedUnit;
    const status = request.query.status;
    if (requestedUnit !== undefined && !isEnumValue(DepartmentUnit, requestedUnit)) {
      throw new ApiError(400, "INVALID_UNIT", "assignedUnit is not a recognized campus unit.");
    }
    if (status !== undefined && !isEnumValue(TicketStatus, status)) {
      throw new ApiError(400, "INVALID_STATUS", "status is not a recognized ticket status.");
    }
    if (viewer.role === UserRole.UNIT_HANDLER && !viewer.departmentUnit) {
      throw new ApiError(403, "UNIT_NOT_CONFIGURED", "This handler account is not assigned to a unit.");
    }
    if (
      viewer.role === UserRole.UNIT_HANDLER &&
      requestedUnit !== undefined &&
      requestedUnit !== viewer.departmentUnit
    ) {
      throw new ApiError(403, "UNIT_ACCESS_REQUIRED", "Handlers can only view their assigned unit's queue.");
    }
    const assignedUnit =
      viewer.role === UserRole.UNIT_HANDLER ? viewer.departmentUnit! : requestedUnit;
    const where: Prisma.TicketWhereInput = {
      ...(assignedUnit ? { assignedUnit } : {}),
      ...(status ? { status } : {}),
    };
    const [tickets, total] = await Promise.all([
      prisma.ticket.findMany({
        where,
        include: ticketListInclude,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        skip: offset,
        take: limit,
      }),
      prisma.ticket.count({ where }),
    ]);
    response.json({
      data: tickets.map((ticket) => serializeTicket(ticket, viewer)),
      pagination: { limit, offset, total },
    });
  }),
);

router.get(
  "/tickets/:id",
  requireAuth,
  asyncRoute(async (request, response) => {
    const viewer = requireAuthUser(request);
    const ticket = await prisma.ticket.findUnique({
      where: { id: getRouteParam(request, "id") },
      include: ticketDetailInclude,
    });
    if (!ticket || !checkTicketAccess(ticket, viewer)) {
      throw new ApiError(404, "TICKET_NOT_FOUND", "The requested ticket was not found.");
    }
    response.json({ data: serializeTicket(ticket, viewer) });
  }),
);

router.patch(
  "/tickets/:id/status",
  requireAuth,
  allowRoles(UserRole.UNIT_HANDLER, UserRole.ADMIN),
  asyncRoute(async (request, response) => {
    const viewer = requireAuthUser(request);
    const body = requireObjectBody(request);
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (body.status !== TicketStatus.IN_PROGRESS || note.length < 3 || note.length > 1000) {
      throw new ApiError(400, "INVALID_STATUS_UPDATE", "Only IN_PROGRESS is available here and requires a short note.");
    }
    const ticket = await prisma.ticket.findUnique({ where: { id: getRouteParam(request, "id") } });
    if (!ticket) {
      throw new ApiError(404, "TICKET_NOT_FOUND", "The requested ticket was not found.");
    }
    requireAssignedHandler(ticket, viewer);
    if (ticket.status !== TicketStatus.SUBMITTED && ticket.status !== TicketStatus.REOPENED) {
      throw new ApiError(409, "INVALID_STATUS_TRANSITION", "Only submitted or reopened reports can be started.");
    }

    const updated = await prisma.$transaction(async (transaction) => {
      const changed = await transaction.ticket.updateMany({
        where: { id: ticket.id, status: { in: [TicketStatus.SUBMITTED, TicketStatus.REOPENED] } },
        data: { status: TicketStatus.IN_PROGRESS },
      });
      if (changed.count !== 1) {
        throw new ApiError(409, "INVALID_STATUS_TRANSITION", "The ticket status changed; reload and try again.");
      }
      await transaction.ticketHistory.create({
        data: {
          ticketId: ticket.id,
          actorId: viewer.id,
          actorDisplayLabel: viewer.fullName,
          actionType: TicketActionType.STATUS_CHANGED,
          oldStatus: ticket.status,
          newStatus: TicketStatus.IN_PROGRESS,
          note,
        },
      });
      return transaction.ticket.findUniqueOrThrow({
        where: { id: ticket.id },
        include: ticketListInclude,
      });
    });
    response.json({ data: serializeTicket(updated, viewer) });
  }),
);

router.patch(
  "/tickets/:id/resolve",
  requireAuth,
  allowRoles(UserRole.UNIT_HANDLER, UserRole.ADMIN),
  imageUpload.single("proof_photo"),
  asyncRoute(async (request, response) => {
    const viewer = requireAuthUser(request);
    const body = requireObjectBody(request);
    const resolutionNote =
      typeof body.resolution_note === "string" ? body.resolution_note.trim() : "";
    if (resolutionNote.length < 15 || resolutionNote.length > 5000) {
      throw new ApiError(400, "INVALID_RESOLUTION_NOTE", "resolution_note must contain 15-5000 characters.");
    }

    const ticket = await prisma.ticket.findUnique({ where: { id: getRouteParam(request, "id") } });
    if (!ticket) {
      throw new ApiError(404, "TICKET_NOT_FOUND", "The requested ticket was not found.");
    }
    requireAssignedHandler(ticket, viewer);
    if (ticket.status === TicketStatus.RESOLVED || ticket.status === TicketStatus.CLOSED) {
      throw new ApiError(409, "TICKET_ALREADY_CLOSED", "This ticket is already resolved or closed.");
    }

    const proofUrl = request.file ? await saveUploadedImage(request.file, viewer.id) : null;
    try {
      const resolved = await prisma.$transaction(async (transaction) => {
        const changed = await transaction.ticket.updateMany({
          where: { id: ticket.id, status: ticket.status },
          data: {
            status: TicketStatus.RESOLVED,
            assignedStaffId: viewer.id,
          },
        });
        if (changed.count !== 1) {
          throw new ApiError(409, "TICKET_STATUS_CHANGED", "The ticket status changed; reload and try again.");
        }
        await transaction.ticketHistory.create({
          data: {
            ticketId: ticket.id,
            actorId: viewer.id,
            actorDisplayLabel: viewer.fullName,
            actionType: TicketActionType.RESOLVED,
            oldStatus: ticket.status,
            newStatus: TicketStatus.RESOLVED,
            note: resolutionNote,
            attachmentUrl: proofUrl,
          },
        });
        return transaction.ticket.findUniqueOrThrow({
          where: { id: ticket.id },
          include: ticketListInclude,
        });
      });
      response.json({ data: serializeTicket(resolved, viewer) });
    } catch (error) {
      if (proofUrl) {
        await removeUploadedImage(proofUrl);
      }
      throw error;
    }
  }),
);

router.post(
  "/tickets/:id/dispute",
  requireAuth,
  asyncRoute(async (request, response) => {
    const viewer = requireAuthUser(request);
    const body = requireObjectBody(request);
    const disputeReason = typeof body.dispute_reason === "string" ? body.dispute_reason.trim() : "";
    if (disputeReason.length < 10 || disputeReason.length > 5000) {
      throw new ApiError(400, "INVALID_DISPUTE_REASON", "dispute_reason must contain 10-5000 characters.");
    }
    const ticket = await prisma.ticket.findUnique({ where: { id: getRouteParam(request, "id") } });
    if (!ticket || ticket.reporterId !== viewer.id) {
      throw new ApiError(404, "TICKET_NOT_FOUND", "The requested ticket was not found.");
    }
    if (ticket.status !== TicketStatus.RESOLVED) {
      throw new ApiError(409, "TICKET_NOT_RESOLVED", "Only resolved reports can be disputed.");
    }

    const location = await prisma.location.findUniqueOrThrow({ where: { id: ticket.locationId } });
    const rule =
      (await prisma.routingRule.findUnique({
        where: { categoryId_zoneType: { categoryId: ticket.categoryId, zoneType: location.zoneType } },
      })) ??
      (await prisma.routingRule.findUnique({
        where: { categoryId_zoneType: { categoryId: ticket.categoryId, zoneType: "ANY" } },
      }));
    const urgentSlaHours = Math.min(rule?.slaHours ?? 48, 4);
    const updated = await prisma.$transaction(async (transaction) => {
      const changed = await transaction.ticket.updateMany({
        where: { id: ticket.id, status: TicketStatus.RESOLVED },
        data: {
          status: TicketStatus.REOPENED,
          slaDeadline: new Date(Date.now() + urgentSlaHours * 60 * 60 * 1000),
        },
      });
      if (changed.count !== 1) {
        throw new ApiError(409, "TICKET_STATUS_CHANGED", "The ticket status changed; reload and try again.");
      }
      await transaction.ticketHistory.create({
        data: {
          ticketId: ticket.id,
          actorId: viewer.id,
          actorDisplayLabel: ticket.isAnonymous ? "Anonymous Reporter" : `${viewer.role} (${viewer.ssoId})`,
          actionType: TicketActionType.DISPUTED,
          oldStatus: TicketStatus.RESOLVED,
          newStatus: TicketStatus.REOPENED,
          note: disputeReason,
        },
      });
      return transaction.ticket.findUniqueOrThrow({
        where: { id: ticket.id },
        include: ticketDetailInclude,
      });
    });
    response.json({ data: serializeTicket(updated, viewer) });
  }),
);

router.post(
  "/tickets/:id/close",
  requireAuth,
  asyncRoute(async (request, response) => {
    const viewer = requireAuthUser(request);
    const ticket = await prisma.ticket.findUnique({
      where: { id: getRouteParam(request, "id") },
      select: { id: true, reporterId: true, status: true, isAnonymous: true },
    });
    if (!ticket || ticket.reporterId !== viewer.id) {
      throw new ApiError(404, "TICKET_NOT_FOUND", "The requested ticket was not found.");
    }
    if (ticket.status !== TicketStatus.RESOLVED) {
      throw new ApiError(409, "TICKET_NOT_RESOLVED", "Only resolved reports can be confirmed and closed.");
    }

    const closed = await prisma.$transaction(async (transaction) => {
      const changed = await transaction.ticket.updateMany({
        where: { id: ticket.id, reporterId: viewer.id, status: TicketStatus.RESOLVED },
        data: { status: TicketStatus.CLOSED },
      });
      if (changed.count !== 1) {
        throw new ApiError(409, "TICKET_STATUS_CHANGED", "The ticket status changed; reload and try again.");
      }
      await transaction.ticketHistory.create({
        data: {
          ticketId: ticket.id,
          actorId: viewer.id,
          actorDisplayLabel: ticket.isAnonymous ? "Anonymous Reporter" : `${viewer.role} (${viewer.ssoId})`,
          actionType: TicketActionType.CLOSED,
          oldStatus: TicketStatus.RESOLVED,
          newStatus: TicketStatus.CLOSED,
          note: "Reporter confirmed the issue was resolved and closed the report.",
        },
      });
      return transaction.ticket.findUniqueOrThrow({
        where: { id: ticket.id },
        include: ticketDetailInclude,
      });
    });
    response.json({ data: serializeTicket(closed, viewer) });
  }),
);

router.get(
  "/routing-rules",
  requireAuth,
  allowRoles(UserRole.ADMIN),
  asyncRoute(async (_request, response) => {
    const rules = await prisma.routingRule.findMany({
      include: { category: { select: { id: true, name: true } } },
      orderBy: [{ categoryId: "asc" }, { zoneType: "asc" }],
    });
    response.json({ data: rules });
  }),
);

router.patch(
  "/routing-rules/:id",
  requireAuth,
  allowRoles(UserRole.ADMIN),
  asyncRoute(async (request, response) => {
    const body = requireObjectBody(request);
    const id = Number(getRouteParam(request, "id"));
    if (!Number.isInteger(id) || id < 1) {
      throw new ApiError(400, "INVALID_RULE_ID", "Routing rule ID must be a positive integer.");
    }
    if (!isEnumValue(DepartmentUnit, body.assignedUnit)) {
      throw new ApiError(400, "INVALID_UNIT", "assignedUnit is not a recognized campus unit.");
    }
    if (!Number.isInteger(body.slaHours) || (body.slaHours as number) < 1 || (body.slaHours as number) > 720) {
      throw new ApiError(400, "INVALID_SLA", "slaHours must be an integer from 1 to 720.");
    }
    const rule = await prisma.routingRule.update({
      where: { id },
      data: {
        assignedUnit: body.assignedUnit,
        slaHours: body.slaHours as number,
      },
      include: { category: { select: { id: true, name: true } } },
    });
    response.json({ data: rule });
  }),
);

router.use((_request, response) => {
  response.status(404).json({ error: "ROUTE_NOT_FOUND", message: "The requested API route was not found." });
});

export default router;
