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
import { RequirementsService } from "./requirements.service.js";

@Controller("requirements")
@ApiTags("requirements")
@ApiCookieAuth("kb_session")
export class RequirementsController {
  constructor(@Inject(RequirementsService) private readonly requirements: RequirementsService) {}

  @Post()
  @UseGuards(SessionGuard, CsrfGuard)
  create(
    @Req() request: AuthenticatedRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.requirements.create(request.auth.user.id, key, body);
  }

  @Get()
  @UseGuards(SessionGuard)
  list(@Req() request: AuthenticatedRequest) {
    return this.requirements.list(request.auth.user.id);
  }

  @Get(":requirementId")
  @UseGuards(SessionGuard)
  detail(@Req() request: AuthenticatedRequest, @Param("requirementId") id: string) {
    return this.requirements.detail(request.auth.user.id, id);
  }

  @Patch(":requirementId")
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
  @UseGuards(SessionGuard, CsrfGuard)
  remove(@Req() request: AuthenticatedRequest, @Param("requirementId") id: string) {
    return this.requirements.removeDraft(request.auth.user.id, id);
  }

  @Post(":requirementId/activate")
  @HttpCode(200)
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
  @UseGuards(SessionGuard)
  list(
    @Req() request: AuthenticatedRequest,
    @Query("cursor") cursor: string | undefined,
    @Query("limit") limit: string | undefined,
  ) {
    return this.requirements.matching(request.auth.user.id, cursor, limit);
  }
}
