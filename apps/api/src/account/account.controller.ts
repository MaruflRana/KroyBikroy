import { Body, Controller, Get, Inject, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";

import { type AuthenticatedRequest } from "../auth/auth.types.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { SessionGuard } from "../auth/session.guard.js";
import { AccountService } from "./account.service.js";

@Controller()
export class AccountController {
  constructor(@Inject(AccountService) private readonly accountService: AccountService) {}

  @Get("account")
  @UseGuards(SessionGuard)
  getAccount(@Req() request: AuthenticatedRequest) {
    return this.accountService.get(request.auth.user.id);
  }

  @Patch("account")
  @UseGuards(SessionGuard, CsrfGuard)
  updateAccount(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.accountService.update(request.auth.user.id, body);
  }

  @Get("organizations")
  @UseGuards(SessionGuard)
  organizations(@Req() request: AuthenticatedRequest) {
    return this.accountService.organizations(request.auth.user.id);
  }

  @Post("organizations")
  @UseGuards(SessionGuard, CsrfGuard)
  createOrganization(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.accountService.createOrganization(request.auth.user.id, body);
  }

  @Post("organizations/:organizationId/select")
  @UseGuards(SessionGuard, CsrfGuard)
  selectOrganization(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
  ) {
    return this.accountService.selectOrganization(request.auth.user.id, organizationId);
  }
}
