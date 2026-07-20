import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiCookieAuth, ApiTags } from "@nestjs/swagger";

import type { AuthenticatedRequest } from "../auth/auth.types.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { SessionGuard } from "../auth/session.guard.js";
import {
  ApiPrivateMutation,
  ApiPrivateRead,
  cancelRequestBodySchema,
  createRequestBodySchema,
  interactionRequestPageSchema,
  interactionRequestSchema,
  respondRequestBodySchema,
} from "../common/marketplace-interactions.openapi.js";
import { InteractionRequestsService } from "./interaction-requests.service.js";

@Controller("interaction-requests")
@ApiTags("interaction requests")
@ApiCookieAuth("kb_session")
export class InteractionRequestsController {
  constructor(
    @Inject(InteractionRequestsService)
    private readonly interactions: InteractionRequestsService,
  ) {}

  @Post()
  @ApiPrivateMutation({
    body: createRequestBodySchema,
    response: interactionRequestSchema,
    description: "Create a request pinned to the listing's current public publication context.",
    idempotent: true,
    created: true,
    rateLimited: true,
  })
  @UseGuards(SessionGuard, CsrfGuard)
  create(
    @Req() request: AuthenticatedRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.interactions.create(request.auth.user.id, key, body);
  }

  @Get()
  @ApiPrivateRead(interactionRequestPageSchema, "Requests created by the current actor.")
  @UseGuards(SessionGuard)
  list(@Req() request: AuthenticatedRequest) {
    return this.interactions.list(request.auth.user.id);
  }

  @Get(":requestId")
  @ApiPrivateRead(interactionRequestSchema, "Participant-scoped request detail.")
  @UseGuards(SessionGuard)
  detail(@Req() request: AuthenticatedRequest, @Param("requestId") requestId: string) {
    return this.interactions.detail(request.auth.user.id, requestId);
  }

  @Post(":requestId/respond")
  @HttpCode(200)
  @ApiPrivateMutation({
    body: respondRequestBodySchema,
    response: interactionRequestSchema,
    description: "Apply a seller response using optimistic version concurrency.",
    idempotent: true,
  })
  @UseGuards(SessionGuard, CsrfGuard)
  respond(
    @Req() request: AuthenticatedRequest,
    @Param("requestId") requestId: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.interactions.respond(request.auth.user.id, requestId, key, body);
  }

  @Post(":requestId/cancel")
  @HttpCode(200)
  @ApiPrivateMutation({
    body: cancelRequestBodySchema,
    response: interactionRequestSchema,
    description: "Cancel the request using optimistic version concurrency.",
    idempotent: true,
  })
  @UseGuards(SessionGuard, CsrfGuard)
  cancel(
    @Req() request: AuthenticatedRequest,
    @Param("requestId") requestId: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.interactions.cancel(request.auth.user.id, requestId, key, body);
  }
}
