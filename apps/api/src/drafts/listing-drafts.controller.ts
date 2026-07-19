import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";

import { type AuthenticatedRequest } from "../auth/auth.types.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { SessionGuard } from "../auth/session.guard.js";
import { ListingDraftsService } from "./listing-drafts.service.js";

@Controller()
export class ListingDraftsController {
  constructor(
    @Inject(ListingDraftsService) private readonly listingDraftsService: ListingDraftsService,
  ) {}

  @Get("posting/configuration")
  @UseGuards(SessionGuard)
  configuration() {
    return this.listingDraftsService.configuration();
  }

  @Post("listing-drafts")
  @UseGuards(SessionGuard, CsrfGuard)
  create(
    @Req() request: AuthenticatedRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.listingDraftsService.create(request.auth.user.id, key, body);
  }

  @Get("listing-drafts")
  @UseGuards(SessionGuard)
  list(@Req() request: AuthenticatedRequest) {
    return this.listingDraftsService.list(request.auth.user.id);
  }

  @Get("listing-drafts/:id")
  @UseGuards(SessionGuard)
  get(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.listingDraftsService.get(request.auth.user.id, id);
  }

  @Patch("listing-drafts/:id")
  @UseGuards(SessionGuard, CsrfGuard)
  update(@Req() request: AuthenticatedRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.listingDraftsService.update(request.auth.user.id, id, body);
  }

  @Post("listing-drafts/:id/submit")
  @HttpCode(HttpStatus.OK)
  @UseGuards(SessionGuard, CsrfGuard)
  submit(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.listingDraftsService.submit(request.auth.user.id, id, key, body);
  }

  @Get("seller/listings")
  @UseGuards(SessionGuard)
  sellerListings(@Req() request: AuthenticatedRequest) {
    return this.listingDraftsService.list(request.auth.user.id);
  }

  @Get("seller/listings/:id")
  @UseGuards(SessionGuard)
  sellerListing(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.listingDraftsService.get(request.auth.user.id, id);
  }
}
