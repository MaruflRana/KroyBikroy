import type { Request } from "express";

export interface AuthContext {
  user: {
    id: string;
    displayName: string | null;
    preferredLocale: "EN" | "BN";
    accountPath: "INDIVIDUAL" | "INDIVIDUAL_SELLER" | "PROFESSIONAL" | null;
    onboardingCompletedAt: Date | null;
    selectedOrganizationId: string | null;
  };
  session: {
    id: string;
    csrfTokenHash: string;
    expiresAt: Date;
  };
}

export interface AuthenticatedRequest extends Request {
  auth: AuthContext;
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const [candidate, ...valueParts] = part.trim().split("=");
    if (candidate === name) return decodeURIComponent(valueParts.join("="));
  }
  return null;
}
