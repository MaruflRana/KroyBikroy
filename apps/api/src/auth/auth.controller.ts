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
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiGoneResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiForbiddenResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { Response } from "express";

import { sessionCookieOptions } from "@kroybikroy/domain";

import {
  apiErrorEnvelopeSchema,
  authStateResponseSchema,
  sessionsResponseSchema,
} from "../common/openapi.schemas.js";
import { AuthService } from "./auth.service.js";
import { type AuthenticatedRequest } from "./auth.types.js";
import { CsrfGuard } from "./csrf.guard.js";
import { CSRF_COOKIE, SESSION_COOKIE, SessionGuard } from "./session.guard.js";

@Controller("auth")
@ApiTags("authentication")
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Post("otp/challenges")
  @ApiBody({
    schema: {
      type: "object",
      required: ["phone"],
      additionalProperties: false,
      properties: { phone: { type: "string", example: "01700000000" } },
    },
  })
  @ApiCreatedResponse({
    description: "A short-lived challenge was created without returning its secret value.",
    schema: {
      type: "object",
      required: ["challengeId", "expiresAt", "retryAfterSeconds"],
      properties: {
        challengeId: { type: "string", format: "uuid" },
        expiresAt: { type: "string", format: "date-time" },
        retryAfterSeconds: { type: "integer" },
      },
    },
  })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiTooManyRequestsResponse({ schema: apiErrorEnvelopeSchema })
  @ApiServiceUnavailableResponse({ schema: apiErrorEnvelopeSchema })
  requestChallenge(@Body() body: unknown) {
    const record =
      typeof body === "object" && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    return this.authService.requestChallenge(
      Object.keys(record).every((key) => key === "phone") ? record.phone : undefined,
    );
  }

  @Post("otp/verifications")
  @ApiBody({
    schema: {
      type: "object",
      required: ["challengeId", "code"],
      additionalProperties: false,
      properties: {
        challengeId: { type: "string", format: "uuid" },
        code: { type: "string", minLength: 6, maxLength: 10 },
      },
    },
  })
  @ApiCreatedResponse({
    description: "Verification succeeded and secure cookies were issued.",
    schema: authStateResponseSchema,
  })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiUnauthorizedResponse({ schema: apiErrorEnvelopeSchema })
  @ApiNotFoundResponse({ schema: apiErrorEnvelopeSchema })
  @ApiConflictResponse({ schema: apiErrorEnvelopeSchema })
  @ApiGoneResponse({ schema: apiErrorEnvelopeSchema })
  @ApiTooManyRequestsResponse({ schema: apiErrorEnvelopeSchema })
  @ApiServiceUnavailableResponse({ schema: apiErrorEnvelopeSchema })
  async verifyChallenge(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const record =
      typeof body === "object" && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const allowed = Object.keys(record).every((key) => key === "challengeId" || key === "code");
    const result = await this.authService.verifyChallenge(
      allowed ? record.challengeId : undefined,
      allowed ? record.code : undefined,
    );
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
  @ApiCookieAuth("kb_session")
  @ApiOkResponse({
    description: "Current privacy-safe account and session summary.",
    schema: authStateResponseSchema,
  })
  @ApiUnauthorizedResponse({
    description: "The session is missing, expired, or revoked.",
    schema: apiErrorEnvelopeSchema,
  })
  @UseGuards(SessionGuard)
  me(@Req() request: AuthenticatedRequest) {
    return this.authService.me(request.auth);
  }

  @Post("logout")
  @ApiCookieAuth("kb_session")
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiNoContentResponse({ description: "The current server-side session was revoked." })
  @ApiUnauthorizedResponse({ schema: apiErrorEnvelopeSchema })
  @ApiForbiddenResponse({ schema: apiErrorEnvelopeSchema })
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
  @ApiCookieAuth("kb_session")
  @ApiOkResponse({
    description: "Active, non-secret session metadata.",
    schema: sessionsResponseSchema,
  })
  @ApiUnauthorizedResponse({ schema: apiErrorEnvelopeSchema })
  @UseGuards(SessionGuard)
  sessions(@Req() request: AuthenticatedRequest) {
    return this.authService.sessions(request.auth.user.id);
  }

  @Delete("sessions/:sessionId")
  @ApiCookieAuth("kb_session")
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiNoContentResponse({ description: "The selected server-side session was revoked." })
  @ApiUnauthorizedResponse({ schema: apiErrorEnvelopeSchema })
  @ApiForbiddenResponse({ schema: apiErrorEnvelopeSchema })
  @ApiNotFoundResponse({ schema: apiErrorEnvelopeSchema })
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
