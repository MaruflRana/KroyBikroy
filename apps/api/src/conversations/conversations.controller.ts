import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiCookieAuth, ApiTags } from "@nestjs/swagger";

import type { AuthenticatedRequest } from "../auth/auth.types.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { SessionGuard } from "../auth/session.guard.js";
import { ConversationsService } from "./conversations.service.js";

@Controller("conversations")
@ApiTags("conversations")
@ApiCookieAuth("kb_session")
export class ConversationsController {
  constructor(@Inject(ConversationsService) private readonly conversations: ConversationsService) {}

  @Get()
  @UseGuards(SessionGuard)
  list(
    @Req() request: AuthenticatedRequest,
    @Query("cursor") cursor: string | undefined,
    @Query("limit") limit: string | undefined,
  ) {
    return this.conversations.list(request.auth.user.id, cursor, limit);
  }

  @Get(":conversationId")
  @UseGuards(SessionGuard)
  detail(@Req() request: AuthenticatedRequest, @Param("conversationId") id: string) {
    return this.conversations.detail(request.auth.user.id, id);
  }

  @Get(":conversationId/messages")
  @UseGuards(SessionGuard)
  messages(
    @Req() request: AuthenticatedRequest,
    @Param("conversationId") id: string,
    @Query("cursor") cursor: string | undefined,
    @Query("limit") limit: string | undefined,
  ) {
    return this.conversations.messages(request.auth.user.id, id, cursor, limit);
  }

  @Post(":conversationId/messages")
  @UseGuards(SessionGuard, CsrfGuard)
  send(
    @Req() request: AuthenticatedRequest,
    @Param("conversationId") id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.conversations.send(request.auth.user.id, id, key, body);
  }

  @Post(":conversationId/read")
  @HttpCode(200)
  @UseGuards(SessionGuard, CsrfGuard)
  read(
    @Req() request: AuthenticatedRequest,
    @Param("conversationId") id: string,
    @Body() body: unknown,
  ) {
    return this.conversations.read(request.auth.user.id, id, body);
  }
}
