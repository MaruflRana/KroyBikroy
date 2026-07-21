import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";

import type {
  ConversationDetailDto,
  ConversationMessageDto,
  ConversationMessagePageDto,
  ConversationPageDto,
  ConversationSummaryDto,
  InteractionListingContextDto,
} from "@kroybikroy/contracts";
import { parseEnvironment } from "@kroybikroy/config";
import { InteractionRuleError, validateMessageBody } from "@kroybikroy/domain";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";
import { decodePrivateCursor, encodePrivateCursor } from "../interactions/private-cursor.js";

const conversationInclude = Prisma.validator<Prisma.ConversationInclude>()({
  request: {
    include: {
      requesterUser: { select: { displayName: true } },
      sellerUser: { select: { displayName: true } },
      sellerOrganization: { select: { name: true } },
    },
  },
  parties: true,
});
type LoadedConversation = Prisma.ConversationGetPayload<{ include: typeof conversationInclude }>;

function fail(status: HttpStatus, code: string, messageKey: string): never {
  throw new PublicApiException(status, {
    code,
    messageKey,
    retryable: status === HttpStatus.INTERNAL_SERVER_ERROR,
  });
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return fail(HttpStatus.BAD_REQUEST, "message.input_invalid", "errors.message.inputInvalid");
  }
  return value as Record<string, unknown>;
}

function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function hash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

@Injectable()
export class ConversationsService {
  private readonly cursorSecret = parseEnvironment(process.env).interactionCursorSecret;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private notFound(): never {
    return fail(HttpStatus.NOT_FOUND, "conversation.not_found", "errors.conversation.notFound");
  }

  private cursorError(): never {
    return fail(HttpStatus.BAD_REQUEST, "cursor.invalid", "errors.cursor.invalid");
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

  private listing(value: Prisma.JsonValue): InteractionListingContextDto {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Conversation listing context is invalid.");
    }
    return value as unknown as InteractionListingContextDto;
  }

  private async loadAuthorized(
    database: Prisma.TransactionClient | PrismaService,
    userId: string,
    conversationId: string,
  ): Promise<{
    conversation: LoadedConversation;
    side: "REQUESTER" | "SELLER";
    partyId: string;
  }> {
    const conversation = await database.conversation.findUnique({
      where: { id: conversationId },
      include: conversationInclude,
    });
    if (!conversation) return this.notFound();
    let side: "REQUESTER" | "SELLER";
    if (conversation.request.requesterUserId === userId) {
      side = "REQUESTER";
    } else if (conversation.request.sellerUserId === userId) {
      side = "SELLER";
    } else if (conversation.request.sellerOrganizationId) {
      const membership = await database.organizationMembership.findFirst({
        where: {
          userId,
          organizationId: conversation.request.sellerOrganizationId,
          status: "ACTIVE",
          role: { in: ["OWNER", "POSTER"] },
        },
        select: { id: true },
      });
      if (!membership) return this.notFound();
      side = "SELLER";
    } else {
      return this.notFound();
    }
    const party = conversation.parties.find(({ partyType }) => partyType === side);
    if (!party) throw new Error("Conversation party is missing.");
    return { conversation, side, partyId: party.id };
  }

  private counterpart(conversation: LoadedConversation, side: "REQUESTER" | "SELLER"): string {
    if (side === "SELLER") {
      return conversation.request.requesterUser.displayName ?? "Marketplace member";
    }
    return (
      conversation.request.sellerOrganization?.name ??
      conversation.request.sellerUser?.displayName ??
      "Marketplace seller"
    );
  }

  private async unread(
    database: Prisma.TransactionClient | PrismaService,
    conversation: LoadedConversation,
    userId: string,
    ownPartyId: string,
  ): Promise<number> {
    const state = await database.conversationReadState.findUnique({
      where: { conversationId_userId: { conversationId: conversation.id, userId } },
      select: { lastReadSequence: true },
    });
    return database.conversationMessage.count({
      where: {
        conversationId: conversation.id,
        senderPartyId: { not: ownPartyId },
        sequence: { gt: state?.lastReadSequence ?? 0n },
      },
    });
  }

  private async mappedSummary(
    database: Prisma.TransactionClient | PrismaService,
    conversation: LoadedConversation,
    userId: string,
    side: "REQUESTER" | "SELLER",
    partyId: string,
  ): Promise<ConversationSummaryDto> {
    return {
      id: conversation.id,
      requestId: conversation.requestId,
      requestType: conversation.request.requestType,
      requestState: conversation.request.state,
      listing: this.listing(conversation.request.listingContext),
      counterpartLabel: this.counterpart(conversation, side),
      lastActivityAt: conversation.lastActivityAt.toISOString(),
      unreadCount: await this.unread(database, conversation, userId, partyId),
      readOnly: ["DECLINED", "CANCELLED", "EXPIRED"].includes(conversation.request.state),
      testDataLabel: "Demonstration data",
    };
  }

  async list(
    userId: string,
    rawCursor: string | undefined,
    rawLimit: string | undefined,
  ): Promise<ConversationPageDto> {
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
          { kind: "conversations", scope: userId },
          this.cursorSecret,
        );
        const at = new Date(decoded.at ?? "");
        if (!decoded.id || !Number.isFinite(at.getTime())) this.cursorError();
        boundary = { at, id: decoded.id };
      } catch {
        this.cursorError();
      }
    }
    const conversations = await this.prisma.conversation.findMany({
      where: {
        request: {
          OR: [
            { requesterUserId: userId },
            { sellerUserId: userId },
            {
              sellerOrganizationId: { in: memberships.map(({ organizationId }) => organizationId) },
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
      include: conversationInclude,
      orderBy: [{ lastActivityAt: "desc" }, { id: "desc" }],
      take: limit + 1,
    });
    const page = conversations.slice(0, limit);
    const items: ConversationSummaryDto[] = [];
    for (const conversation of page) {
      const authorized = await this.loadAuthorized(this.prisma, userId, conversation.id);
      items.push(
        await this.mappedSummary(
          this.prisma,
          conversation,
          userId,
          authorized.side,
          authorized.partyId,
        ),
      );
    }
    const last = page.at(-1);
    return {
      items,
      nextCursor:
        conversations.length > limit && last
          ? encodePrivateCursor(
              {
                kind: "conversations",
                scope: userId,
                at: last.lastActivityAt.toISOString(),
                id: last.id,
              },
              this.cursorSecret,
            )
          : null,
      hasMore: conversations.length > limit,
      unreadCount: items.reduce((total, item) => total + item.unreadCount, 0),
      testDataLabel: "Demonstration data",
    };
  }

  async detail(userId: string, conversationId: string): Promise<ConversationDetailDto> {
    const loaded = await this.loadAuthorized(this.prisma, userId, conversationId);
    return {
      ...(await this.mappedSummary(
        this.prisma,
        loaded.conversation,
        userId,
        loaded.side,
        loaded.partyId,
      )),
      latestSequence: loaded.conversation.nextMessageSequence.toString(),
    };
  }

  async messages(
    userId: string,
    conversationId: string,
    rawCursor: string | undefined,
    rawLimit: string | undefined,
  ): Promise<ConversationMessagePageDto> {
    await this.loadAuthorized(this.prisma, userId, conversationId);
    const limit = Math.min(Math.max(Number(rawLimit) || 30, 1), 50);
    let before: bigint | null = null;
    if (rawCursor) {
      try {
        const decoded = decodePrivateCursor(
          rawCursor,
          { kind: "messages", scope: `${userId}:${conversationId}` },
          this.cursorSecret,
        );
        before = BigInt(decoded.before ?? "");
        if (before < 1n) this.cursorError();
      } catch {
        this.cursorError();
      }
    }
    const rows = await this.prisma.conversationMessage.findMany({
      where: { conversationId, ...(before ? { sequence: { lt: before } } : {}) },
      include: { senderParty: { select: { partyType: true } } },
      orderBy: [{ sequence: "desc" }, { id: "desc" }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const items = page.reverse().map((message) => this.mapMessage(message));
    const oldest = page.at(-1);
    return {
      items,
      nextCursor:
        rows.length > limit && oldest
          ? encodePrivateCursor(
              {
                kind: "messages",
                scope: `${userId}:${conversationId}`,
                before: oldest.sequence.toString(),
              },
              this.cursorSecret,
            )
          : null,
      hasMore: rows.length > limit,
    };
  }

  private mapMessage(message: {
    id: string;
    requestId: string;
    listingId: string;
    sequence: bigint;
    body: string;
    createdAt: Date;
    senderParty: { partyType: "REQUESTER" | "SELLER" };
  }): ConversationMessageDto {
    return {
      id: message.id,
      requestId: message.requestId,
      listingId: message.listingId,
      sequence: message.sequence.toString(),
      body: message.body,
      senderSide: message.senderParty.partyType,
      sentAt: message.createdAt.toISOString(),
    };
  }

  async send(
    userId: string,
    conversationId: string,
    keyValue: string | undefined,
    rawBody: unknown,
  ): Promise<ConversationMessageDto> {
    const key = this.key(keyValue);
    const input = object(rawBody);
    if (Object.keys(input).some((field) => field !== "body")) {
      return fail(HttpStatus.BAD_REQUEST, "message.input_invalid", "errors.message.inputInvalid");
    }
    let body: string;
    try {
      body = validateMessageBody(input.body);
    } catch (error) {
      if (error instanceof InteractionRuleError) {
        return fail(HttpStatus.BAD_REQUEST, error.code, `errors.${error.code}`);
      }
      throw error;
    }
    const command = `SEND_CONVERSATION_MESSAGE:${conversationId}`;
    const requestHash = hash({ body });
    return this.prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw(
        Prisma.sql`SELECT "id" FROM "Conversation" WHERE "id" = ${conversationId} FOR UPDATE`,
      );
      const loaded = await this.loadAuthorized(transaction, userId, conversationId);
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
        return existing.responseBody as unknown as ConversationMessageDto;
      }
      if (!["REQUESTED", "PROPOSED", "ACCEPTED"].includes(loaded.conversation.request.state)) {
        return fail(HttpStatus.CONFLICT, "conversation.read_only", "errors.conversation.readOnly");
      }
      await transaction.$executeRaw(
        Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`message:${userId}`}))`,
      );
      const recent = await transaction.conversationMessage.count({
        where: {
          senderUserId: userId,
          createdAt: { gt: new Date(Date.now() - 10 * 60 * 1_000) },
        },
      });
      if (recent >= 30) {
        return fail(
          HttpStatus.TOO_MANY_REQUESTS,
          "message.rate_limited",
          "errors.message.rateLimited",
        );
      }
      const sequence = loaded.conversation.nextMessageSequence + 1n;
      const messageId = randomUUID();
      const message = await transaction.conversationMessage.create({
        data: {
          id: messageId,
          conversationId,
          requestId: loaded.conversation.requestId,
          listingId: loaded.conversation.request.listingId,
          senderPartyId: loaded.partyId,
          senderUserId: userId,
          sequence,
          body,
        },
        include: { senderParty: { select: { partyType: true } } },
      });
      await transaction.conversation.update({
        where: { id: conversationId },
        data: { nextMessageSequence: sequence, lastActivityAt: message.createdAt },
      });
      await transaction.auditEvent.create({
        data: {
          id: randomUUID(),
          actorType: "USER",
          actorId: userId,
          action: "CONVERSATION_MESSAGE_CREATED",
          objectType: "CONVERSATION_MESSAGE",
          objectId: messageId,
          purpose: "MARKETPLACE_INTERACTION",
          outcome: "SUCCEEDED",
          metadata: {
            conversationId,
            requestId: loaded.conversation.requestId,
            sequence: sequence.toString(),
          },
        },
      });
      await transaction.outboxEvent.create({
        data: {
          id: randomUUID(),
          aggregateType: "CONVERSATION_MESSAGE",
          aggregateId: messageId,
          eventType: "conversation.message.created.v1",
          payload: {
            messageId,
            conversationId,
            requestId: loaded.conversation.requestId,
            senderSide: loaded.side,
          },
          listingId: loaded.conversation.request.listingId,
        },
      });
      const dto = this.mapMessage(message);
      await transaction.idempotencyRecord.create({
        data: {
          id: randomUUID(),
          userId,
          command,
          idempotencyKey: key,
          requestHash,
          responseStatus: 201,
          responseBody: json(dto),
          listingId: loaded.conversation.request.listingId,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
        },
      });
      return dto;
    });
  }

  async read(userId: string, conversationId: string, rawBody: unknown) {
    const input = object(rawBody);
    if (Object.keys(input).length > 0) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "conversation.read_invalid",
        "errors.conversation.readInvalid",
      );
    }
    const loaded = await this.loadAuthorized(this.prisma, userId, conversationId);
    const state = await this.prisma.conversationReadState.upsert({
      where: { conversationId_userId: { conversationId, userId } },
      create: {
        id: randomUUID(),
        conversationId,
        userId,
        lastReadSequence: loaded.conversation.nextMessageSequence,
      },
      update: {
        lastReadSequence: loaded.conversation.nextMessageSequence,
        readAt: new Date(),
      },
    });
    return { conversationId, lastReadSequence: state.lastReadSequence.toString(), unreadCount: 0 };
  }
}
