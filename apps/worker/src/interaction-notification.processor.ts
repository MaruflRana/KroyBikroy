import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

import { WorkerDatabaseService } from "./worker-database.service.js";

interface WorkerDatabase {
  $transaction<T>(operation: (transaction: Prisma.TransactionClient) => Promise<T>): Promise<T>;
  requirementPost: Prisma.TransactionClient["requirementPost"];
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function sellerRecipients(
  transaction: Prisma.TransactionClient,
  request: { sellerUserId: string | null; sellerOrganizationId: string | null },
): Promise<string[]> {
  if (request.sellerUserId) return [request.sellerUserId];
  if (!request.sellerOrganizationId) return [];
  const members = await transaction.organizationMembership.findMany({
    where: {
      organizationId: request.sellerOrganizationId,
      status: "ACTIVE",
      role: { in: ["OWNER", "POSTER"] },
    },
    select: { userId: true },
  });
  return [...new Set(members.map(({ userId }) => userId))];
}

interface NotificationSpec {
  userId: string;
  eventType: string;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  metadata: Record<string, string>;
}

async function notificationSpecs(
  transaction: Prisma.TransactionClient,
  event: { id: string; eventType: string; payload: Prisma.JsonValue },
): Promise<NotificationSpec[]> {
  const payload = record(event.payload) ? event.payload : null;
  const requestId = payload?.requestId;
  if (event.eventType.startsWith("interaction.request.") && typeof requestId === "string") {
    const request = await transaction.interactionRequest.findUnique({
      where: { id: requestId },
      select: {
        requesterUserId: true,
        sellerUserId: true,
        sellerOrganizationId: true,
        requestType: true,
      },
    });
    if (!request) throw new Error("Notification request context is missing");
    const actorSide = payload?.actorSide;
    const recipients =
      event.eventType === "interaction.request.created.v1" || actorSide === "REQUESTER"
        ? await sellerRecipients(transaction, request)
        : [request.requesterUserId];
    const nextState = typeof payload?.nextState === "string" ? payload.nextState : "REQUESTED";
    return recipients.map((userId) => ({
      userId,
      eventType: event.eventType,
      titleEn:
        event.eventType === "interaction.request.created.v1"
          ? "New marketplace request"
          : "Request updated",
      titleBn:
        event.eventType === "interaction.request.created.v1"
          ? "নতুন মার্কেটপ্লেস অনুরোধ"
          : "অনুরোধ আপডেট হয়েছে",
      bodyEn:
        event.eventType === "interaction.request.created.v1"
          ? "A buyer sent a new request."
          : `The request is now ${nextState.toLocaleLowerCase("en")}.`,
      bodyBn:
        event.eventType === "interaction.request.created.v1"
          ? "একজন ক্রেতা নতুন অনুরোধ পাঠিয়েছেন।"
          : "অনুরোধের অবস্থা আপডেট হয়েছে।",
      metadata: { requestId, requestType: request.requestType, state: nextState },
    }));
  }
  if (event.eventType === "conversation.message.created.v1") {
    const messageId = payload?.messageId;
    if (typeof messageId !== "string") throw new Error("Message notification payload is invalid");
    const message = await transaction.conversationMessage.findUnique({
      where: { id: messageId },
      select: {
        id: true,
        conversationId: true,
        requestId: true,
        senderParty: { select: { partyType: true } },
        request: {
          select: { requesterUserId: true, sellerUserId: true, sellerOrganizationId: true },
        },
      },
    });
    if (!message) throw new Error("Message notification context is missing");
    const recipients =
      message.senderParty.partyType === "REQUESTER"
        ? await sellerRecipients(transaction, message.request)
        : [message.request.requesterUserId];
    return recipients.map((userId) => ({
      userId,
      eventType: event.eventType,
      titleEn: "New message",
      titleBn: "নতুন বার্তা",
      bodyEn: "You have a new marketplace message.",
      bodyBn: "আপনার একটি নতুন মার্কেটপ্লেস বার্তা আছে।",
      metadata: {
        messageId: message.id,
        conversationId: message.conversationId,
        requestId: message.requestId,
      },
    }));
  }
  if (event.eventType === "requirement.expired.v1") {
    const requirementId = payload?.requirementId;
    const ownerUserId = payload?.ownerUserId;
    if (typeof requirementId !== "string" || typeof ownerUserId !== "string") {
      throw new Error("Requirement notification payload is invalid");
    }
    return [
      {
        userId: ownerUserId,
        eventType: event.eventType,
        titleEn: "Requirement expired",
        titleBn: "চাহিদার মেয়াদ শেষ",
        bodyEn: "Your marketplace requirement has expired.",
        bodyBn: "আপনার মার্কেটপ্লেস চাহিদার মেয়াদ শেষ হয়েছে।",
        metadata: { requirementId, state: "EXPIRED" },
      },
    ];
  }
  if (event.eventType === "requirement.state.changed.v1") return [];
  throw new Error("Unsupported interaction event type");
}

export async function processInteractionOutboxEvent(
  database: WorkerDatabase,
  eventId: string,
  claimedAttemptCount: number,
): Promise<void> {
  await database.$transaction(async (transaction) => {
    const event = await transaction.outboxEvent.findUnique({ where: { id: eventId } });
    if (!event || event.status === "PROCESSED") return;
    if (event.status !== "PROCESSING" || event.attemptCount !== claimedAttemptCount) return;
    const specs = await notificationSpecs(transaction, event);
    for (const spec of specs) {
      const existing = await transaction.notificationIntent.findUnique({
        where: {
          sourceEventId_userId_channel: {
            sourceEventId: event.id,
            userId: spec.userId,
            channel: "IN_APP",
          },
        },
        select: { id: true },
      });
      if (existing) continue;
      const intentId = randomUUID();
      await transaction.notificationIntent.create({
        data: {
          id: intentId,
          sourceEventId: event.id,
          userId: spec.userId,
          channel: "IN_APP",
          state: "DELIVERED",
          metadata: spec.metadata,
        },
      });
      await transaction.notificationInboxItem.create({
        data: {
          id: randomUUID(),
          intentId,
          sourceEventId: event.id,
          userId: spec.userId,
          eventType: spec.eventType,
          titleEn: spec.titleEn,
          titleBn: spec.titleBn,
          bodyEn: spec.bodyEn,
          bodyBn: spec.bodyBn,
          metadata: spec.metadata,
        },
      });
      await transaction.notificationDeliveryAttempt.create({
        data: {
          id: randomUUID(),
          intentId,
          attemptNumber: 1,
          channel: "IN_APP",
          state: "SUCCEEDED",
        },
      });
      await transaction.auditEvent.create({
        data: {
          id: randomUUID(),
          actorType: "SYSTEM",
          action: "IN_APP_NOTIFICATION_DELIVERED",
          objectType: "NOTIFICATION_INTENT",
          objectId: intentId,
          purpose: "MARKETPLACE_NOTIFICATION",
          outcome: "SUCCEEDED",
          metadata: { sourceEventId: event.id, channel: "IN_APP", userId: spec.userId },
        },
      });
    }
    const completed = await transaction.outboxEvent.updateMany({
      where: { id: event.id, status: "PROCESSING", attemptCount: claimedAttemptCount },
      data: { status: "PROCESSED", processedAt: new Date(), lastError: null },
    });
    if (completed.count !== 1) throw new Error("Outbox processing lease was lost");
  });
}

export async function expireRequirements(
  database: WorkerDatabase,
  now = new Date(),
): Promise<number> {
  const candidates = await database.requirementPost.findMany({
    where: { state: "ACTIVE", expiresAt: { lte: now } },
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
    take: 50,
    select: { id: true },
  });
  let expired = 0;
  for (const candidate of candidates) {
    const changed = await database.$transaction(async (transaction) => {
      await transaction.$queryRaw(
        Prisma.sql`SELECT "id" FROM "RequirementPost" WHERE "id" = ${candidate.id} FOR UPDATE`,
      );
      const requirement = await transaction.requirementPost.findUnique({
        where: { id: candidate.id },
      });
      if (requirement?.state !== "ACTIVE" || requirement.expiresAt > now) return false;
      const version = requirement.version + 1;
      await transaction.requirementPost.update({
        where: { id: requirement.id },
        data: { state: "EXPIRED", version },
      });
      await transaction.auditEvent.create({
        data: {
          id: randomUUID(),
          actorType: "SYSTEM",
          action: "REQUIREMENT_EXPIRED",
          objectType: "REQUIREMENT",
          objectId: requirement.id,
          purpose: "MARKETPLACE_INTERACTION",
          outcome: "SUCCEEDED",
          metadata: { previousState: "ACTIVE", nextState: "EXPIRED", version },
        },
      });
      await transaction.outboxEvent.create({
        data: {
          id: randomUUID(),
          aggregateType: "REQUIREMENT",
          aggregateId: `${requirement.id}:${version}`,
          eventType: "requirement.expired.v1",
          payload: { requirementId: requirement.id, ownerUserId: requirement.ownerUserId, version },
        },
      });
      return true;
    });
    if (changed) expired += 1;
  }
  return expired;
}

@Injectable()
export class RequirementExpiryProcessor implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;

  constructor(@Inject(WorkerDatabaseService) private readonly database: WorkerDatabaseService) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void expireRequirements(this.database), 60_000);
    this.timer.unref();
    void expireRequirements(this.database);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
