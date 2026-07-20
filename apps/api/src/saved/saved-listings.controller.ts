import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiCookieAuth, ApiQuery, ApiTags } from "@nestjs/swagger";

import type { AuthenticatedRequest } from "../auth/auth.types.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { SessionGuard } from "../auth/session.guard.js";
import {
  ApiPrivateMutation,
  ApiPrivateRead,
  savedListingPageSchema,
  savedListingSchema,
  savedListingStatusPageSchema,
} from "../common/marketplace-interactions.openapi.js";
import { SavedListingsService } from "./saved-listings.service.js";

@Controller("saved-listings")
@ApiTags("saved listings")
@ApiCookieAuth("kb_session")
export class SavedListingsController {
  constructor(@Inject(SavedListingsService) private readonly savedListings: SavedListingsService) {}

  @Get()
  @ApiPrivateRead(
    savedListingPageSchema,
    "Actor-owned saved listings, including unavailable tombstones.",
  )
  @UseGuards(SessionGuard)
  list(@Req() request: AuthenticatedRequest) {
    return this.savedListings.list(request.auth.user.id);
  }

  @Get("status")
  @ApiQuery({
    name: "listingIds",
    required: true,
    description: "Comma-separated public listing ids; at most 60 per batched status request.",
  })
  @ApiPrivateRead(savedListingStatusPageSchema, "Saved state for a bounded listing-id batch.")
  @UseGuards(SessionGuard)
  status(
    @Req() request: AuthenticatedRequest,
    @Query("listingIds") listingIds: string | undefined,
  ) {
    return this.savedListings.status(request.auth.user.id, listingIds);
  }

  @Put(":listingId")
  @ApiPrivateMutation({
    description: "Idempotently save a current public listing owned by another actor.",
    response: savedListingSchema,
  })
  @UseGuards(SessionGuard, CsrfGuard)
  save(@Req() request: AuthenticatedRequest, @Param("listingId") listingId: string) {
    return this.savedListings.save(request.auth.user.id, listingId);
  }

  @Delete(":listingId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiPrivateMutation({
    description: "Idempotently remove an actor-owned saved listing.",
    noContent: true,
  })
  @UseGuards(SessionGuard, CsrfGuard)
  remove(@Req() request: AuthenticatedRequest, @Param("listingId") listingId: string) {
    return this.savedListings.remove(request.auth.user.id, listingId);
  }
}
