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
import {
  ApiOpaqueCursorPagination,
  ApiPrivateMutation,
  ApiPrivateRead,
  conversationDetailSchema,
  conversationMessagePageSchema,
  conversationMessageSchema,
  conversationPageSchema,
  messageBodySchema,
  readConversationBodySchema,
  readConversationResponseSchema,
} from "../common/marketplace-interactions.openapi.js";
import { ConversationsService } from "./conversations.service.js";

@Controller("conversations")
@ApiTags("conversations")
@ApiCookieAuth("kb_session")
export class ConversationsController {
  constructor(@Inject(ConversationsService) private readonly conversations: ConversationsService) {}

  @Get()
  @ApiOpaqueCursorPagination()
  @ApiPrivateRead(conversationPageSchema, "Participant-scoped conversation inbox.")
  @UseGuards(SessionGuard)
  list(
    @Req() request: AuthenticatedRequest,
    @Query("cursor") cursor: string | undefined,
    @Query("limit") limit: string | undefined,
  ) {
    return this.conversations.list(request.auth.user.id, cursor, limit);
  }

  @Get(":conversationId")
  @ApiPrivateRead(conversationDetailSchema, "Participant-scoped conversation context.")
  @UseGuards(SessionGuard)
  detail(@Req() request: AuthenticatedRequest, @Param("conversationId") id: string) {
    return this.conversations.detail(request.auth.user.id, id);
  }

  @Get(":conversationId/messages")
  @ApiOpaqueCursorPagination()
  @ApiPrivateRead(conversationMessagePageSchema, "Participant-scoped immutable message history.")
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
  @ApiPrivateMutation({
    body: messageBodySchema,
    response: conversationMessageSchema,
    description: "Append one plain-text message to an active participant conversation.",
    idempotent: true,
    created: true,
    rateLimited: true,
  })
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
  @ApiPrivateMutation({
    body: readConversationBodySchema,
    response: readConversationResponseSchema,
    description: "Idempotently advance this participant's read sequence.",
  })
  @UseGuards(SessionGuard, CsrfGuard)
  read(
    @Req() request: AuthenticatedRequest,
    @Param("conversationId") id: string,
    @Body() body: unknown,
  ) {
    return this.conversations.read(request.auth.user.id, id, body);
  }
}
