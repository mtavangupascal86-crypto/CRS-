import type { DepartmentUnit, UserRole } from "@prisma/client";

declare global {
  namespace Express {
    interface Request {
      auth?: {
        id: string;
        ssoId: string;
        fullName: string;
        email: string;
        role: UserRole;
        departmentUnit: DepartmentUnit | null;
      };
    }
  }
}

export {};
