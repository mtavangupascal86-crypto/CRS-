import { Prisma } from "@prisma/client";
import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from "express";
import multer from "multer";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type AsyncRoute = (request: Request, response: Response, next: NextFunction) => Promise<unknown>;

export function asyncRoute(handler: AsyncRoute): RequestHandler {
  return (request, response, next) => {
    void handler(request, response, next).catch(next);
  };
}

export const errorHandler: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ApiError) {
    response.status(error.status).json({ error: error.code, message: error.message });
    return;
  }

  if (error instanceof multer.MulterError) {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    response.status(status).json({
      error: error.code,
      message: status === 413 ? "The image exceeds the 5 MB upload limit." : "The uploaded file is invalid.",
    });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      response.status(409).json({ error: "CONFLICT", message: "A record with these details already exists." });
      return;
    }
    if (error.code === "P2025") {
      response.status(404).json({ error: "NOT_FOUND", message: "The requested record was not found." });
      return;
    }
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.parse.failed"
  ) {
    response.status(400).json({ error: "INVALID_JSON", message: "Request body must contain valid JSON." });
    return;
  }

  console.error("Unhandled API error:", error);
  response.status(500).json({
    error: "INTERNAL_SERVER_ERROR",
    message: "An unexpected server error occurred.",
  });
};
