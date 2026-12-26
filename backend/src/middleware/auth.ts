import { UserRole } from "@prisma/client";
import jwt, { type JwtPayload } from "jsonwebtoken";
import type { RequestHandler } from "express";
import { prisma } from "../lib/prisma.js";
import { ApiError } from "./errors.js";

const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 characters.");
}

export const requireAuth: RequestHandler = (request, _response, next) => {
  const authorization = request.header("authorization");
  const [scheme, token, ...extra] = authorization?.split(" ") ?? [];

  if (scheme !== "Bearer" || !token || extra.length > 0) {
    next(new ApiError(401, "AUTHENTICATION_REQUIRED", "Provide a valid Bearer token."));
    return;
  }

  let payload: JwtPayload;
  try {
    const verified = jwt.verify(token, jwtSecret, { algorithms: ["HS256"] });
    if (typeof verified === "string" || typeof verified.sub !== "string") {
      throw new Error("Invalid token subject.");
    }
    payload = verified;
  } catch {
    next(new ApiError(401, "INVALID_TOKEN", "The access token is invalid or expired."));
    return;
  }

  void prisma.user
    .findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        ssoId: true,
        fullName: true,
        email: true,
        avatarUrl: true,
        role: true,
        departmentUnit: true,
      },
    })
    .then((user) => {
      if (!user) {
        next(new ApiError(401, "INVALID_TOKEN", "The account for this token no longer exists."));
        return;
      }
      request.auth = user;
      next();
    })
    .catch(next);
};

export function allowRoles(...roles: UserRole[]): RequestHandler {
  return (request, _response, next) => {
    if (!request.auth) {
      next(new ApiError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue."));
      return;
    }
    if (!roles.includes(request.auth.role)) {
      next(new ApiError(403, "FORBIDDEN", "Your account is not permitted to perform this action."));
      return;
    }
    next();
  };
}
