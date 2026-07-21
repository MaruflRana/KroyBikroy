import {
  Controller,
  Get,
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
  notificationPageSchema,
  notificationSchemaForResponse,
  unreadCountSchema,
} from "../common/marketplace-interactions.openapi.js";
import { NotificationsService } from "./notifications.service.js";

@Controller("notifications")
@ApiTags("notifications")
@ApiCookieAuth("kb_session")
export class NotificationsController {
  constructor(@Inject(NotificationsService) private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOpaqueCursorPagination()
  @ApiPrivateRead(notificationPageSchema, "Actor-owned in-app notification inbox.")
  @UseGuards(SessionGuard)
  list(
    @Req() request: AuthenticatedRequest,
    @Query("cursor") cursor: string | undefined,
    @Query("limit") limit: string | undefined,
  ) {
    return this.notifications.list(request.auth.user.id, cursor, limit);
  }

  @Post(":notificationId/read")
  @HttpCode(200)
  @ApiPrivateMutation({
    response: notificationSchemaForResponse,
    description: "Idempotently mark one actor-owned notification read.",
  })
  @UseGuards(SessionGuard, CsrfGuard)
  read(@Req() request: AuthenticatedRequest, @Param("notificationId") id: string) {
    return this.notifications.read(request.auth.user.id, id);
  }

  @Post("read-all")
  @HttpCode(200)
  @ApiPrivateMutation({
    response: unreadCountSchema,
    description: "Idempotently mark all actor-owned notifications read.",
  })
  @UseGuards(SessionGuard, CsrfGuard)
  readAll(@Req() request: AuthenticatedRequest) {
    return this.notifications.readAll(request.auth.user.id);
  }
}
