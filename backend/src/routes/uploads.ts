import { UserRole } from "@prisma/client";
import express from "express";
import path from "node:path";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { ApiError, asyncRoute } from "../middleware/errors.js";
import { uploadDirectory } from "../utils/uploads.js";

const router = express.Router();

router.get(
  "/:filename",
  requireAuth,
  asyncRoute(async (request, response, next) => {
    const { filename } = request.params;
    if (typeof filename !== "string" || !/^[a-f0-9-]+\.(?:jpg|png|webp)$/i.test(filename)) {
      throw new ApiError(404, "IMAGE_NOT_FOUND", "The requested image was not found.");
    }
    const viewer = request.auth;
    if (!viewer) {
      throw new ApiError(401, "AUTHENTICATION_REQUIRED", "Sign in to view this image.");
    }
    const url = `/uploads/${filename}`;
    const image = await prisma.uploadedMedia.findUnique({
      where: { url },
      select: { uploaderId: true },
    });
    if (!image) {
      throw new ApiError(404, "IMAGE_NOT_FOUND", "The requested image was not found.");
    }

    let hasTicketAccess = image.uploaderId === viewer.id;
    if (!hasTicketAccess) {
      const tickets = await prisma.ticket.findMany({
        where: {
          OR: [{ evidenceUrl: url }, { history: { some: { attachmentUrl: url } } }],
        },
        select: { reporterId: true, assignedUnit: true },
      });
      hasTicketAccess = tickets.some(
        (ticket) =>
          ticket.reporterId === viewer.id ||
          viewer.role === UserRole.ADMIN ||
          (viewer.role === UserRole.UNIT_HANDLER && ticket.assignedUnit === viewer.departmentUnit),
      );
    }
    if (!hasTicketAccess) {
      throw new ApiError(404, "IMAGE_NOT_FOUND", "The requested image was not found.");
    }

    response.sendFile(path.join(uploadDirectory, filename), (error) => {
      if (error) {
        next(error);
      }
    });
  }),
);

export default router;
