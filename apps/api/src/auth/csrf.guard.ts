import { CanActivate, ExecutionContext, HttpStatus, Injectable } from "@nestjs/common";
import { timingSafeEqual } from "node:crypto";

import { parseEnvironment } from "@kroybikroy/config";
import { hashSessionToken } from "@kroybikroy/domain";

import { PublicApiException } from "../common/public-api.exception.js";
import { type AuthenticatedRequest, readCookie } from "./auth.types.js";
import { CSRF_COOKIE } from "./session.guard.js";

@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly webOrigin = parseEnvironment(process.env).webOrigin;

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const origin = request.header("origin");
    const headerToken = request.header("x-csrf-token");
    const cookieToken = readCookie(request, CSRF_COOKIE);
    const hash = cookieToken ? hashSessionToken(cookieToken) : "";
    const hashMatches =
      hash.length === request.auth.session.csrfTokenHash.length &&
      timingSafeEqual(Buffer.from(hash), Buffer.from(request.auth.session.csrfTokenHash));
    if (
      !origin ||
      origin !== this.webOrigin ||
      !headerToken ||
      headerToken !== cookieToken ||
      !hashMatches
    ) {
      throw new PublicApiException(HttpStatus.FORBIDDEN, {
        code: "security.csrf_rejected",
        messageKey: "errors.security.csrfRejected",
        retryable: false,
      });
    }
    return true;
  }
}
