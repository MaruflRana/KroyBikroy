import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { Prisma, type ListingMode } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";

import type { ListingDraftDto, PostingConfigurationDto } from "@kroybikroy/contracts";
import {
  DraftValidationError,
  parsePublicAttributeSchema,
  validatePublicAttributes,
} from "@kroybikroy/domain";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";

const draftInclude = {
  category: true,
  categoryVersion: true,
  publicLocation: true,
} satisfies Prisma.ListingInclude;

type DraftRecord = Prisma.ListingGetPayload<{ include: typeof draftInclude }>;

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

function imageForCategory(slug: string): string {
  const known = new Set([
    "property-rent",
    "property-sale",
    "land-plot",
    "mobile-electronics",
    "vehicle",
    "rental-item",
    "local-service",
    "job",
  ]);
  return `/demo/${known.has(slug) ? slug : "property-rent"}.svg`;
}

function mapDraft(listing: DraftRecord): ListingDraftDto {
  if (listing.status !== "DRAFT" && listing.status !== "SUBMITTED") {
    throw new Error("A non-draft lifecycle listing reached the seller mapper.");
  }
  const schema = parsePublicAttributeSchema(listing.categoryVersion.publicAttributeSchema);
  const attributes = validatePublicAttributes(schema, listing.publicAttributes, {
    requireRequired: false,
  });
  const priceAmount = listing.priceAmountMinor === null ? null : Number(listing.priceAmountMinor);
  if (priceAmount !== null && !Number.isSafeInteger(priceAmount)) {
    throw new Error("Draft price exceeds JSON precision.");
  }
  return {
    id: listing.id,
    version: listing.version,
    status: listing.status,
    intent: listing.mode,
    title: { en: listing.titleEn, bn: listing.titleBn },
    description: { en: listing.descriptionEn, bn: listing.descriptionBn },
    category: {
      id: listing.category.id,
      slug: listing.category.slug,
      label: { en: listing.categoryVersion.labelEn, bn: listing.categoryVersion.labelBn },
      versionId: listing.categoryVersionId,
      attributeSchema: schema,
    },
    price:
      priceAmount === null || listing.pricePeriod === null
        ? null
        : { amountMinor: priceAmount, currency: "BDT", period: listing.pricePeriod },
    publicLocation:
      listing.publicLocationId === null
        ? null
        : {
            id: listing.publicLocationId,
            label: { en: listing.publicLocationEn, bn: listing.publicLocationBn },
            approximate: true,
          },
    publicAttributes: attributes,
    sellerType: listing.sellerType,
    owner: listing.ownerUserId
      ? { type: "INDIVIDUAL", id: listing.ownerUserId }
      : listing.ownerOrganizationId
        ? { type: "ORGANIZATION", id: listing.ownerOrganizationId }
        : (() => {
            throw new Error("A user-created listing has no owner context.");
          })(),
    imagePath: listing.imagePath,
    mediaNotice: {
      en: "Media submission is not included in this implementation slice.",
      bn: "এই বাস্তবায়ন ধাপে মিডিয়া জমা অন্তর্ভুক্ত নয়।",
    },
    updatedAt: listing.updatedAt.toISOString(),
    testDataLabel: "Demonstration data",
  };
}

function snapshot(listing: DraftRecord): Prisma.InputJsonValue {
  return json({
    listingId: listing.id,
    version: listing.version,
    status: listing.status,
    intent: listing.mode,
    title: { en: listing.titleEn, bn: listing.titleBn },
    description: { en: listing.descriptionEn, bn: listing.descriptionBn },
    categoryId: listing.categoryId,
    categoryVersionId: listing.categoryVersionId,
    categorySchemaVersion: listing.categoryVersion.version,
    price: {
      amountMinor: listing.priceAmountMinor?.toString() ?? null,
      currency: listing.currency,
      period: listing.pricePeriod,
    },
    publicLocation: listing.publicLocationId
      ? {
          id: listing.publicLocationId,
          label: { en: listing.publicLocationEn, bn: listing.publicLocationBn },
        }
      : null,
    publicAttributes: listing.publicAttributes,
    sellerType: listing.sellerType,
    owner: listing.ownerUserId
      ? { type: "INDIVIDUAL", id: listing.ownerUserId }
      : { type: "ORGANIZATION", id: listing.ownerOrganizationId },
    imagePath: listing.imagePath,
  });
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
    key: string,
    hash: string,
    response: ListingDraftDto,
  ): Promise<ListingDraftDto> {
    try {
      await this.prisma.idempotencyRecord.create({
        data: {
          id: randomUUID(),
          userId,
          command: "SUBMIT_LISTING",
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
            command: "SUBMIT_LISTING",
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
      await this.findAccessible(userId, existing.listingId);
      return existing.responseBody as unknown as ListingDraftDto;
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
      return existing.responseBody as unknown as ListingDraftDto;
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
        const dto = mapDraft(listing);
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
          return raced.responseBody as unknown as ListingDraftDto;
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
      where: { id: listingId, origin: "USER_CREATED", status: { in: ["DRAFT", "SUBMITTED"] } },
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

  async get(userId: string, listingId: string): Promise<ListingDraftDto> {
    return mapDraft(await this.findAccessible(userId, listingId));
  }

  async list(userId: string): Promise<{ items: ListingDraftDto[] }> {
    const listings = await this.prisma.listing.findMany({
      where: {
        origin: "USER_CREATED",
        status: { in: ["DRAFT", "SUBMITTED"] },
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
    if (current.status !== "DRAFT") {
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
          status: "DRAFT",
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
          kind: "DRAFT_SAVE",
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
          action: "LISTING_DRAFT_UPDATED",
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
    const hash = requestHash({ listingId, expectedVersion });
    const existingCommand = await this.prisma.idempotencyRecord.findUnique({
      where: {
        userId_command_idempotencyKey: { userId, command: "SUBMIT_LISTING", idempotencyKey: key },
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
      await this.findAccessible(userId, listingId);
      return existingCommand.responseBody as unknown as ListingDraftDto;
    }
    const current = await this.findAccessible(userId, listingId);
    if (current.status === "SUBMITTED") {
      return this.bindSubmissionResult(userId, listingId, key, hash, mapDraft(current));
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
          !current.publicLocationId ||
          !(await this.lockActiveReference(transaction, "LocationNode", current.publicLocationId))
        ) {
          return { kind: "LOCATION_INACTIVE" as const };
        }
        const result = await transaction.listing.updateMany({
          where: {
            id: listingId,
            status: "DRAFT",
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
        const dto = mapDraft(listing);
        await transaction.listingVersion.create({
          data: {
            id: randomUUID(),
            listingId,
            version: listing.version,
            kind: "SUBMISSION",
            categoryVersionId: listing.categoryVersionId,
            snapshot: snapshot(listing),
            createdByUserId: userId,
          },
        });
        await transaction.outboxEvent.create({
          data: {
            id: randomUUID(),
            aggregateType: "LISTING",
            aggregateId: listingId,
            eventType: "LISTING_SUBMITTED",
            payload: { listingId, listingVersion: listing.version, status: "SUBMITTED" },
            listingId,
          },
        });
        await transaction.auditEvent.create({
          data: {
            id: randomUUID(),
            actorType: "USER",
            actorId: userId,
            action: "LISTING_SUBMITTED",
            objectType: "LISTING",
            objectId: listingId,
            purpose: "SELLER_POSTING",
            outcome: "SUCCEEDED",
            metadata: { version: listing.version },
          },
        });
        await transaction.idempotencyRecord.create({
          data: {
            id: randomUUID(),
            userId,
            command: "SUBMIT_LISTING",
            idempotencyKey: key,
            requestHash: hash,
            responseStatus: 200,
            responseBody: json(dto),
            listingId,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
          },
        });
        return { kind: "SUBMITTED" as const, listing };
      })
      .catch(async (error: unknown) => {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
          throw error;
        }
        const raced = await this.prisma.idempotencyRecord.findUnique({
          where: {
            userId_command_idempotencyKey: {
              userId,
              command: "SUBMIT_LISTING",
              idempotencyKey: key,
            },
          },
        });
        if (!raced) throw error;
        if (raced.requestHash !== hash) return { kind: "IDEMPOTENCY_CONFLICT" as const };
        if (!raced.listingId) return { kind: "NOT_FOUND" as const };
        await this.findAccessible(userId, raced.listingId);
        return {
          kind: "REPLAY" as const,
          response: raced.responseBody as unknown as ListingDraftDto,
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
        return this.bindSubmissionResult(userId, listingId, key, hash, mapDraft(latest));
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
