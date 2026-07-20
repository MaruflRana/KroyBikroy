import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

import type { NotificationInboxItemDto, NotificationPageDto } from "@kroybikroy/contracts";
import { parseEnvironment } from "@kroybikroy/config";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";
import { decodePrivateCursor, encodePrivateCursor } from "../interactions/private-cursor.js";

function fail(status: HttpStatus, code: string, messageKey: string): never {
  throw new PublicApiException(status, {
    code,
    messageKey,
    retryable: status === HttpStatus.INTERNAL_SERVER_ERROR,
  });
}

function metadata(value: Prisma.JsonValue): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

@Injectable()
export class NotificationsService {
  private readonly cursorSecret = parseEnvironment(process.env).interactionCursorSecret;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private map(item: {
    id: string;
    eventType: string;
    titleEn: string;
    titleBn: string;
    bodyEn: string;
    bodyBn: string;
    metadata: Prisma.JsonValue;
    readAt: Date | null;
    createdAt: Date;
  }): NotificationInboxItemDto {
    return {
      id: item.id,
      eventType: item.eventType,
      titleEn: item.titleEn,
      titleBn: item.titleBn,
      bodyEn: item.bodyEn,
      bodyBn: item.bodyBn,
      metadata: metadata(item.metadata),
      readAt: item.readAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
      testDataLabel: "Demonstration data",
    };
  }

  async list(
    userId: string,
    rawCursor: string | undefined,
    rawLimit: string | undefined,
  ): Promise<NotificationPageDto> {
    const limit = Math.min(Math.max(Number(rawLimit) || 20, 1), 50);
    let boundary: { at: Date; id: string } | null = null;
    if (rawCursor) {
      try {
        const decoded = decodePrivateCursor(
          rawCursor,
          { kind: "notifications", scope: userId },
          this.cursorSecret,
        );
        const at = new Date(decoded.at ?? "");
        if (!decoded.id || !Number.isFinite(at.getTime())) throw new Error("invalid");
        boundary = { at, id: decoded.id };
      } catch {
        return fail(HttpStatus.BAD_REQUEST, "cursor.invalid", "errors.cursor.invalid");
      }
    }
    const rows = await this.prisma.notificationInboxItem.findMany({
      where: {
        userId,
        ...(boundary
          ? {
              OR: [
                { createdAt: { lt: boundary.at } },
                { createdAt: boundary.at, id: { lt: boundary.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((item) => this.map(item)),
      nextCursor:
        rows.length > limit && last
          ? encodePrivateCursor(
              {
                kind: "notifications",
                scope: userId,
                at: last.createdAt.toISOString(),
                id: last.id,
              },
              this.cursorSecret,
            )
          : null,
      hasMore: rows.length > limit,
      unreadCount: await this.prisma.notificationInboxItem.count({
        where: { userId, readAt: null },
      }),
      testDataLabel: "Demonstration data",
    };
  }

  async read(userId: string, id: string): Promise<NotificationInboxItemDto> {
    const item = await this.prisma.notificationInboxItem.findFirst({ where: { id, userId } });
    if (!item)
      return fail(HttpStatus.NOT_FOUND, "notification.not_found", "errors.notification.notFound");
    const updated = item.readAt
      ? item
      : await this.prisma.notificationInboxItem.update({
          where: { id },
          data: { readAt: new Date() },
        });
    return this.map(updated);
  }

  async readAll(userId: string): Promise<{ unreadCount: 0 }> {
    await this.prisma.notificationInboxItem.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { unreadCount: 0 };
  }
}
