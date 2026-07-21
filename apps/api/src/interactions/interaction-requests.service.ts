import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { Prisma, type InteractionRequestState } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";

import { parseEnvironment } from "@kroybikroy/config";
import type {
  InteractionRequestDto,
  InteractionRequestPageDto,
  InteractionRequestType,
  SellerLeadPageDto,
} from "@kroybikroy/contracts";
import {
  InteractionRuleError,
  assertInteractionRequestTransition,
  requesterPermittedRequestActions,
  sellerPermittedRequestActions,
  validateRequestedTime,
} from "@kroybikroy/domain";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";
import {
  currentPublicInteractionDocument,
  sellerContextFromPublicDocument,
} from "./public-interaction-context.js";
import { decodePrivateCursor, encodePrivateCursor } from "./private-cursor.js";

const requestInclude = Prisma.validator<Prisma.InteractionRequestInclude>()({
  requesterUser: { select: { displayName: true } },
  conversation: { select: { id: true, lastActivityAt: true } },
  transitions: { orderBy: { transitionSequence: "asc" } },
});
type LoadedRequest = Prisma.InteractionRequestGetPayload<{ include: typeof requestInclude }>;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new PublicApiException(HttpStatus.BAD_REQUEST, {
      code: "interaction.input_invalid",
      messageKey: "errors.interaction.inputInvalid",
      retryable: false,
    });
  }
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, allowed: readonly string[]): void {
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new PublicApiException(HttpStatus.BAD_REQUEST, {
      code: "interaction.input_invalid",
      messageKey: "errors.interaction.inputInvalid",
      retryable: false,
    });
  }
}

function text(value: unknown, maximum: number, optional?: false): string;
function text(value: unknown, maximum: number, optional: true): string | null;
function text(value: unknown, maximum: number, optional = false): string | null {
  if ((value === undefined || value === null) && optional) return null;
  if (typeof value !== "string") {
    throw new PublicApiException(HttpStatus.BAD_REQUEST, {
      code: "interaction.input_invalid",
      messageKey: "errors.interaction.inputInvalid",
      retryable: false,
    });
  }
  const normalized = value.trim();
  if ((!normalized && !optional) || normalized.length > maximum) {
    throw new PublicApiException(HttpStatus.BAD_REQUEST, {
      code: "interaction.input_invalid",
      messageKey: "errors.interaction.inputInvalid",
      retryable: false,
    });
  }
  return normalized || null;
}

function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function hash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function ruleError(error: unknown): never {
  if (error instanceof InteractionRuleError) {
    throw new PublicApiException(HttpStatus.BAD_REQUEST, {
      code: error.code,
      messageKey: `errors.${error.code}`,
      retryable: false,
    });
  }
  throw error;
}

@Injectable()
export class InteractionRequestsService {
  private readonly cursorSecret = parseEnvironment(process.env).interactionCursorSecret;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private notFound(): never {
    throw new PublicApiException(HttpStatus.NOT_FOUND, {
      code: "interaction.request_not_found",
      messageKey: "errors.interaction.requestNotFound",
      retryable: false,
    });
  }

  private key(value: string | undefined): string {
    if (!value || value.length < 8 || value.length > 128) {
      throw new PublicApiException(HttpStatus.BAD_REQUEST, {
        code: "idempotency.key_required",
        messageKey: "errors.idempotency.keyRequired",
        retryable: false,
      });
    }
    return value;
  }

  private parseStored(value: Prisma.JsonValue): InteractionRequestDto {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Stored interaction response is invalid.");
    }
    return value as unknown as InteractionRequestDto;
  }

  private async actorSide(
    database: Prisma.TransactionClient | PrismaService,
    userId: string,
    request: Pick<LoadedRequest, "requesterUserId" | "sellerUserId" | "sellerOrganizationId">,
  ): Promise<{ side: "REQUESTER" | "SELLER"; organizationId: string | null }> {
    if (request.requesterUserId === userId) return { side: "REQUESTER", organizationId: null };
    if (request.sellerUserId === userId) return { side: "SELLER", organizationId: null };
    if (request.sellerOrganizationId) {
      const membership = await database.organizationMembership.findFirst({
        where: {
          userId,
          organizationId: request.sellerOrganizationId,
          status: "ACTIVE",
          role: { in: ["OWNER", "POSTER"] },
        },
        select: { id: true },
      });
      if (membership) return { side: "SELLER", organizationId: request.sellerOrganizationId };
    }
    return this.notFound();
  }

  private listingContext(value: Prisma.JsonValue): InteractionRequestDto["listing"] {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Interaction listing context is invalid.");
    }
    return value as unknown as InteractionRequestDto["listing"];
  }

  private map(request: LoadedRequest, side: "REQUESTER" | "SELLER"): InteractionRequestDto {
    if (!request.conversation) throw new Error("Interaction request is missing its conversation.");
    return {
      id: request.id,
      conversationId: request.conversation.id,
      requestType: request.requestType,
      state: request.state,
      version: request.version,
      note: request.note,
      requestedStartAt: request.requestedStartAt?.toISOString() ?? null,
      requestedEndAt: request.requestedEndAt?.toISOString() ?? null,
      proposedStartAt: request.proposedStartAt?.toISOString() ?? null,
      proposedEndAt: request.proposedEndAt?.toISOString() ?? null,
      requesterLabel: request.requesterUser.displayName ?? "Marketplace member",
      listing: this.listingContext(request.listingContext),
      transitions: request.transitions.map((transition) => ({
        id: transition.id,
        previousState: transition.previousState,
        nextState: transition.nextState,
        actorSide: transition.actorSide,
        occurredAt: transition.occurredAt.toISOString(),
        reasonCode: transition.reasonCode,
      })),
      permittedActions:
        side === "SELLER"
          ? sellerPermittedRequestActions(request.state)
          : requesterPermittedRequestActions(request.state),
      unreadMessageCount: 0,
      createdAt: request.createdAt.toISOString(),
      updatedAt: request.updatedAt.toISOString(),
      testDataLabel: "Demonstration data",
    };
  }

  private async load(database: Prisma.TransactionClient | PrismaService, id: string) {
    return database.interactionRequest.findUnique({ where: { id }, include: requestInclude });
  }

  async create(userId: string, keyValue: string | undefined, rawBody: unknown) {
    const key = this.key(keyValue);
    const body = object(rawBody);
    exactKeys(body, ["listingId", "requestType", "note", "requestedStartAt", "requestedEndAt"]);
    const listingId = text(body.listingId, 200);
    const requestType = text(body.requestType, 30) as InteractionRequestType;
    if (!(["CONTACT", "VISIT", "INSPECTION", "RENTAL"] as string[]).includes(requestType)) {
      throw new PublicApiException(HttpStatus.BAD_REQUEST, {
        code: "interaction.request_type_invalid",
        messageKey: "errors.interaction.requestTypeInvalid",
        retryable: false,
      });
    }
    const note = text(body.note, 2_000, true);
    let requestedTime: ReturnType<typeof validateRequestedTime>;
    try {
      requestedTime = validateRequestedTime(body.requestedStartAt, body.requestedEndAt);
    } catch (error) {
      return ruleError(error);
    }
    const requestHash = hash({ listingId, requestType, note, requestedTime });
    const command = "CREATE_INTERACTION_REQUEST";

    return this.prisma.$transaction(
      async (transaction) => {
        const existing = await transaction.idempotencyRecord.findUnique({
          where: { userId_command_idempotencyKey: { userId, command, idempotencyKey: key } },
        });
        if (existing) {
          if (existing.requestHash !== requestHash) {
            throw new PublicApiException(HttpStatus.CONFLICT, {
              code: "idempotency.payload_conflict",
              messageKey: "errors.idempotency.payloadConflict",
              retryable: false,
            });
          }
          return this.parseStored(existing.responseBody);
        }
        await transaction.$executeRaw(
          Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`request:${userId}`}))`,
        );
        const recent = await transaction.interactionRequest.count({
          where: {
            requesterUserId: userId,
            createdAt: { gt: new Date(Date.now() - 10 * 60 * 1_000) },
          },
        });
        if (recent >= 10) {
          throw new PublicApiException(HttpStatus.TOO_MANY_REQUESTS, {
            code: "interaction.rate_limited",
            messageKey: "errors.interaction.rateLimited",
            retryable: true,
          });
        }
        const document = await currentPublicInteractionDocument(transaction, listingId);
        if (!document) return this.notFound();
        const policy = document.categoryVersion.interactionPolicy;
        if (!policy?.active || !policy.allowedRequestTypes.includes(requestType)) {
          throw new PublicApiException(HttpStatus.BAD_REQUEST, {
            code: "interaction.request_type_unavailable",
            messageKey: "errors.interaction.requestTypeUnavailable",
            retryable: false,
          });
        }
        if (requestedTime && !policy.requestedTimeTypes.includes(requestType)) {
          throw new PublicApiException(HttpStatus.BAD_REQUEST, {
            code: "interaction.requested_time_unavailable",
            messageKey: "errors.interaction.requestedTimeUnavailable",
            retryable: false,
          });
        }
        const seller = sellerContextFromPublicDocument(document);
        if (!seller) return this.notFound();
        const membership = seller.sellerOrganizationId
          ? await transaction.organizationMembership.findFirst({
              where: {
                userId,
                organizationId: seller.sellerOrganizationId,
                status: "ACTIVE",
              },
              select: { id: true },
            })
          : null;
        if (seller.sellerUserId === userId || membership) {
          throw new PublicApiException(HttpStatus.CONFLICT, {
            code: "interaction.self_request_denied",
            messageKey: "errors.interaction.selfRequestDenied",
            retryable: false,
          });
        }
        const context: InteractionRequestDto["listing"] = {
          listingId: document.listingId,
          slug: document.slug,
          titleEn: document.titleEn,
          titleBn: document.titleBn,
          imagePath: document.imagePath,
          categoryId: document.categoryId,
          categoryVersionId: document.categoryVersionId,
          publicLocationId: document.publicLocationId,
          publicLocationEn: document.publicLocationEn,
          publicLocationBn: document.publicLocationBn,
          priceAmountMinor: document.priceAmountMinor.toString(),
          currency: document.currency,
          pricePeriod: document.pricePeriod,
          testDataLabel: "Demonstration data",
        };
        const requestId = randomUUID();
        const conversationId = randomUUID();
        await transaction.interactionRequest.create({
          data: {
            id: requestId,
            requesterUserId: userId,
            sellerUserId: seller.sellerUserId,
            sellerOrganizationId: seller.sellerOrganizationId,
            listingId,
            listingOrigin: document.listing.origin,
            listingVersion: document.listingVersion,
            approvedSubmissionVersionId: document.approvedSubmissionVersionId,
            publicationDecisionId: document.publicationDecisionId,
            publicationVersionId: document.publicationVersionId,
            publicProjectionVersion:
              document.listing.origin === "USER_CREATED" ? document.listingVersion : null,
            categoryId: document.categoryId,
            categoryVersionId: document.categoryVersionId,
            publicLocationId: document.publicLocationId,
            listingContext: json(context),
            requestType,
            note,
            requestedStartAt: requestedTime?.start ?? null,
            requestedEndAt: requestedTime?.end ?? null,
          },
        });
        await transaction.conversation.create({
          data: { id: conversationId, requestId },
        });
        await transaction.conversationParty.createMany({
          data: [
            {
              id: randomUUID(),
              conversationId,
              partyType: "REQUESTER",
              userId,
            },
            {
              id: randomUUID(),
              conversationId,
              partyType: "SELLER",
              userId: seller.sellerUserId,
              organizationId: seller.sellerOrganizationId,
            },
          ],
        });
        await transaction.interactionRequestTransition.create({
          data: {
            id: randomUUID(),
            requestId,
            transitionSequence: 1,
            actorUserId: userId,
            actorSide: "REQUESTER",
            previousState: null,
            nextState: "REQUESTED",
            safeMetadata: { requestType },
          },
        });
        await transaction.auditEvent.create({
          data: {
            id: randomUUID(),
            actorType: "USER",
            actorId: userId,
            action: "INTERACTION_REQUEST_CREATED",
            objectType: "INTERACTION_REQUEST",
            objectId: requestId,
            purpose: "MARKETPLACE_INTERACTION",
            outcome: "SUCCEEDED",
            metadata: { listingId, requestType, version: 1 },
          },
        });
        await transaction.outboxEvent.create({
          data: {
            id: randomUUID(),
            aggregateType: "INTERACTION_REQUEST",
            aggregateId: requestId,
            eventType: "interaction.request.created.v1",
            payload: { requestId, listingId, requestType },
            listingId,
          },
        });
        const loaded = await this.load(transaction, requestId);
        if (!loaded) throw new Error("Created interaction request is missing.");
        const dto = this.map(loaded, "REQUESTER");
        await transaction.idempotencyRecord.create({
          data: {
            id: randomUUID(),
            userId,
            command,
            idempotencyKey: key,
            requestHash,
            responseStatus: 201,
            responseBody: json(dto),
            listingId,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
          },
        });
        return dto;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async list(userId: string): Promise<InteractionRequestPageDto> {
    const requests = await this.prisma.interactionRequest.findMany({
      where: { requesterUserId: userId },
      include: requestInclude,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 100,
    });
    return {
      items: requests.map((item) => this.map(item, "REQUESTER")),
      nextCursor: null,
      hasMore: false,
      testDataLabel: "Demonstration data",
    };
  }

  async detail(userId: string, id: string): Promise<InteractionRequestDto> {
    const request = await this.load(this.prisma, id);
    if (!request) return this.notFound();
    const actor = await this.actorSide(this.prisma, userId, request);
    return this.map(request, actor.side);
  }

  private parseResponse(rawBody: unknown, requesterCancel = false) {
    const body = object(rawBody);
    exactKeys(body, [
      "action",
      "expectedVersion",
      "proposedStartAt",
      "proposedEndAt",
      "reasonCode",
    ]);
    const action = text(body.action, 20) as "ACCEPT" | "PROPOSE" | "DECLINE" | "CANCEL";
    if (!(requesterCancel ? ["CANCEL"] : ["ACCEPT", "PROPOSE", "DECLINE"]).includes(action)) {
      throw new PublicApiException(HttpStatus.BAD_REQUEST, {
        code: "interaction.response_invalid",
        messageKey: "errors.interaction.responseInvalid",
        retryable: false,
      });
    }
    if (!Number.isInteger(body.expectedVersion) || (body.expectedVersion as number) < 1) {
      throw new PublicApiException(HttpStatus.BAD_REQUEST, {
        code: "interaction.version_invalid",
        messageKey: "errors.interaction.versionInvalid",
        retryable: false,
      });
    }
    let proposedTime: ReturnType<typeof validateRequestedTime>;
    try {
      proposedTime = validateRequestedTime(body.proposedStartAt, body.proposedEndAt);
    } catch (error) {
      return ruleError(error);
    }
    if (action === "PROPOSE" && !proposedTime) {
      throw new PublicApiException(HttpStatus.BAD_REQUEST, {
        code: "interaction.proposal_time_required",
        messageKey: "errors.interaction.proposalTimeRequired",
        retryable: false,
      });
    }
    return {
      action,
      expectedVersion: body.expectedVersion as number,
      proposedTime,
      reasonCode: text(body.reasonCode, 80, true),
    };
  }

  async respond(
    userId: string,
    id: string,
    keyValue: string | undefined,
    rawBody: unknown,
    sellerEndpoint = false,
    requesterCancel = false,
  ) {
    const key = this.key(keyValue);
    return this.prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw(
        Prisma.sql`SELECT "id" FROM "InteractionRequest" WHERE "id" = ${id} FOR UPDATE`,
      );
      const request = await this.load(transaction, id);
      if (!request) return this.notFound();
      const actor = await this.actorSide(transaction, userId, request);
      if (sellerEndpoint && actor.side !== "SELLER") return this.notFound();
      if (requesterCancel && actor.side !== "REQUESTER") return this.notFound();
      const input = this.parseResponse(rawBody, requesterCancel);
      const command = requesterCancel
        ? `CANCEL_INTERACTION_REQUEST:${id}`
        : `RESPOND_INTERACTION_REQUEST:${id}:${actor.side}`;
      const requestHash = hash(input);
      const existing = await transaction.idempotencyRecord.findUnique({
        where: { userId_command_idempotencyKey: { userId, command, idempotencyKey: key } },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new PublicApiException(HttpStatus.CONFLICT, {
            code: "idempotency.payload_conflict",
            messageKey: "errors.idempotency.payloadConflict",
            retryable: false,
          });
        }
        return this.parseStored(existing.responseBody);
      }
      if (request.version !== input.expectedVersion) {
        throw new PublicApiException(HttpStatus.CONFLICT, {
          code: "interaction.version_conflict",
          messageKey: "errors.interaction.versionConflict",
          retryable: false,
          currentVersion: request.version,
        });
      }
      let nextState: InteractionRequestState;
      if (
        requesterCancel &&
        actor.side === "REQUESTER" &&
        (request.state === "REQUESTED" || request.state === "PROPOSED")
      ) {
        nextState = "CANCELLED";
      } else if (actor.side === "SELLER" && request.state === "REQUESTED") {
        nextState =
          input.action === "ACCEPT"
            ? "ACCEPTED"
            : input.action === "DECLINE"
              ? "DECLINED"
              : "PROPOSED";
      } else if (
        actor.side === "REQUESTER" &&
        request.state === "PROPOSED" &&
        input.action !== "PROPOSE"
      ) {
        nextState = input.action === "ACCEPT" ? "ACCEPTED" : "DECLINED";
      } else {
        throw new PublicApiException(HttpStatus.CONFLICT, {
          code: "interaction.response_not_permitted",
          messageKey: "errors.interaction.responseNotPermitted",
          retryable: false,
          currentVersion: request.version,
        });
      }
      try {
        assertInteractionRequestTransition(request.state, nextState);
      } catch (error) {
        return ruleError(error);
      }
      const nextVersion = request.version + 1;
      await transaction.interactionRequest.update({
        where: { id },
        data: {
          state: nextState,
          version: nextVersion,
          ...(input.action === "PROPOSE" && input.proposedTime
            ? {
                proposedStartAt: input.proposedTime.start,
                proposedEndAt: input.proposedTime.end,
              }
            : {}),
        },
      });
      await transaction.interactionRequestTransition.create({
        data: {
          id: randomUUID(),
          requestId: id,
          transitionSequence: request.transitions.length + 1,
          actorUserId: userId,
          actorOrganizationId: actor.organizationId,
          actorSide: actor.side,
          previousState: request.state,
          nextState,
          reasonCode: input.reasonCode,
          safeMetadata: { action: input.action, version: nextVersion },
        },
      });
      await transaction.auditEvent.create({
        data: {
          id: randomUUID(),
          actorType: "USER",
          actorId: userId,
          action: "INTERACTION_REQUEST_RESPONDED",
          objectType: "INTERACTION_REQUEST",
          objectId: id,
          purpose: "MARKETPLACE_INTERACTION",
          outcome: "SUCCEEDED",
          metadata: {
            actorSide: actor.side,
            previousState: request.state,
            nextState,
            version: nextVersion,
          },
        },
      });
      await transaction.outboxEvent.create({
        data: {
          id: randomUUID(),
          aggregateType: "INTERACTION_REQUEST",
          aggregateId: `${id}:${nextVersion}`,
          eventType: "interaction.request.transitioned.v1",
          payload: { requestId: id, actorSide: actor.side, nextState, version: nextVersion },
          listingId: request.listingId,
        },
      });
      const updated = await this.load(transaction, id);
      if (!updated) throw new Error("Updated interaction request is missing.");
      const dto = this.map(updated, actor.side);
      await transaction.idempotencyRecord.create({
        data: {
          id: randomUUID(),
          userId,
          command,
          idempotencyKey: key,
          requestHash,
          responseStatus: 200,
          responseBody: json(dto),
          listingId: request.listingId,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
        },
      });
      return dto;
    });
  }

  async cancel(userId: string, id: string, key: string | undefined, body: unknown) {
    const value = object(body);
    exactKeys(value, ["expectedVersion", "reasonCode"]);
    return this.respond(
      userId,
      id,
      key,
      { action: "CANCEL", expectedVersion: value.expectedVersion, reasonCode: value.reasonCode },
      false,
      true,
    );
  }

  async sellerDetail(userId: string, id: string): Promise<InteractionRequestDto> {
    const request = await this.load(this.prisma, id);
    if (!request) return this.notFound();
    const actor = await this.actorSide(this.prisma, userId, request);
    if (actor.side !== "SELLER") return this.notFound();
    return this.map(request, "SELLER");
  }

  async sellerLeads(
    userId: string,
    rawCursor: string | undefined,
    rawLimit: string | undefined,
  ): Promise<SellerLeadPageDto> {
    const memberships = await this.prisma.organizationMembership.findMany({
      where: { userId, status: "ACTIVE", role: { in: ["OWNER", "POSTER"] } },
      select: { organizationId: true },
    });
    const limit = Math.min(Math.max(Number(rawLimit) || 20, 1), 50);
    let boundary: { at: Date; id: string } | null = null;
    if (rawCursor) {
      try {
        const decoded = decodePrivateCursor(
          rawCursor,
          { kind: "seller-leads", scope: userId },
          this.cursorSecret,
        );
        const at = new Date(decoded.at ?? "");
        if (!decoded.id || !Number.isFinite(at.getTime())) throw new Error("invalid");
        boundary = { at, id: decoded.id };
      } catch {
        throw new PublicApiException(HttpStatus.BAD_REQUEST, {
          code: "cursor.invalid",
          messageKey: "errors.cursor.invalid",
          retryable: false,
        });
      }
    }
    const conversations = await this.prisma.conversation.findMany({
      where: {
        request: {
          OR: [
            { sellerUserId: userId },
            {
              sellerOrganizationId: {
                in: memberships.map(({ organizationId }) => organizationId),
              },
            },
          ],
        },
        ...(boundary
          ? {
              OR: [
                { lastActivityAt: { lt: boundary.at } },
                { lastActivityAt: boundary.at, id: { lt: boundary.id } },
              ],
            }
          : {}),
      },
      include: {
        request: { include: requestInclude },
        parties: { select: { id: true, partyType: true } },
      },
      orderBy: [{ lastActivityAt: "desc" }, { id: "desc" }],
      take: limit + 1,
    });
    const page = conversations.slice(0, limit);
    const items = await Promise.all(
      page.map(async (conversation) => {
        const sellerParty = conversation.parties.find(({ partyType }) => partyType === "SELLER");
        if (!sellerParty) throw new Error("Seller lead conversation party is missing.");
        const readState = await this.prisma.conversationReadState.findUnique({
          where: { conversationId_userId: { conversationId: conversation.id, userId } },
          select: { lastReadSequence: true },
        });
        const unreadMessageCount = await this.prisma.conversationMessage.count({
          where: {
            conversationId: conversation.id,
            senderPartyId: { not: sellerParty.id },
            sequence: { gt: readState?.lastReadSequence ?? 0n },
          },
        });
        return {
          ...this.map(conversation.request, "SELLER"),
          unreadMessageCount,
          lastActivityAt: conversation.lastActivityAt.toISOString(),
        };
      }),
    );
    const last = page.at(-1);
    return {
      items,
      nextCursor:
        conversations.length > limit && last
          ? encodePrivateCursor(
              {
                kind: "seller-leads",
                scope: userId,
                at: last.lastActivityAt.toISOString(),
                id: last.id,
              },
              this.cursorSecret,
            )
          : null,
      hasMore: conversations.length > limit,
      unreadCount: items.reduce((total, item) => total + item.unreadMessageCount, 0),
      testDataLabel: "Demonstration data",
    };
  }
}
