import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { Prisma, type ListingMode } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";

import type {
  ListingDraftDto,
  PostingConfigurationDto,
  SellerListingDto,
} from "@kroybikroy/contracts";
import {
  DraftValidationError,
  parsePublicAttributeSchema,
  validatePublicAttributes,
} from "@kroybikroy/domain";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";
import { createSubmissionReviewCycle } from "../submissions/submission-cycle.js";
import {
  draftInclude,
  type DraftRecord,
  imageForCategory,
  mapDraft,
  mapListingDraft,
  snapshot,
  toListingDraftDto,
} from "./listing-draft.mapper.js";

const allowedUpdateFields = new Set([
  "expectedVersion",
  "titleEn",
  "titleBn",
  "descriptionEn",
  "descriptionBn",
  "priceAmountMinor",
  "pricePeriod",
  "publicLocationId",
  "publicAttributes",
]);

const pricePeriods = new Set(["FIXED", "HOUR", "DAY", "WEEK", "MONTH", "YEAR"]);
const listingModes = new Set(["BUY", "RENT", "SERVICE", "JOB"]);

function fail(
  status: HttpStatus,
  code: string,
  messageKey: string,
  currentVersion?: number,
): never {
  throw new PublicApiException(status, {
    code,
    messageKey,
    retryable: false,
    ...(currentVersion === undefined ? {} : { currentVersion }),
  });
}

function requestHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

const slice3SellerFields = [
  "currentCycleNumber",
  "permittedActions",
  "publicationProcessingState",
  "latestReviewNotice",
  "publicSlug",
  "appealAvailable",
] as const;

function hydrateListingReplay(
  responseBody: Prisma.JsonValue,
  current: SellerListingDto,
): SellerListingDto {
  if (typeof responseBody !== "object" || responseBody === null || Array.isArray(responseBody)) {
    throw new Error("Stored listing idempotency response must be an object.");
  }
  if (slice3SellerFields.every((field) => field in responseBody)) {
    return responseBody as unknown as SellerListingDto;
  }
  const legacyStatus = responseBody.status;
  if (legacyStatus !== "DRAFT" && legacyStatus !== "SUBMITTED") {
    return current;
  }
  return {
    ...responseBody,
    currentCycleNumber: legacyStatus === "SUBMITTED" ? 1 : null,
    permittedActions: legacyStatus === "DRAFT" ? ["EDIT", "PREVIEW", "SUBMIT"] : [],
    publicationProcessingState: "NOT_APPLICABLE",
    latestReviewNotice: null,
    publicSlug: null,
    appealAvailable: false,
  } as unknown as SellerListingDto;
}

function legacyListingReplay(responseBody: Prisma.JsonValue): ListingDraftDto {
  if (typeof responseBody !== "object" || responseBody === null || Array.isArray(responseBody)) {
    throw new Error("Stored listing idempotency response must be an object.");
  }
  return toListingDraftDto(responseBody as unknown as ListingDraftDto | SellerListingDto);
}

@Injectable()
export class ListingDraftsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async configuration(): Promise<PostingConfigurationDto> {
    const [categories, locations] = await Promise.all([
      this.prisma.category.findMany({
        where: { active: true },
        include: { versions: { where: { active: true }, orderBy: { version: "desc" }, take: 1 } },
        orderBy: { slug: "asc" },
      }),
      this.prisma.locationNode.findMany({
        where: { active: true, type: { in: ["DISTRICT", "CITY", "UPAZILA", "AREA"] } },
        orderBy: { canonicalNameEn: "asc" },
      }),
    ]);
    return {
      categories: categories.flatMap((category) => {
        const version = category.versions[0];
        return version
          ? [
              {
                id: category.id,
                slug: category.slug,
                label: { en: version.labelEn, bn: version.labelBn },
                supportedModes: version.supportedModes,
                versionId: version.id,
                attributeSchema: parsePublicAttributeSchema(version.publicAttributeSchema),
              },
            ]
          : [];
      }),
      locations: locations.map((location) => ({
        id: location.id,
        label: { en: location.canonicalNameEn, bn: location.canonicalNameBn },
        approximate: true as const,
      })),
      testDataLabel: "Demonstration data",
    };
  }

  private validateIdempotencyKey(key: string | undefined): string {
    if (!key || key.length < 8 || key.length > 128) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "idempotency.key_required",
        "errors.idempotency.keyRequired",
      );
    }
    return key;
  }

  private async bindSubmissionResult(
    userId: string,
    listingId: string,
    command: "SUBMIT_LISTING" | "RESUBMIT_LISTING",
    key: string,
    hash: string,
    response: SellerListingDto,
  ): Promise<SellerListingDto> {
    try {
      await this.prisma.idempotencyRecord.create({
        data: {
          id: randomUUID(),
          userId,
          command,
          idempotencyKey: key,
          requestHash: hash,
          responseStatus: 200,
          responseBody: json(response),
          listingId,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
        },
      });
      return response;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
        throw error;
      }
      const existing = await this.prisma.idempotencyRecord.findUnique({
        where: {
          userId_command_idempotencyKey: {
            userId,
            command,
            idempotencyKey: key,
          },
        },
      });
      if (!existing) throw error;
      if (existing.requestHash !== hash) {
        return fail(
          HttpStatus.CONFLICT,
          "idempotency.payload_conflict",
          "errors.idempotency.payloadConflict",
        );
      }
      if (!existing.listingId) {
        return fail(
          HttpStatus.NOT_FOUND,
          "listing.draft_not_found",
          "errors.listing.draftNotFound",
        );
      }
      const accessible = await this.findAccessible(userId, existing.listingId);
      return hydrateListingReplay(existing.responseBody, mapDraft(accessible));
    }
  }

  private async ownerContext(transaction: Prisma.TransactionClient, userId: string) {
    await transaction.$queryRaw(
      Prisma.sql`SELECT "id" FROM "UserAccount" WHERE "id" = ${userId} FOR SHARE`,
    );
    const account = await transaction.userAccount.findUniqueOrThrow({ where: { id: userId } });
    if (!account.onboardingCompletedAt) {
      return fail(
        HttpStatus.FORBIDDEN,
        "account.onboarding_required",
        "errors.account.onboardingRequired",
      );
    }
    if (account.accountPath === "INDIVIDUAL_SELLER") {
      return { ownerUserId: userId, ownerOrganizationId: null, sellerType: "INDIVIDUAL" as const };
    }
    if (account.accountPath === "PROFESSIONAL" && account.selectedOrganizationId) {
      const memberships = await transaction.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT "id" FROM "OrganizationMembership"
          WHERE "organizationId" = ${account.selectedOrganizationId}
            AND "userId" = ${userId}
            AND "status" = 'ACTIVE'
            AND "role" IN ('OWNER', 'POSTER')
          FOR SHARE`,
      );
      if (memberships.length === 1) {
        return {
          ownerUserId: null,
          ownerOrganizationId: account.selectedOrganizationId,
          sellerType: "BUSINESS" as const,
        };
      }
    }
    return fail(
      HttpStatus.FORBIDDEN,
      "listing.posting_not_authorized",
      "errors.listing.postingNotAuthorized",
    );
  }

  async create(
    userId: string,
    keyValue: string | undefined,
    input: unknown,
  ): Promise<ListingDraftDto> {
    const key = this.validateIdempotencyKey(keyValue);
    if (
      typeof input !== "object" ||
      input === null ||
      Array.isArray(input) ||
      Object.keys(input).some((field) => field !== "intent" && field !== "categoryId")
    ) {
      return fail(HttpStatus.BAD_REQUEST, "listing.create_invalid", "errors.listing.createInvalid");
    }
    const body = input as { intent?: unknown; categoryId?: unknown };
    if (
      typeof body.intent !== "string" ||
      !listingModes.has(body.intent) ||
      typeof body.categoryId !== "string"
    ) {
      return fail(HttpStatus.BAD_REQUEST, "listing.create_invalid", "errors.listing.createInvalid");
    }
    const intent = body.intent;
    const categoryId = body.categoryId;
    const hash = requestHash({ intent, categoryId });
    const existing = await this.prisma.idempotencyRecord.findUnique({
      where: {
        userId_command_idempotencyKey: {
          userId,
          command: "CREATE_LISTING_DRAFT",
          idempotencyKey: key,
        },
      },
    });
    if (existing) {
      if (existing.requestHash !== hash) {
        return fail(
          HttpStatus.CONFLICT,
          "idempotency.payload_conflict",
          "errors.idempotency.payloadConflict",
        );
      }
      if (!existing.listingId) {
        return fail(
          HttpStatus.NOT_FOUND,
          "listing.draft_not_found",
          "errors.listing.draftNotFound",
        );
      }
      await this.findAccessible(userId, existing.listingId);
      return legacyListingReplay(existing.responseBody);
    }
    const listingId = randomUUID();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1_000);

    try {
      return await this.prisma.$transaction(async (transaction) => {
        await transaction.$queryRaw(
          Prisma.sql`SELECT "id" FROM "Category" WHERE "id" = ${categoryId} AND "active" = true FOR SHARE`,
        );
        const category = await transaction.category.findFirst({
          where: { id: categoryId, active: true },
          include: { versions: { where: { active: true }, orderBy: { version: "desc" }, take: 1 } },
        });
        const categoryVersion = category?.versions[0];
        if (!category || !categoryVersion) {
          return fail(
            HttpStatus.BAD_REQUEST,
            "listing.category_inactive",
            "errors.listing.categoryInactive",
          );
        }
        if (!categoryVersion.supportedModes.includes(intent as ListingMode)) {
          return fail(
            HttpStatus.BAD_REQUEST,
            "listing.mode_unsupported",
            "errors.listing.modeUnsupported",
          );
        }
        parsePublicAttributeSchema(categoryVersion.publicAttributeSchema);
        const owner = await this.ownerContext(transaction, userId);
        const listing = await transaction.listing.create({
          data: {
            id: listingId,
            slug: `draft-${listingId}`,
            version: 1,
            mode: intent as ListingMode,
            categoryId: category.id,
            categoryVersionId: categoryVersion.id,
            status: "DRAFT",
            publicAttributes: {},
            sellerType: owner.sellerType,
            freshnessAt: new Date(),
            imagePath: imageForCategory(category.slug),
            origin: "USER_CREATED",
            ownerUserId: owner.ownerUserId,
            ownerOrganizationId: owner.ownerOrganizationId,
            createdByUserId: userId,
          },
          include: draftInclude,
        });
        const dto = mapListingDraft(listing);
        await transaction.listingVersion.create({
          data: {
            id: randomUUID(),
            listingId,
            version: 1,
            kind: "DRAFT_SAVE",
            categoryVersionId: categoryVersion.id,
            snapshot: snapshot(listing),
            createdByUserId: userId,
          },
        });
        await transaction.auditEvent.create({
          data: {
            id: randomUUID(),
            actorType: "USER",
            actorId: userId,
            action: "LISTING_DRAFT_CREATED",
            objectType: "LISTING",
            objectId: listingId,
            purpose: "SELLER_POSTING",
            outcome: "SUCCEEDED",
            metadata: { version: 1, ownerType: owner.ownerUserId ? "INDIVIDUAL" : "ORGANIZATION" },
          },
        });
        await transaction.idempotencyRecord.create({
          data: {
            id: randomUUID(),
            userId,
            command: "CREATE_LISTING_DRAFT",
            idempotencyKey: key,
            requestHash: hash,
            responseStatus: 201,
            responseBody: json(dto),
            listingId,
            expiresAt,
          },
        });
        return dto;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const raced = await this.prisma.idempotencyRecord.findUnique({
          where: {
            userId_command_idempotencyKey: {
              userId,
              command: "CREATE_LISTING_DRAFT",
              idempotencyKey: key,
            },
          },
        });
        if (raced?.requestHash === hash) {
          if (!raced.listingId) {
            return fail(
              HttpStatus.NOT_FOUND,
              "listing.draft_not_found",
              "errors.listing.draftNotFound",
            );
          }
          await this.findAccessible(userId, raced.listingId);
          return legacyListingReplay(raced.responseBody);
        }
        if (raced) {
          return fail(
            HttpStatus.CONFLICT,
            "idempotency.payload_conflict",
            "errors.idempotency.payloadConflict",
          );
        }
      }
      throw error;
    }
  }

  private async findAccessible(userId: string, listingId: string): Promise<DraftRecord> {
    const listing = await this.prisma.listing.findFirst({
      where: {
        id: listingId,
        origin: "USER_CREATED",
        status: {
          in: ["DRAFT", "SUBMITTED", "IN_REVIEW", "NEEDS_REVISION", "REJECTED", "PUBLISHED"],
        },
      },
      include: draftInclude,
    });
    if (!listing)
      return fail(HttpStatus.NOT_FOUND, "listing.draft_not_found", "errors.listing.draftNotFound");
    if (listing.ownerUserId !== null) {
      if (listing.ownerUserId !== userId) {
        return fail(
          HttpStatus.NOT_FOUND,
          "listing.draft_not_found",
          "errors.listing.draftNotFound",
        );
      }
      return listing;
    }
    if (!listing.ownerOrganizationId) {
      throw new Error("A user-created listing has no owner context.");
    }
    const membership = await this.prisma.organizationMembership.findUnique({
      where: {
        organizationId_userId: { organizationId: listing.ownerOrganizationId, userId },
      },
    });
    if (
      membership?.status !== "ACTIVE" ||
      (membership.role !== "OWNER" && membership.role !== "POSTER")
    ) {
      return fail(HttpStatus.NOT_FOUND, "listing.draft_not_found", "errors.listing.draftNotFound");
    }
    return listing;
  }

  private async lockPostingAuthority(
    transaction: Prisma.TransactionClient,
    userId: string,
    listing: DraftRecord,
  ): Promise<boolean> {
    if (listing.ownerUserId !== null) return listing.ownerUserId === userId;
    if (!listing.ownerOrganizationId) return false;
    const memberships = await transaction.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT "id" FROM "OrganizationMembership"
        WHERE "organizationId" = ${listing.ownerOrganizationId}
          AND "userId" = ${userId}
          AND "status" = 'ACTIVE'
          AND "role" IN ('OWNER', 'POSTER')
        FOR SHARE`,
    );
    return memberships.length === 1;
  }

  private async lockActiveReference(
    transaction: Prisma.TransactionClient,
    table: "Category" | "LocationNode",
    id: string,
  ): Promise<boolean> {
    const rows =
      table === "Category"
        ? await transaction.$queryRaw<{ id: string }[]>(
            Prisma.sql`SELECT "id" FROM "Category" WHERE "id" = ${id} AND "active" = true FOR SHARE`,
          )
        : await transaction.$queryRaw<{ id: string }[]>(
            Prisma.sql`SELECT "id" FROM "LocationNode" WHERE "id" = ${id} AND "active" = true FOR SHARE`,
          );
    return rows.length === 1;
  }

  private async lockActiveCategoryVersion(
    transaction: Prisma.TransactionClient,
    categoryVersionId: string,
    categoryId: string,
  ): Promise<boolean> {
    const rows = await transaction.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT "id" FROM "CategoryVersion"
        WHERE "id" = ${categoryVersionId}
          AND "categoryId" = ${categoryId}
          AND "active" = true
        FOR SHARE`,
    );
    return rows.length === 1;
  }

  async getDraft(userId: string, listingId: string): Promise<ListingDraftDto> {
    const listing = await this.findAccessible(userId, listingId);
    if (listing.status !== "DRAFT" && listing.status !== "SUBMITTED") {
      return fail(HttpStatus.NOT_FOUND, "listing.draft_not_found", "errors.listing.draftNotFound");
    }
    return mapListingDraft(listing);
  }

  async getSellerListing(userId: string, listingId: string): Promise<SellerListingDto> {
    return mapDraft(await this.findAccessible(userId, listingId));
  }

  private async listAccessible(
    userId: string,
    statuses: ("DRAFT" | "SUBMITTED" | "IN_REVIEW" | "NEEDS_REVISION" | "REJECTED" | "PUBLISHED")[],
  ): Promise<DraftRecord[]> {
    const listings = await this.prisma.listing.findMany({
      where: {
        origin: "USER_CREATED",
        status: { in: statuses },
        OR: [
          { ownerUserId: userId },
          {
            ownerOrganization: {
              memberships: {
                some: { userId, status: "ACTIVE", role: { in: ["OWNER", "POSTER"] } },
              },
            },
          },
        ],
      },
      include: draftInclude,
      orderBy: { updatedAt: "desc" },
    });
    return listings;
  }

  async listDrafts(userId: string): Promise<{ items: ListingDraftDto[] }> {
    const listings = await this.listAccessible(userId, ["DRAFT", "SUBMITTED"]);
    return { items: listings.map(mapListingDraft) };
  }

  async listSellerListings(userId: string): Promise<{ items: SellerListingDto[] }> {
    const listings = await this.listAccessible(userId, [
      "DRAFT",
      "SUBMITTED",
      "IN_REVIEW",
      "NEEDS_REVISION",
      "REJECTED",
      "PUBLISHED",
    ]);
    return { items: listings.map(mapDraft) };
  }

  private validationFailure(error: unknown): never {
    if (error instanceof DraftValidationError) {
      throw new PublicApiException(HttpStatus.BAD_REQUEST, {
        code: "listing.attributes_invalid",
        messageKey: "errors.listing.attributesInvalid",
        retryable: false,
        fieldErrors: error.fieldErrors.map(({ fieldId, code }) => ({
          fieldId,
          code,
          messageKey: `errors.listing.attribute.${code}`,
        })),
      });
    }
    throw error;
  }

  async update(userId: string, listingId: string, input: unknown): Promise<ListingDraftDto> {
    return toListingDraftDto(await this.updateCommand(userId, listingId, input, "DRAFT"));
  }

  async updateRevision(
    userId: string,
    listingId: string,
    input: unknown,
  ): Promise<SellerListingDto> {
    return this.updateCommand(userId, listingId, input, "NEEDS_REVISION");
  }

  private async updateCommand(
    userId: string,
    listingId: string,
    input: unknown,
    requiredStatus: "DRAFT" | "NEEDS_REVISION",
  ): Promise<SellerListingDto> {
    if (
      typeof input !== "object" ||
      input === null ||
      Array.isArray(input) ||
      Object.keys(input).some((key) => !allowedUpdateFields.has(key))
    ) {
      return fail(HttpStatus.BAD_REQUEST, "listing.update_invalid", "errors.listing.updateInvalid");
    }
    const body = input as Record<string, unknown>;
    if (!Number.isInteger(body.expectedVersion) || (body.expectedVersion as number) < 1) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "listing.expected_version_required",
        "errors.listing.expectedVersionRequired",
      );
    }
    const current = await this.findAccessible(userId, listingId);
    if (current.status !== requiredStatus) {
      return fail(
        HttpStatus.CONFLICT,
        "listing.submitted_read_only",
        "errors.listing.submittedReadOnly",
        current.version,
      );
    }
    if (current.version !== body.expectedVersion) {
      return fail(
        HttpStatus.CONFLICT,
        "listing.version_conflict",
        "errors.listing.versionConflict",
        current.version,
      );
    }
    const data: Prisma.ListingUncheckedUpdateManyInput = {};
    for (const field of ["titleEn", "titleBn", "descriptionEn", "descriptionBn"] as const) {
      if (!(field in body)) continue;
      const value = body[field];
      const maximum = field.startsWith("title") ? 120 : 5_000;
      if (typeof value !== "string" || value.length > maximum) {
        return fail(
          HttpStatus.BAD_REQUEST,
          "listing.content_invalid",
          "errors.listing.contentInvalid",
        );
      }
      data[field] = value.trim();
    }
    if ("priceAmountMinor" in body) {
      if (body.priceAmountMinor === null) {
        data.priceAmountMinor = null;
      } else if (
        typeof body.priceAmountMinor !== "number" ||
        !Number.isSafeInteger(body.priceAmountMinor) ||
        body.priceAmountMinor <= 0 ||
        body.priceAmountMinor > 100_000_000_000_000
      ) {
        return fail(HttpStatus.BAD_REQUEST, "listing.price_invalid", "errors.listing.priceInvalid");
      } else data.priceAmountMinor = BigInt(body.priceAmountMinor);
    }
    if ("pricePeriod" in body) {
      if (body.pricePeriod === null) {
        data.pricePeriod = null;
      } else if (typeof body.pricePeriod !== "string" || !pricePeriods.has(body.pricePeriod)) {
        return fail(
          HttpStatus.BAD_REQUEST,
          "listing.price_period_invalid",
          "errors.listing.pricePeriodInvalid",
        );
      } else
        data.pricePeriod = body.pricePeriod as "FIXED" | "HOUR" | "DAY" | "WEEK" | "MONTH" | "YEAR";
    }
    if ("publicLocationId" in body) {
      if (body.publicLocationId === null) {
        data.publicLocationId = null;
        data.publicLocationEn = "";
        data.publicLocationBn = "";
      } else if (typeof body.publicLocationId !== "string") {
        return fail(
          HttpStatus.BAD_REQUEST,
          "listing.location_invalid",
          "errors.listing.locationInvalid",
        );
      } else {
        const location = await this.prisma.locationNode.findFirst({
          where: { id: body.publicLocationId, active: true },
        });
        if (!location)
          return fail(
            HttpStatus.BAD_REQUEST,
            "listing.location_inactive",
            "errors.listing.locationInactive",
          );
        data.publicLocationId = location.id;
        data.publicLocationEn = location.canonicalNameEn;
        data.publicLocationBn = location.canonicalNameBn;
      }
    }
    if ("publicAttributes" in body) {
      try {
        data.publicAttributes = validatePublicAttributes(
          parsePublicAttributeSchema(current.categoryVersion.publicAttributeSchema),
          body.publicAttributes,
          { requireRequired: false },
        );
      } catch (error) {
        this.validationFailure(error);
      }
    }
    if (Object.keys(data).length === 0) {
      return fail(HttpStatus.BAD_REQUEST, "listing.update_empty", "errors.listing.updateEmpty");
    }

    const outcome = await this.prisma.$transaction(async (transaction) => {
      if (!(await this.lockPostingAuthority(transaction, userId, current))) {
        return { kind: "NOT_FOUND" as const };
      }
      if (!(await this.lockActiveReference(transaction, "Category", current.categoryId))) {
        return { kind: "CATEGORY_INACTIVE" as const };
      }
      if (
        typeof data.publicLocationId === "string" &&
        !(await this.lockActiveReference(transaction, "LocationNode", data.publicLocationId))
      ) {
        return { kind: "LOCATION_INACTIVE" as const };
      }
      const result = await transaction.listing.updateMany({
        where: {
          id: listingId,
          status: current.status,
          version: body.expectedVersion as number,
          ...(current.ownerUserId
            ? { ownerUserId: userId, ownerOrganizationId: null }
            : { ownerUserId: null, ownerOrganizationId: current.ownerOrganizationId }),
        },
        data: { ...data, version: { increment: 1 }, freshnessAt: new Date() },
      });
      if (result.count !== 1) return { kind: "CONFLICT" as const };
      const listing = await transaction.listing.findUniqueOrThrow({
        where: { id: listingId },
        include: draftInclude,
      });
      await transaction.listingVersion.create({
        data: {
          id: randomUUID(),
          listingId,
          version: listing.version,
          kind: requiredStatus === "NEEDS_REVISION" ? "REVISION_SAVE" : "DRAFT_SAVE",
          categoryVersionId: listing.categoryVersionId,
          snapshot: snapshot(listing),
          createdByUserId: userId,
        },
      });
      await transaction.auditEvent.create({
        data: {
          id: randomUUID(),
          actorType: "USER",
          actorId: userId,
          action:
            requiredStatus === "NEEDS_REVISION"
              ? "LISTING_REVISION_SAVED"
              : "LISTING_DRAFT_UPDATED",
          objectType: "LISTING",
          objectId: listingId,
          purpose: "SELLER_POSTING",
          outcome: "SUCCEEDED",
          metadata: { version: listing.version },
        },
      });
      return { kind: "UPDATED" as const, listing };
    });
    if (outcome.kind === "NOT_FOUND")
      return fail(HttpStatus.NOT_FOUND, "listing.draft_not_found", "errors.listing.draftNotFound");
    if (outcome.kind === "CATEGORY_INACTIVE")
      return fail(
        HttpStatus.BAD_REQUEST,
        "listing.category_inactive",
        "errors.listing.categoryInactive",
      );
    if (outcome.kind === "LOCATION_INACTIVE")
      return fail(
        HttpStatus.BAD_REQUEST,
        "listing.location_inactive",
        "errors.listing.locationInactive",
      );
    if (outcome.kind === "CONFLICT") {
      await this.findAccessible(userId, listingId);
      const latest = await this.prisma.listing.findUniqueOrThrow({
        where: { id: listingId },
        select: { version: true },
      });
      return fail(
        HttpStatus.CONFLICT,
        "listing.version_conflict",
        "errors.listing.versionConflict",
        latest.version,
      );
    }
    return mapDraft(outcome.listing);
  }

  private ensureComplete(listing: DraftRecord): void {
    if (
      (listing.titleEn.trim().length < 2 && listing.titleBn.trim().length < 2) ||
      (listing.descriptionEn.trim().length < 10 && listing.descriptionBn.trim().length < 10) ||
      listing.priceAmountMinor === null ||
      listing.pricePeriod === null ||
      !listing.publicLocationId ||
      !listing.publicLocation?.active ||
      !listing.category.active
    ) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "listing.submission_incomplete",
        "errors.listing.submissionIncomplete",
      );
    }
    try {
      validatePublicAttributes(
        parsePublicAttributeSchema(listing.categoryVersion.publicAttributeSchema),
        listing.publicAttributes,
      );
    } catch (error) {
      this.validationFailure(error);
    }
  }

  async submit(
    userId: string,
    listingId: string,
    keyValue: string | undefined,
    input: unknown,
  ): Promise<ListingDraftDto> {
    return toListingDraftDto(await this.submitCommand(userId, listingId, keyValue, input, false));
  }

  async resubmit(
    userId: string,
    listingId: string,
    keyValue: string | undefined,
    input: unknown,
  ): Promise<SellerListingDto> {
    return this.submitCommand(userId, listingId, keyValue, input, true);
  }

  private async submitCommand(
    userId: string,
    listingId: string,
    keyValue: string | undefined,
    input: unknown,
    resubmission: boolean,
  ): Promise<SellerListingDto> {
    const key = this.validateIdempotencyKey(keyValue);
    if (
      typeof input !== "object" ||
      input === null ||
      Array.isArray(input) ||
      Object.keys(input).some((field) => field !== "expectedVersion") ||
      !Number.isInteger((input as { expectedVersion?: unknown }).expectedVersion)
    ) {
      return fail(HttpStatus.BAD_REQUEST, "listing.submit_invalid", "errors.listing.submitInvalid");
    }
    const expectedVersion = (input as { expectedVersion: number }).expectedVersion;
    const command = resubmission ? "RESUBMIT_LISTING" : "SUBMIT_LISTING";
    const hash = requestHash({ listingId, expectedVersion });
    const existingCommand = await this.prisma.idempotencyRecord.findUnique({
      where: {
        userId_command_idempotencyKey: { userId, command, idempotencyKey: key },
      },
    });
    if (existingCommand) {
      if (existingCommand.requestHash !== hash) {
        return fail(
          HttpStatus.CONFLICT,
          "idempotency.payload_conflict",
          "errors.idempotency.payloadConflict",
        );
      }
      const accessible = await this.findAccessible(userId, listingId);
      return hydrateListingReplay(existingCommand.responseBody, mapDraft(accessible));
    }
    const current = await this.findAccessible(userId, listingId);
    if (!resubmission && current.status === "SUBMITTED") {
      return this.bindSubmissionResult(userId, listingId, command, key, hash, mapDraft(current));
    }
    const requiredStatus = resubmission ? "NEEDS_REVISION" : "DRAFT";
    if (current.status !== requiredStatus) {
      return fail(
        HttpStatus.CONFLICT,
        resubmission ? "listing.resubmit_not_allowed" : "listing.submit_not_allowed",
        resubmission ? "errors.listing.resubmitNotAllowed" : "errors.listing.submitNotAllowed",
        current.version,
      );
    }
    if (current.version !== expectedVersion) {
      return fail(
        HttpStatus.CONFLICT,
        "listing.version_conflict",
        "errors.listing.versionConflict",
        current.version,
      );
    }
    this.ensureComplete(current);

    const outcome = await this.prisma
      .$transaction(async (transaction) => {
        if (!(await this.lockPostingAuthority(transaction, userId, current))) {
          return { kind: "NOT_FOUND" as const };
        }
        if (!(await this.lockActiveReference(transaction, "Category", current.categoryId))) {
          return { kind: "CATEGORY_INACTIVE" as const };
        }
        if (
          !(await this.lockActiveCategoryVersion(
            transaction,
            current.categoryVersionId,
            current.categoryId,
          ))
        ) {
          return { kind: "CATEGORY_INACTIVE" as const };
        }
        if (
          !current.publicLocationId ||
          !(await this.lockActiveReference(transaction, "LocationNode", current.publicLocationId))
        ) {
          return { kind: "LOCATION_INACTIVE" as const };
        }
        const result = await transaction.listing.updateMany({
          where: {
            id: listingId,
            status: requiredStatus,
            version: expectedVersion,
            ...(current.ownerUserId
              ? { ownerUserId: userId, ownerOrganizationId: null }
              : { ownerUserId: null, ownerOrganizationId: current.ownerOrganizationId }),
          },
          data: { status: "SUBMITTED", version: { increment: 1 }, freshnessAt: new Date() },
        });
        if (result.count !== 1) return { kind: "CONFLICT" as const };
        const listing = await transaction.listing.findUniqueOrThrow({
          where: { id: listingId },
          include: draftInclude,
        });
        const submission = await createSubmissionReviewCycle(transaction, {
          listingId,
          listingVersion: listing.version,
          categoryVersionId: listing.categoryVersionId,
          snapshot: snapshot(listing),
          actorId: userId,
          resubmission,
        });
        const submittedListing = await transaction.listing.findUniqueOrThrow({
          where: { id: listingId },
          include: draftInclude,
        });
        const dto = mapDraft(submittedListing);
        await transaction.idempotencyRecord.create({
          data: {
            id: randomUUID(),
            userId,
            command,
            idempotencyKey: key,
            requestHash: hash,
            responseStatus: 200,
            responseBody: json(dto),
            listingId,
            reviewCaseId: submission.reviewCaseId,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
          },
        });
        return { kind: "SUBMITTED" as const, listing: submittedListing };
      })
      .catch(async (error: unknown) => {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
          throw error;
        }
        const raced = await this.prisma.idempotencyRecord.findUnique({
          where: {
            userId_command_idempotencyKey: {
              userId,
              command,
              idempotencyKey: key,
            },
          },
        });
        if (!raced) throw error;
        if (raced.requestHash !== hash) return { kind: "IDEMPOTENCY_CONFLICT" as const };
        if (!raced.listingId) return { kind: "NOT_FOUND" as const };
        const accessible = await this.findAccessible(userId, raced.listingId);
        return {
          kind: "REPLAY" as const,
          response: hydrateListingReplay(raced.responseBody, mapDraft(accessible)),
        };
      });
    if (outcome.kind === "IDEMPOTENCY_CONFLICT")
      return fail(
        HttpStatus.CONFLICT,
        "idempotency.payload_conflict",
        "errors.idempotency.payloadConflict",
      );
    if (outcome.kind === "REPLAY") return outcome.response;
    if (outcome.kind === "NOT_FOUND")
      return fail(HttpStatus.NOT_FOUND, "listing.draft_not_found", "errors.listing.draftNotFound");
    if (outcome.kind === "CATEGORY_INACTIVE")
      return fail(
        HttpStatus.BAD_REQUEST,
        "listing.category_inactive",
        "errors.listing.categoryInactive",
      );
    if (outcome.kind === "LOCATION_INACTIVE")
      return fail(
        HttpStatus.BAD_REQUEST,
        "listing.location_inactive",
        "errors.listing.locationInactive",
      );
    if (outcome.kind === "CONFLICT") {
      await this.findAccessible(userId, listingId);
      const latest = await this.prisma.listing.findUniqueOrThrow({
        where: { id: listingId },
        include: draftInclude,
      });
      if (latest.status === "SUBMITTED") {
        return this.bindSubmissionResult(userId, listingId, command, key, hash, mapDraft(latest));
      }
      return fail(
        HttpStatus.CONFLICT,
        "listing.version_conflict",
        "errors.listing.versionConflict",
        latest.version,
      );
    }
    return mapDraft(outcome.listing);
  }
}
