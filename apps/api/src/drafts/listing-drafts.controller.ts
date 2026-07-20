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
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";

import { type AuthenticatedRequest } from "../auth/auth.types.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { SessionGuard } from "../auth/session.guard.js";
import {
  apiErrorEnvelopeSchema,
  listingDraftListSchema,
  listingDraftSchema,
  postingConfigurationSchema,
  sellerListingListSchema,
  sellerListingSchema,
} from "../common/openapi.schemas.js";
import { ListingDraftsService } from "./listing-drafts.service.js";

@Controller()
@ApiTags("guided posting")
@ApiCookieAuth("kb_session")
@ApiUnauthorizedResponse({ schema: apiErrorEnvelopeSchema })
export class ListingDraftsController {
  constructor(
    @Inject(ListingDraftsService) private readonly listingDraftsService: ListingDraftsService,
  ) {}

  @Get("posting/configuration")
  @ApiOkResponse({
    description: "Active categories, pinned schemas, and public locations.",
    schema: postingConfigurationSchema,
  })
  @UseGuards(SessionGuard)
  configuration() {
    return this.listingDraftsService.configuration();
  }

  @Post("listing-drafts")
  @ApiHeader({ name: "idempotency-key", required: true })
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      required: ["intent", "categoryId"],
      additionalProperties: false,
      properties: {
        intent: { type: "string", enum: ["BUY", "RENT", "SERVICE", "JOB"] },
        categoryId: { type: "string" },
      },
    },
  })
  @ApiCreatedResponse({
    description: "A private actor-owned DRAFT DTO.",
    schema: listingDraftSchema,
  })
  @ApiConflictResponse({
    description: "The idempotency key was reused with another payload.",
    schema: apiErrorEnvelopeSchema,
  })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiForbiddenResponse({ schema: apiErrorEnvelopeSchema })
  @ApiNotFoundResponse({ schema: apiErrorEnvelopeSchema })
  @UseGuards(SessionGuard, CsrfGuard)
  create(
    @Req() request: AuthenticatedRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.listingDraftsService.create(request.auth.user.id, key, body);
  }

  @Get("listing-drafts")
  @ApiOkResponse({
    description: "Private drafts currently authorized for the actor.",
    schema: listingDraftListSchema,
  })
  @UseGuards(SessionGuard)
  list(@Req() request: AuthenticatedRequest) {
    return this.listingDraftsService.listDrafts(request.auth.user.id);
  }

  @Get("listing-drafts/:id")
  @ApiOkResponse({ description: "A privacy-safe private draft DTO.", schema: listingDraftSchema })
  @ApiNotFoundResponse({
    description: "The draft is absent or inaccessible.",
    schema: apiErrorEnvelopeSchema,
  })
  @UseGuards(SessionGuard)
  get(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.listingDraftsService.getDraft(request.auth.user.id, id);
  }

  @Patch("listing-drafts/:id")
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      required: ["expectedVersion"],
      additionalProperties: false,
      properties: {
        expectedVersion: { type: "integer", minimum: 1 },
        titleEn: { type: "string", maxLength: 120 },
        titleBn: { type: "string", maxLength: 120 },
        descriptionEn: { type: "string", maxLength: 5000 },
        descriptionBn: { type: "string", maxLength: 5000 },
        priceAmountMinor: { type: "integer", nullable: true, minimum: 1 },
        pricePeriod: {
          type: "string",
          nullable: true,
          enum: ["FIXED", "HOUR", "DAY", "WEEK", "MONTH", "YEAR"],
        },
        publicLocationId: { type: "string", nullable: true },
        publicAttributes: { type: "object", additionalProperties: true },
      },
    },
  })
  @ApiOkResponse({ description: "The newly persisted draft version.", schema: listingDraftSchema })
  @ApiConflictResponse({
    description: "The expected version is stale or the draft is read-only.",
    schema: apiErrorEnvelopeSchema,
  })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiForbiddenResponse({ schema: apiErrorEnvelopeSchema })
  @ApiNotFoundResponse({
    description: "The draft is absent or inaccessible.",
    schema: apiErrorEnvelopeSchema,
  })
  @UseGuards(SessionGuard, CsrfGuard)
  update(@Req() request: AuthenticatedRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.listingDraftsService.update(request.auth.user.id, id, body);
  }

  @Patch("seller/listings/:id/revision")
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      required: ["expectedVersion"],
      additionalProperties: false,
      properties: {
        expectedVersion: { type: "integer", minimum: 1 },
        titleEn: { type: "string", maxLength: 120 },
        titleBn: { type: "string", maxLength: 120 },
        descriptionEn: { type: "string", maxLength: 5000 },
        descriptionBn: { type: "string", maxLength: 5000 },
        priceAmountMinor: { type: "integer", nullable: true, minimum: 1 },
        pricePeriod: {
          type: "string",
          nullable: true,
          enum: ["FIXED", "HOUR", "DAY", "WEEK", "MONTH", "YEAR"],
        },
        publicLocationId: { type: "string", nullable: true },
        publicAttributes: { type: "object", additionalProperties: true },
      },
    },
  })
  @ApiOkResponse({
    description: "The newly persisted seller revision version.",
    schema: sellerListingSchema,
  })
  @ApiConflictResponse({
    description: "The expected version is stale or the listing is outside revision.",
    schema: apiErrorEnvelopeSchema,
  })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiForbiddenResponse({ schema: apiErrorEnvelopeSchema })
  @ApiNotFoundResponse({ schema: apiErrorEnvelopeSchema })
  @UseGuards(SessionGuard, CsrfGuard)
  updateRevision(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.listingDraftsService.updateRevision(request.auth.user.id, id, body);
  }

  @Post("listing-drafts/:id/submit")
  @ApiHeader({ name: "idempotency-key", required: true })
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      required: ["expectedVersion"],
      additionalProperties: false,
      properties: { expectedVersion: { type: "integer", minimum: 1 } },
    },
  })
  @ApiOkResponse({
    description: "The private, read-only SUBMITTED draft DTO.",
    schema: listingDraftSchema,
  })
  @ApiConflictResponse({
    description: "The version or idempotency payload conflicts.",
    schema: apiErrorEnvelopeSchema,
  })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiForbiddenResponse({ schema: apiErrorEnvelopeSchema })
  @ApiNotFoundResponse({
    description: "The draft is absent or inaccessible.",
    schema: apiErrorEnvelopeSchema,
  })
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

  @Post("listing-drafts/:id/resubmit")
  @ApiHeader({ name: "idempotency-key", required: true })
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      required: ["expectedVersion"],
      additionalProperties: false,
      properties: { expectedVersion: { type: "integer", minimum: 1 } },
    },
  })
  @ApiOkResponse({
    description: "The private, read-only SUBMITTED listing in its new review cycle.",
    schema: sellerListingSchema,
  })
  @ApiConflictResponse({
    description: "The version, lifecycle state, or idempotency payload conflicts.",
    schema: apiErrorEnvelopeSchema,
  })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiForbiddenResponse({ schema: apiErrorEnvelopeSchema })
  @ApiNotFoundResponse({
    description: "The listing is absent or inaccessible.",
    schema: apiErrorEnvelopeSchema,
  })
  @HttpCode(HttpStatus.OK)
  @UseGuards(SessionGuard, CsrfGuard)
  resubmit(
    @Req() request: AuthenticatedRequest,
    @Param("id") id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.listingDraftsService.resubmit(request.auth.user.id, id, key, body);
  }

  @Get("seller/listings")
  @ApiOkResponse({
    description: "Actor-scoped seller listings across the controlled publication lifecycle.",
    schema: sellerListingListSchema,
  })
  @UseGuards(SessionGuard)
  sellerListings(@Req() request: AuthenticatedRequest) {
    return this.listingDraftsService.listSellerListings(request.auth.user.id);
  }

  @Get("seller/listings/:id")
  @ApiOkResponse({
    description: "An actor-scoped seller listing with safe review and publication state.",
    schema: sellerListingSchema,
  })
  @ApiNotFoundResponse({
    description: "The listing is absent or inaccessible.",
    schema: apiErrorEnvelopeSchema,
  })
  @UseGuards(SessionGuard)
  sellerListing(@Req() request: AuthenticatedRequest, @Param("id") id: string) {
    return this.listingDraftsService.getSellerListing(request.auth.user.id, id);
  }
}
