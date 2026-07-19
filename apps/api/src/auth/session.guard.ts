import { CanActivate, ExecutionContext, Inject, Injectable } from "@nestjs/common";

import { AuthService } from "./auth.service.js";
import { type AuthenticatedRequest, readCookie } from "./auth.types.js";

export const SESSION_COOKIE = "kb_session";
export const CSRF_COOKIE = "kb_csrf";

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    request.auth = await this.authService.authenticateToken(readCookie(request, SESSION_COOKIE));
    return true;
  }
}
