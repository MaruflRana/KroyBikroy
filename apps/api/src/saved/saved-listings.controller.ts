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
import { ApiCookieAuth, ApiTags } from "@nestjs/swagger";

import type { AuthenticatedRequest } from "../auth/auth.types.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { SessionGuard } from "../auth/session.guard.js";
import { SavedListingsService } from "./saved-listings.service.js";

@Controller("saved-listings")
@ApiTags("saved listings")
@ApiCookieAuth("kb_session")
export class SavedListingsController {
  constructor(@Inject(SavedListingsService) private readonly savedListings: SavedListingsService) {}

  @Get()
  @UseGuards(SessionGuard)
  list(@Req() request: AuthenticatedRequest) {
    return this.savedListings.list(request.auth.user.id);
  }

  @Get("status")
  @UseGuards(SessionGuard)
  status(
    @Req() request: AuthenticatedRequest,
    @Query("listingIds") listingIds: string | undefined,
  ) {
    return this.savedListings.status(request.auth.user.id, listingIds);
  }

  @Put(":listingId")
  @UseGuards(SessionGuard, CsrfGuard)
  save(@Req() request: AuthenticatedRequest, @Param("listingId") listingId: string) {
    return this.savedListings.save(request.auth.user.id, listingId);
  }

  @Delete(":listingId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard, CsrfGuard)
  remove(@Req() request: AuthenticatedRequest, @Param("listingId") listingId: string) {
    return this.savedListings.remove(request.auth.user.id, listingId);
  }
}
