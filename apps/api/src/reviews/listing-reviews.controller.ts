import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";

import { type AuthenticatedRequest } from "../auth/auth.types.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { SessionGuard } from "../auth/session.guard.js";
import {
  apiErrorEnvelopeSchema,
  listingReviewCaseSchema,
  listingReviewQueueSchema,
} from "../common/openapi.schemas.js";
import { ListingReviewsService } from "./listing-reviews.service.js";
import { ListingReviewDecisionService } from "./listing-review-decision.service.js";

@Controller("ops/listing-reviews")
@ApiTags("operations listing reviews")
@ApiCookieAuth("kb_session")
@ApiUnauthorizedResponse({ schema: apiErrorEnvelopeSchema })
@ApiForbiddenResponse({ schema: apiErrorEnvelopeSchema })
export class ListingReviewsController {
  constructor(
    @Inject(ListingReviewsService) private readonly reviews: ListingReviewsService,
    @Inject(ListingReviewDecisionService)
    private readonly decisions: ListingReviewDecisionService,
  ) {}

  @Get()
  @ApiOkResponse({
    description: "Role-protected listing review queue.",
    schema: listingReviewQueueSchema,
  })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiQuery({
    name: "status",
    required: false,
    enum: ["QUEUED", "CLAIMED", "IN_REVIEW", "NEEDS_REVISION", "APPROVED", "REJECTED", "CANCELLED"],
  })
  @ApiQuery({ name: "limit", required: false, type: Number, minimum: 1, maximum: 100 })
  @ApiQuery({
    name: "cursor",
    required: false,
    type: String,
    description: "Opaque cursor returned by the preceding page.",
  })
  @UseGuards(SessionGuard)
  queue(
    @Req() request: AuthenticatedRequest,
    @Query("status") status?: string,
    @Query("limit") limit?: string,
    @Query("cursor") cursor?: string,
  ) {
    return this.reviews.queue(request.auth.user.id, status, limit, cursor);
  }

  @Get(":caseId")
  @ApiOkResponse({
    description: "Exact immutable submitted snapshot and operations-only review context.",
    schema: listingReviewCaseSchema,
  })
  @ApiNotFoundResponse({ schema: apiErrorEnvelopeSchema })
  @UseGuards(SessionGuard)
  detail(@Req() request: AuthenticatedRequest, @Param("caseId") caseId: string) {
    return this.reviews.detail(request.auth.user.id, caseId);
  }

  @Post(":caseId/claim")
  @ApiHeader({ name: "idempotency-key", required: true })
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      required: ["expectedCaseVersion"],
      additionalProperties: false,
      properties: { expectedCaseVersion: { type: "integer", minimum: 1 } },
    },
  })
  @ApiOkResponse({ schema: listingReviewCaseSchema })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiConflictResponse({ schema: apiErrorEnvelopeSchema })
  @ApiNotFoundResponse({ schema: apiErrorEnvelopeSchema })
  @HttpCode(HttpStatus.OK)
  @UseGuards(SessionGuard, CsrfGuard)
  claim(
    @Req() request: AuthenticatedRequest,
    @Param("caseId") caseId: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.reviews.claim(request.auth.user.id, caseId, key, body);
  }

  @Post(":caseId/release")
  @ApiHeader({ name: "idempotency-key", required: true })
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      required: ["expectedCaseVersion"],
      additionalProperties: false,
      properties: { expectedCaseVersion: { type: "integer", minimum: 1 } },
    },
  })
  @ApiOkResponse({ schema: listingReviewCaseSchema })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiConflictResponse({ schema: apiErrorEnvelopeSchema })
  @ApiNotFoundResponse({ schema: apiErrorEnvelopeSchema })
  @HttpCode(HttpStatus.OK)
  @UseGuards(SessionGuard, CsrfGuard)
  release(
    @Req() request: AuthenticatedRequest,
    @Param("caseId") caseId: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.reviews.release(request.auth.user.id, caseId, key, body);
  }

  @Post(":caseId/start")
  @ApiHeader({ name: "idempotency-key", required: true })
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      required: ["expectedCaseVersion"],
      additionalProperties: false,
      properties: { expectedCaseVersion: { type: "integer", minimum: 1 } },
    },
  })
  @ApiOkResponse({ schema: listingReviewCaseSchema })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiConflictResponse({ schema: apiErrorEnvelopeSchema })
  @ApiNotFoundResponse({ schema: apiErrorEnvelopeSchema })
  @HttpCode(HttpStatus.OK)
  @UseGuards(SessionGuard, CsrfGuard)
  start(
    @Req() request: AuthenticatedRequest,
    @Param("caseId") caseId: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.reviews.start(request.auth.user.id, caseId, key, body);
  }

  @Post(":caseId/decisions")
  @ApiHeader({ name: "idempotency-key", required: true })
  @ApiHeader({ name: "origin", required: true })
  @ApiHeader({ name: "x-csrf-token", required: true })
  @ApiBody({
    schema: {
      type: "object",
      required: [
        "expectedCaseVersion",
        "reviewedSubmissionVersionId",
        "decisionType",
        "reasonCode",
      ],
      additionalProperties: false,
      properties: {
        expectedCaseVersion: { type: "integer", minimum: 1 },
        reviewedSubmissionVersionId: { type: "string" },
        decisionType: { type: "string", enum: ["NEEDS_REVISION", "REJECTED", "APPROVED"] },
        reasonCode: { type: "string" },
        internalNote: { type: "string", maxLength: 2000, nullable: true },
      },
    },
  })
  @ApiOkResponse({ schema: listingReviewCaseSchema })
  @ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema })
  @ApiConflictResponse({ schema: apiErrorEnvelopeSchema })
  @ApiNotFoundResponse({ schema: apiErrorEnvelopeSchema })
  @HttpCode(HttpStatus.OK)
  @UseGuards(SessionGuard, CsrfGuard)
  decide(
    @Req() request: AuthenticatedRequest,
    @Param("caseId") caseId: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() body: unknown,
  ) {
    return this.decisions.decide(request.auth.user.id, caseId, key, body);
  }
}
