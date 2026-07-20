import { Body, Controller, Get, Inject, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";

import { type AuthenticatedRequest } from "../auth/auth.types.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { SessionGuard } from "../auth/session.guard.js";
import {
  accountResponseSchema,
  apiErrorEnvelopeSchema,
  organizationResponseSchema,
  organizationsResponseSchema,
} from "../common/openapi.schemas.js";
import { AccountService } from "./account.service.js";

@Controller()
@ApiTags("account")
@ApiCookieAuth("kb_session")
@ApiUnauthorizedResponse({ schema: apiErrorEnvelopeSchema })
export class AccountController {
  constructor(@Inject(AccountService) private readonly accountService: AccountService) {}

  @Get("account")
  @ApiOkResponse({
    description: "Current privacy-safe account summary.",
    schema: accountResponseSchema,
  })
  @UseGuards(SessionGuard)
  getAccount(@Req() request: AuthenticatedRequest) {
    return this.accountService.get(request.auth.user.id);
  }

  @Patch("account")
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      required: ["displayName", "preferredLocale", "accountPath"],
      additionalProperties: false,
      properties: {
        displayName: { type: "string", minLength: 2, maxLength: 80 },
        preferredLocale: { type: "string", enum: ["EN", "BN"] },
        accountPath: {
          type: "string",
          enum: ["INDIVIDUAL", "INDIVIDUAL_SELLER", "PROFESSIONAL"],
        },
      },
    },
  })
  @ApiOkResponse({ schema: accountResponseSchema })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiForbiddenResponse({ schema: apiErrorEnvelopeSchema })
  @UseGuards(SessionGuard, CsrfGuard)
  updateAccount(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.accountService.update(request.auth.user.id, body);
  }

  @Get("organizations")
  @ApiOkResponse({
    description: "Active organization memberships only.",
    schema: organizationsResponseSchema,
  })
  @UseGuards(SessionGuard)
  organizations(@Req() request: AuthenticatedRequest) {
    return this.accountService.organizations(request.auth.user.id);
  }

  @Post("organizations")
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      required: ["name"],
      additionalProperties: false,
      properties: { name: { type: "string", minLength: 2, maxLength: 100 } },
    },
  })
  @ApiCreatedResponse({ schema: organizationResponseSchema })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiForbiddenResponse({ schema: apiErrorEnvelopeSchema })
  @UseGuards(SessionGuard, CsrfGuard)
  createOrganization(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.accountService.createOrganization(request.auth.user.id, body);
  }

  @Post("organizations/:organizationId/select")
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiCreatedResponse({ schema: accountResponseSchema })
  @ApiForbiddenResponse({ schema: apiErrorEnvelopeSchema })
  @UseGuards(SessionGuard, CsrfGuard)
  selectOrganization(
    @Req() request: AuthenticatedRequest,
    @Param("organizationId") organizationId: string,
  ) {
    return this.accountService.selectOrganization(request.auth.user.id, organizationId);
  }
}
