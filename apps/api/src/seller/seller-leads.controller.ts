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
import { InteractionRequestsService } from "../interactions/interaction-requests.service.js";

@Controller("seller/leads")
@ApiTags("seller leads")
@ApiCookieAuth("kb_session")
export class SellerLeadsController {
  constructor(
    @Inject(InteractionRequestsService)
    private readonly interactions: InteractionRequestsService,
  ) {}

  @Get()
  @UseGuards(SessionGuard)
  list(@Req() request: AuthenticatedRequest) {
    return this.interactions.sellerLeads(request.auth.user.id);
  }

  @Get(":requestId")
  @UseGuards(SessionGuard)
  detail(@Req() request: AuthenticatedRequest, @Param("requestId") requestId: string) {
    return this.interactions.sellerDetail(request.auth.user.id, requestId);
  }

  @Post(":requestId/respond")
  @HttpCode(200)
  @UseGuards(SessionGuard, CsrfGuard)
  respond(
    @Req() request: AuthenticatedRequest,
    @Param("requestId") requestId: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.interactions.respond(request.auth.user.id, requestId, key, body, true);
  }
}
