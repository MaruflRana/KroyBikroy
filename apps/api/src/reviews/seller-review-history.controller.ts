import { Controller, Get, Inject, Param, Req, UseGuards } from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";

import { type AuthenticatedRequest } from "../auth/auth.types.js";
import { SessionGuard } from "../auth/session.guard.js";
import { apiErrorEnvelopeSchema, sellerReviewHistorySchema } from "../common/openapi.schemas.js";
import { SellerReviewHistoryService } from "./seller-review-history.service.js";

@Controller("seller/listings")
@ApiTags("seller review history")
@ApiCookieAuth("kb_session")
@ApiUnauthorizedResponse({ schema: apiErrorEnvelopeSchema })
export class SellerReviewHistoryController {
  constructor(
    @Inject(SellerReviewHistoryService)
    private readonly sellerReviewHistoryService: SellerReviewHistoryService,
  ) {}

  @Get(":id/review-history")
  @ApiOkResponse({
    description:
      "Actor-scoped review cycles with governed user notices and no reviewer or internal-note data.",
    schema: sellerReviewHistorySchema,
  })
  @ApiNotFoundResponse({
    description: "The listing is absent or inaccessible.",
    schema: apiErrorEnvelopeSchema,
  })
  @UseGuards(SessionGuard)
  get(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.sellerReviewHistoryService.get(request.auth.user.id, id);
  }
}
