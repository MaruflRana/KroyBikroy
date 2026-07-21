import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Patch,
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
  matchingRequirementPageSchema,
  requirementBodySchema,
  requirementPageSchema,
  requirementSchema,
  transitionRequirementBodySchema,
  updateRequirementBodySchema,
} from "../common/marketplace-interactions.openapi.js";
import { RequirementsService } from "./requirements.service.js";

@Controller("requirements")
@ApiTags("requirements")
@ApiCookieAuth("kb_session")
export class RequirementsController {
  constructor(@Inject(RequirementsService) private readonly requirements: RequirementsService) {}

  @Post()
  @ApiPrivateMutation({
    body: requirementBodySchema,
    response: requirementSchema,
    description: "Create an actor-owned requirement draft.",
    idempotent: true,
    created: true,
  })
  @UseGuards(SessionGuard, CsrfGuard)
  create(
    @Req() request: AuthenticatedRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.requirements.create(request.auth.user.id, key, body);
  }

  @Get()
  @ApiPrivateRead(requirementPageSchema, "Requirements owned by the current actor.")
  @UseGuards(SessionGuard)
  list(@Req() request: AuthenticatedRequest) {
    return this.requirements.list(request.auth.user.id);
  }

  @Get(":requirementId")
  @ApiPrivateRead(requirementSchema, "Actor-owned requirement detail.")
  @UseGuards(SessionGuard)
  detail(@Req() request: AuthenticatedRequest, @Param("requirementId") id: string) {
    return this.requirements.detail(request.auth.user.id, id);
  }

  @Patch(":requirementId")
  @ApiPrivateMutation({
    body: updateRequirementBodySchema,
    response: requirementSchema,
    description: "Edit a draft or paused requirement using atomic optimistic concurrency.",
  })
  @UseGuards(SessionGuard, CsrfGuard)
  update(
    @Req() request: AuthenticatedRequest,
    @Param("requirementId") id: string,
    @Body() body: unknown,
  ) {
    return this.requirements.update(request.auth.user.id, id, body);
  }

  @Delete(":requirementId")
  @HttpCode(204)
  @ApiPrivateMutation({ description: "Delete an actor-owned DRAFT requirement.", noContent: true })
  @UseGuards(SessionGuard, CsrfGuard)
  remove(@Req() request: AuthenticatedRequest, @Param("requirementId") id: string) {
    return this.requirements.removeDraft(request.auth.user.id, id);
  }

  @Post(":requirementId/activate")
  @HttpCode(200)
  @ApiPrivateMutation({
    body: transitionRequirementBodySchema,
    response: requirementSchema,
    description: "Activate a requirement using expectedVersion and an idempotency key.",
    idempotent: true,
  })
  @UseGuards(SessionGuard, CsrfGuard)
  activate(
    @Req() request: AuthenticatedRequest,
    @Param("requirementId") id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.requirements.transition(request.auth.user.id, id, key, body, "ACTIVATE");
  }

  @Post(":requirementId/pause")
  @HttpCode(200)
  @ApiPrivateMutation({
    body: transitionRequirementBodySchema,
    response: requirementSchema,
    description: "Pause an active requirement using expectedVersion and an idempotency key.",
    idempotent: true,
  })
  @UseGuards(SessionGuard, CsrfGuard)
  pause(
    @Req() request: AuthenticatedRequest,
    @Param("requirementId") id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.requirements.transition(request.auth.user.id, id, key, body, "PAUSE");
  }

  @Post(":requirementId/close")
  @HttpCode(200)
  @ApiPrivateMutation({
    body: transitionRequirementBodySchema,
    response: requirementSchema,
    description: "Close a requirement using expectedVersion and an idempotency key.",
    idempotent: true,
  })
  @UseGuards(SessionGuard, CsrfGuard)
  close(
    @Req() request: AuthenticatedRequest,
    @Param("requirementId") id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.requirements.transition(request.auth.user.id, id, key, body, "CLOSE");
  }
}

@Controller("seller/matching-requirements")
@ApiTags("seller matching requirements")
@ApiCookieAuth("kb_session")
export class SellerMatchingRequirementsController {
  constructor(@Inject(RequirementsService) private readonly requirements: RequirementsService) {}

  @Get()
  @ApiOpaqueCursorPagination()
  @ApiPrivateRead(
    matchingRequirementPageSchema,
    "ACTIVE, unexpired, explicitly shared requirements matched to authorized seller inventory.",
  )
  @UseGuards(SessionGuard)
  list(
    @Req() request: AuthenticatedRequest,
    @Query("cursor") cursor: string | undefined,
    @Query("limit") limit: string | undefined,
  ) {
    return this.requirements.matching(request.auth.user.id, cursor, limit);
  }
}
