import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { Prisma, type RequirementState } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";

import type {
  MatchingRequirementDto,
  MatchingRequirementPageDto,
  RequirementDto,
  RequirementPageDto,
} from "@kroybikroy/contracts";
import { parseEnvironment } from "@kroybikroy/config";
import {
  InteractionRuleError,
  assertRequirementTransition,
  validateRequirement,
} from "@kroybikroy/domain";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";
import { decodePrivateCursor, encodePrivateCursor } from "../interactions/private-cursor.js";
import { currentPublicInteractionDocument } from "../interactions/public-interaction-context.js";

const requirementInclude = Prisma.validator<Prisma.RequirementPostInclude>()({
  categoryVersion: { select: { labelEn: true, labelBn: true } },
  location: { select: { canonicalNameEn: true, canonicalNameBn: true } },
});
type LoadedRequirement = Prisma.RequirementPostGetPayload<{ include: typeof requirementInclude }>;

function fail(
  status: HttpStatus,
  code: string,
  messageKey: string,
  currentVersion?: number,
): never {
  throw new PublicApiException(status, {
    code,
    messageKey,
    retryable: status === HttpStatus.INTERNAL_SERVER_ERROR,
    ...(currentVersion === undefined ? {} : { currentVersion }),
  });
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return fail(
      HttpStatus.BAD_REQUEST,
      "requirement.input_invalid",
      "errors.requirement.inputInvalid",
    );
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, maximum: number, optional = false): string {
  if ((value === null || value === undefined) && optional) return "";
  if (typeof value !== "string" || value.trim().length > maximum || (!optional && !value.trim())) {
    return fail(
      HttpStatus.BAD_REQUEST,
      "requirement.input_invalid",
      "errors.requirement.inputInvalid",
    );
  }
  return value.trim();
}

function money(value: unknown): bigint {
  if (typeof value !== "string" || !/^\d{1,18}$/u.test(value)) {
    return fail(
      HttpStatus.BAD_REQUEST,
      "requirement.budget_invalid",
      "errors.requirement.budgetInvalid",
    );
  }
  return BigInt(value);
}

function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function hash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

@Injectable()
export class RequirementsService {
  private readonly cursorSecret = parseEnvironment(process.env).interactionCursorSecret;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private notFound(): never {
    return fail(HttpStatus.NOT_FOUND, "requirement.not_found", "errors.requirement.notFound");
  }

  private key(value: string | undefined): string {
    if (!value || value.length < 8 || value.length > 128) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "idempotency.key_required",
        "errors.idempotency.keyRequired",
      );
    }
    return value;
  }

  private map(requirement: LoadedRequirement): RequirementDto {
    const actions: string[] = [];
    if (requirement.state === "DRAFT") actions.push("EDIT", "ACTIVATE", "DELETE");
    if (requirement.state === "ACTIVE") actions.push("PAUSE", "CLOSE");
    if (requirement.state === "PAUSED") actions.push("EDIT", "ACTIVATE", "CLOSE");
    return {
      id: requirement.id,
      categoryId: requirement.categoryId,
      categoryVersionId: requirement.categoryVersionId,
      locationId: requirement.locationId,
      locationLabelEn: requirement.location.canonicalNameEn,
      locationLabelBn: requirement.location.canonicalNameBn,
      includeDescendantLocations: requirement.includeDescendantLocations,
      budgetMinimumMinor: requirement.budgetMinimumMinor.toString(),
      budgetMaximumMinor: requirement.budgetMaximumMinor.toString(),
      currency: requirement.currency,
      pricePeriod: requirement.pricePeriod,
      descriptionEn: requirement.descriptionEn,
      descriptionBn: requirement.descriptionBn,
      expiresAt: requirement.expiresAt.toISOString(),
      visibility: requirement.visibility,
      state: requirement.state,
      version: requirement.version,
      createdAt: requirement.createdAt.toISOString(),
      updatedAt: requirement.updatedAt.toISOString(),
      permittedActions: actions,
      testDataLabel: "Demonstration data",
    };
  }

  private matchingMap(requirement: LoadedRequirement): MatchingRequirementDto {
    return {
      id: requirement.id,
      categoryId: requirement.categoryId,
      categoryLabelEn: requirement.categoryVersion.labelEn,
      categoryLabelBn: requirement.categoryVersion.labelBn,
      locationId: requirement.locationId,
      locationLabelEn: requirement.location.canonicalNameEn,
      locationLabelBn: requirement.location.canonicalNameBn,
      includeDescendantLocations: requirement.includeDescendantLocations,
      budgetMinimumMinor: requirement.budgetMinimumMinor.toString(),
      budgetMaximumMinor: requirement.budgetMaximumMinor.toString(),
      currency: requirement.currency,
      pricePeriod: requirement.pricePeriod,
      descriptionEn: requirement.descriptionEn,
      descriptionBn: requirement.descriptionBn,
      expiresAt: requirement.expiresAt.toISOString(),
      testDataLabel: "Demonstration data",
    };
  }

  private parseCreate(rawBody: unknown) {
    const body = object(rawBody);
    const allowed = [
      "categoryId",
      "locationId",
      "includeDescendantLocations",
      "budgetMinimumMinor",
      "budgetMaximumMinor",
      "currency",
      "pricePeriod",
      "descriptionEn",
      "descriptionBn",
      "expiresAt",
      "visibility",
    ];
    if (Object.keys(body).some((key) => !allowed.includes(key))) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "requirement.input_invalid",
        "errors.requirement.inputInvalid",
      );
    }
    if (
      typeof body.includeDescendantLocations !== "boolean" ||
      body.currency !== "BDT" ||
      (body.pricePeriod !== null &&
        !["FIXED", "DAY", "MONTH"].includes(body.pricePeriod as string)) ||
      (body.visibility !== undefined &&
        !["PRIVATE", "MATCHING_SELLERS"].includes(body.visibility as string))
    ) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "requirement.input_invalid",
        "errors.requirement.inputInvalid",
      );
    }
    const categoryId = text(body.categoryId, 200);
    const locationId = text(body.locationId, 200);
    const validationInput = {
      budgetMinimumMinor: money(body.budgetMinimumMinor),
      budgetMaximumMinor: money(body.budgetMaximumMinor),
      descriptionEn: text(body.descriptionEn, 2_000, true),
      descriptionBn: text(body.descriptionBn, 2_000, true),
      expiresAt: body.expiresAt as string,
      visibility: body.visibility as "PRIVATE" | "MATCHING_SELLERS" | undefined,
    };
    try {
      const validated = validateRequirement(validationInput);
      return {
        categoryId,
        locationId,
        includeDescendantLocations: body.includeDescendantLocations,
        currency: "BDT",
        pricePeriod: body.pricePeriod as "FIXED" | "DAY" | "MONTH" | null,
        ...validated,
      };
    } catch (error) {
      if (error instanceof InteractionRuleError) {
        return fail(HttpStatus.BAD_REQUEST, error.code, `errors.${error.code}`);
      }
      throw error;
    }
  }

  private parseStored(value: Prisma.JsonValue): RequirementDto {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Stored requirement response is invalid.");
    }
    return value as unknown as RequirementDto;
  }

  async create(
    userId: string,
    keyValue: string | undefined,
    rawBody: unknown,
  ): Promise<RequirementDto> {
    const key = this.key(keyValue);
    const input = this.parseCreate(rawBody);
    const requestHash = hash({
      ...input,
      budgetMinimumMinor: input.budgetMinimumMinor.toString(),
      budgetMaximumMinor: input.budgetMaximumMinor.toString(),
    });
    const command = "CREATE_REQUIREMENT";
    return this.prisma.$transaction(async (transaction) => {
      const existing = await transaction.idempotencyRecord.findUnique({
        where: { userId_command_idempotencyKey: { userId, command, idempotencyKey: key } },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          return fail(
            HttpStatus.CONFLICT,
            "idempotency.payload_conflict",
            "errors.idempotency.payloadConflict",
          );
        }
        return this.parseStored(existing.responseBody);
      }
      const category = await transaction.category.findFirst({
        where: { id: input.categoryId, active: true, retiredAt: null },
        include: {
          versions: { where: { active: true }, orderBy: { version: "desc" }, take: 1 },
        },
      });
      const location = await transaction.locationNode.findFirst({
        where: { id: input.locationId, active: true, retiredAt: null },
      });
      const categoryVersion = category?.versions[0];
      if (!categoryVersion || !location) {
        return fail(
          HttpStatus.BAD_REQUEST,
          "requirement.context_invalid",
          "errors.requirement.contextInvalid",
        );
      }
      const id = randomUUID();
      const created = await transaction.requirementPost.create({
        data: {
          id,
          ownerUserId: userId,
          categoryId: input.categoryId,
          categoryVersionId: categoryVersion.id,
          locationId: input.locationId,
          includeDescendantLocations: input.includeDescendantLocations,
          budgetMinimumMinor: input.budgetMinimumMinor,
          budgetMaximumMinor: input.budgetMaximumMinor,
          currency: input.currency,
          pricePeriod: input.pricePeriod,
          descriptionEn: input.descriptionEn,
          descriptionBn: input.descriptionBn,
          expiresAt: input.expiresAt,
          visibility: input.visibility,
        },
        include: requirementInclude,
      });
      await transaction.auditEvent.create({
        data: {
          id: randomUUID(),
          actorType: "USER",
          actorId: userId,
          action: "REQUIREMENT_CREATED",
          objectType: "REQUIREMENT",
          objectId: id,
          purpose: "MARKETPLACE_INTERACTION",
          outcome: "SUCCEEDED",
          metadata: {
            categoryId: input.categoryId,
            locationId: input.locationId,
            visibility: input.visibility,
          },
        },
      });
      const dto = this.map(created);
      await transaction.idempotencyRecord.create({
        data: {
          id: randomUUID(),
          userId,
          command,
          idempotencyKey: key,
          requestHash,
          responseStatus: 201,
          responseBody: json(dto),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
        },
      });
      return dto;
    });
  }

  async list(userId: string): Promise<RequirementPageDto> {
    const items = await this.prisma.requirementPost.findMany({
      where: { ownerUserId: userId },
      include: requirementInclude,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 100,
    });
    return { items: items.map((item) => this.map(item)), testDataLabel: "Demonstration data" };
  }

  async detail(userId: string, id: string): Promise<RequirementDto> {
    const requirement = await this.prisma.requirementPost.findFirst({
      where: { id, ownerUserId: userId },
      include: requirementInclude,
    });
    if (!requirement) return this.notFound();
    return this.map(requirement);
  }

  async update(userId: string, id: string, rawBody: unknown): Promise<RequirementDto> {
    const body = object(rawBody);
    if (!Number.isInteger(body.expectedVersion)) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "requirement.version_invalid",
        "errors.requirement.versionInvalid",
      );
    }
    const current = await this.prisma.requirementPost.findFirst({
      where: { id, ownerUserId: userId },
      include: requirementInclude,
    });
    if (!current) return this.notFound();
    if (!["DRAFT", "PAUSED"].includes(current.state)) {
      return fail(
        HttpStatus.CONFLICT,
        "requirement.edit_denied",
        "errors.requirement.editDenied",
        current.version,
      );
    }
    if (current.version !== body.expectedVersion) {
      return fail(
        HttpStatus.CONFLICT,
        "requirement.version_conflict",
        "errors.requirement.versionConflict",
        current.version,
      );
    }
    const input = this.parseCreate({
      categoryId: body.categoryId ?? current.categoryId,
      locationId: body.locationId ?? current.locationId,
      includeDescendantLocations:
        body.includeDescendantLocations ?? current.includeDescendantLocations,
      budgetMinimumMinor: body.budgetMinimumMinor ?? current.budgetMinimumMinor.toString(),
      budgetMaximumMinor: body.budgetMaximumMinor ?? current.budgetMaximumMinor.toString(),
      currency: body.currency ?? current.currency,
      pricePeriod: body.pricePeriod === undefined ? current.pricePeriod : body.pricePeriod,
      descriptionEn: body.descriptionEn ?? current.descriptionEn,
      descriptionBn: body.descriptionBn ?? current.descriptionBn,
      expiresAt: body.expiresAt ?? current.expiresAt.toISOString(),
      visibility: body.visibility ?? current.visibility,
    });
    if (input.categoryId !== current.categoryId) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "requirement.category_locked",
        "errors.requirement.categoryLocked",
      );
    }
    const location = await this.prisma.locationNode.findFirst({
      where: { id: input.locationId, active: true, retiredAt: null },
    });
    if (!location)
      return fail(
        HttpStatus.BAD_REQUEST,
        "requirement.context_invalid",
        "errors.requirement.contextInvalid",
      );
    const write = await this.prisma.requirementPost.updateMany({
      where: {
        id,
        ownerUserId: userId,
        version: body.expectedVersion as number,
        state: { in: ["DRAFT", "PAUSED"] },
      },
      data: {
        locationId: input.locationId,
        includeDescendantLocations: input.includeDescendantLocations,
        budgetMinimumMinor: input.budgetMinimumMinor,
        budgetMaximumMinor: input.budgetMaximumMinor,
        currency: input.currency,
        pricePeriod: input.pricePeriod,
        descriptionEn: input.descriptionEn,
        descriptionBn: input.descriptionBn,
        expiresAt: input.expiresAt,
        visibility: input.visibility,
        version: { increment: 1 },
      },
    });
    if (write.count !== 1) {
      const latest = await this.prisma.requirementPost.findFirst({
        where: { id, ownerUserId: userId },
        select: { version: true },
      });
      if (!latest) return this.notFound();
      return fail(
        HttpStatus.CONFLICT,
        "requirement.version_conflict",
        "errors.requirement.versionConflict",
        latest.version,
      );
    }
    const updated = await this.prisma.requirementPost.findFirst({
      where: { id, ownerUserId: userId },
      include: requirementInclude,
    });
    if (!updated) return this.notFound();
    return this.map(updated);
  }

  async transition(
    userId: string,
    id: string,
    keyValue: string | undefined,
    rawBody: unknown,
    action: "ACTIVATE" | "PAUSE" | "CLOSE",
  ): Promise<RequirementDto> {
    const key = this.key(keyValue);
    const body = object(rawBody);
    if (
      Object.keys(body).some((field) => field !== "expectedVersion") ||
      !Number.isInteger(body.expectedVersion)
    ) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "requirement.version_invalid",
        "errors.requirement.versionInvalid",
      );
    }
    const expectedVersion = body.expectedVersion as number;
    const command = `${action}_REQUIREMENT:${id}`;
    const requestHash = hash({ expectedVersion });
    return this.prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw(
        Prisma.sql`SELECT "id" FROM "RequirementPost" WHERE "id" = ${id} FOR UPDATE`,
      );
      const current = await transaction.requirementPost.findFirst({
        where: { id, ownerUserId: userId },
        include: requirementInclude,
      });
      if (!current) return this.notFound();
      const existing = await transaction.idempotencyRecord.findUnique({
        where: { userId_command_idempotencyKey: { userId, command, idempotencyKey: key } },
      });
      if (existing) {
        if (existing.requestHash !== requestHash)
          return fail(
            HttpStatus.CONFLICT,
            "idempotency.payload_conflict",
            "errors.idempotency.payloadConflict",
          );
        return this.parseStored(existing.responseBody);
      }
      if (current.version !== expectedVersion) {
        return fail(
          HttpStatus.CONFLICT,
          "requirement.version_conflict",
          "errors.requirement.versionConflict",
          current.version,
        );
      }
      const nextState: RequirementState =
        action === "ACTIVATE" ? "ACTIVE" : action === "PAUSE" ? "PAUSED" : "CLOSED";
      try {
        assertRequirementTransition(current.state, nextState);
      } catch (error) {
        if (error instanceof InteractionRuleError)
          return fail(HttpStatus.CONFLICT, error.code, `errors.${error.code}`, current.version);
        throw error;
      }
      if (nextState === "ACTIVE" && current.expiresAt <= new Date()) {
        return fail(
          HttpStatus.CONFLICT,
          "requirement.expired",
          "errors.requirement.expired",
          current.version,
        );
      }
      const nextVersion = current.version + 1;
      const updated = await transaction.requirementPost.update({
        where: { id },
        data: { state: nextState, version: nextVersion },
        include: requirementInclude,
      });
      const eventId = randomUUID();
      await transaction.auditEvent.create({
        data: {
          id: randomUUID(),
          actorType: "USER",
          actorId: userId,
          action: `REQUIREMENT_${action}`,
          objectType: "REQUIREMENT",
          objectId: id,
          purpose: "MARKETPLACE_INTERACTION",
          outcome: "SUCCEEDED",
          metadata: { previousState: current.state, nextState, version: nextVersion },
        },
      });
      await transaction.outboxEvent.create({
        data: {
          id: eventId,
          aggregateType: "REQUIREMENT",
          aggregateId: `${id}:${nextVersion}`,
          eventType: "requirement.state.changed.v1",
          payload: { requirementId: id, ownerUserId: userId, nextState, version: nextVersion },
        },
      });
      const dto = this.map(updated);
      await transaction.idempotencyRecord.create({
        data: {
          id: randomUUID(),
          userId,
          command,
          idempotencyKey: key,
          requestHash,
          responseStatus: 200,
          responseBody: json(dto),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
        },
      });
      return dto;
    });
  }

  async removeDraft(userId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      const current = await transaction.requirementPost.findFirst({
        where: { id, ownerUserId: userId },
      });
      if (!current) return this.notFound();
      if (current.state !== "DRAFT")
        return fail(
          HttpStatus.CONFLICT,
          "requirement.delete_denied",
          "errors.requirement.deleteDenied",
        );
      await transaction.requirementPost.delete({ where: { id } });
      await transaction.auditEvent.create({
        data: {
          id: randomUUID(),
          actorType: "USER",
          actorId: userId,
          action: "REQUIREMENT_DRAFT_DELETED",
          objectType: "REQUIREMENT",
          objectId: id,
          purpose: "MARKETPLACE_INTERACTION",
          outcome: "SUCCEEDED",
          metadata: {},
        },
      });
    });
  }

  async matching(
    userId: string,
    rawCursor: string | undefined,
    rawLimit: string | undefined,
  ): Promise<MatchingRequirementPageDto> {
    const memberships = await this.prisma.organizationMembership.findMany({
      where: { userId, status: "ACTIVE", role: { in: ["OWNER", "POSTER"] } },
      select: { organizationId: true },
    });
    const documents = await this.prisma.listingSearchDocument.findMany({
      where: {
        publicationState: "PUBLISHED",
        listing: {
          status: "PUBLISHED",
          OR: [
            { ownerUserId: userId },
            {
              ownerOrganizationId: { in: memberships.map(({ organizationId }) => organizationId) },
            },
            { seededSellerContext: { sellerUserId: userId } },
            {
              seededSellerContext: {
                sellerOrganizationId: {
                  in: memberships.map(({ organizationId }) => organizationId),
                },
              },
            },
          ],
        },
      },
      select: { listingId: true },
    });
    const inventory = [];
    for (const { listingId } of documents) {
      const document = await currentPublicInteractionDocument(this.prisma, listingId);
      if (document) inventory.push(document);
    }
    if (inventory.length === 0) {
      return { items: [], nextCursor: null, hasMore: false, testDataLabel: "Demonstration data" };
    }
    let boundary: { at: Date; id: string } | null = null;
    if (rawCursor) {
      try {
        const decoded = decodePrivateCursor(
          rawCursor,
          { kind: "matching-requirements", scope: userId },
          this.cursorSecret,
        );
        const at = new Date(decoded.at ?? "");
        if (!decoded.id || !Number.isFinite(at.getTime())) throw new Error("invalid");
        boundary = { at, id: decoded.id };
      } catch {
        return fail(HttpStatus.BAD_REQUEST, "cursor.invalid", "errors.cursor.invalid");
      }
    }
    const limit = Math.min(Math.max(Number(rawLimit) || 20, 1), 50);
    const matchClauses: Prisma.RequirementPostWhereInput[] = inventory.map((document) => ({
      categoryId: document.categoryId,
      OR: [
        { includeDescendantLocations: false, locationId: document.publicLocationId },
        { includeDescendantLocations: true, locationId: { in: document.canonicalLocationIds } },
      ],
    }));
    const requirements = await this.prisma.requirementPost.findMany({
      where: {
        state: "ACTIVE",
        visibility: "MATCHING_SELLERS",
        expiresAt: { gt: new Date() },
        OR: matchClauses,
        ...(boundary
          ? {
              AND: [
                {
                  OR: [
                    { updatedAt: { lt: boundary.at } },
                    { updatedAt: boundary.at, id: { lt: boundary.id } },
                  ],
                },
              ],
            }
          : {}),
      },
      include: requirementInclude,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: limit + 1,
    });
    const page = requirements.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((item) => this.matchingMap(item)),
      nextCursor:
        requirements.length > limit && last
          ? encodePrivateCursor(
              {
                kind: "matching-requirements",
                scope: userId,
                at: last.updatedAt.toISOString(),
                id: last.id,
              },
              this.cursorSecret,
            )
          : null,
      hasMore: requirements.length > limit,
      testDataLabel: "Demonstration data",
    };
  }
}
