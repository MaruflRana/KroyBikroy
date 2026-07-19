import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";

import { sessionCookieOptions } from "@kroybikroy/domain";

import { AuthService } from "./auth.service.js";
import { type AuthenticatedRequest } from "./auth.types.js";
import { CsrfGuard } from "./csrf.guard.js";
import { CSRF_COOKIE, SESSION_COOKIE, SessionGuard } from "./session.guard.js";

@Controller("auth")
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Post("otp/challenges")
  requestChallenge(@Body() body: { phone?: unknown }) {
    return this.authService.requestChallenge(body.phone);
  }

  @Post("otp/verifications")
  async verifyChallenge(
    @Body() body: { challengeId?: unknown; code?: unknown },
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.verifyChallenge(body.challengeId, body.code);
    const production = process.env.NODE_ENV === "production";
    response.cookie(
      SESSION_COOKIE,
      result.rawSessionToken,
      sessionCookieOptions({ production, expiresAt: new Date(result.session.expiresAt) }),
    );
    response.cookie(CSRF_COOKIE, result.rawCsrfToken, {
      httpOnly: false,
      sameSite: "lax",
      secure: production,
      path: "/",
      expires: new Date(result.session.expiresAt),
    });
    return { account: result.account, session: result.session };
  }

  @Get("me")
  @UseGuards(SessionGuard)
  me(@Req() request: AuthenticatedRequest) {
    return this.authService.me(request.auth);
  }

  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard, CsrfGuard)
  async logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.authService.revokeSession(request.auth.user.id, request.auth.session.id);
    response.clearCookie(SESSION_COOKIE, { path: "/" });
    response.clearCookie(CSRF_COOKIE, { path: "/" });
  }

  @Get("sessions")
  @UseGuards(SessionGuard)
  sessions(@Req() request: AuthenticatedRequest) {
    return this.authService.sessions(request.auth.user.id);
  }

  @Delete("sessions/:sessionId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard, CsrfGuard)
  async revokeSession(
    @Req() request: AuthenticatedRequest,
    @Param("sessionId") sessionId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.authService.revokeSession(request.auth.user.id, sessionId);
    if (sessionId === request.auth.session.id) {
      response.clearCookie(SESSION_COOKIE, { path: "/" });
      response.clearCookie(CSRF_COOKIE, { path: "/" });
    }
  }
}
