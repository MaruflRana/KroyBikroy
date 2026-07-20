import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { Prisma, type UserAccount } from "@prisma/client";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

import { parseEnvironment } from "@kroybikroy/config";
import { hashOtp, hashSessionToken, normalizeBangladeshPhone } from "@kroybikroy/domain";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";
import type { AuthContext } from "./auth.types.js";

const OTP_LIFETIME_MS = 5 * 60 * 1_000;
const OTP_RESEND_WINDOW_MS = 60 * 60 * 1_000;
const OTP_RESEND_LIMIT = 3;
const OTP_MAX_ATTEMPTS = 5;
const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1_000;

async function lockPhone(transaction: Prisma.TransactionClient, phoneE164: string): Promise<void> {
  await transaction.$executeRaw(
    Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${phoneE164}, 0))`,
  );
}

function apiError(status: HttpStatus, code: string, messageKey: string): never {
  throw new PublicApiException(status, { code, messageKey, retryable: false });
}

function accountDto(user: UserAccount) {
  return {
    id: user.id,
    displayName: user.displayName,
    preferredLocale: user.preferredLocale,
    accountPath: user.accountPath,
    onboardingComplete: user.onboardingCompletedAt !== null,
    selectedOrganizationId: user.selectedOrganizationId,
    testDataLabel: "Demonstration data" as const,
  };
}

@Injectable()
export class AuthService {
  private readonly environment = parseEnvironment(process.env);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async requestChallenge(rawPhone: unknown) {
    if (typeof rawPhone !== "string") {
      return apiError(HttpStatus.BAD_REQUEST, "auth.phone_invalid", "errors.auth.phoneInvalid");
    }
    let phoneE164: string;
    try {
      phoneE164 = normalizeBangladeshPhone(rawPhone);
    } catch {
      return apiError(HttpStatus.BAD_REQUEST, "auth.phone_invalid", "errors.auth.phoneInvalid");
    }
    if (
      this.environment.otpMode !== "acceptance" ||
      !this.environment.acceptanceOtpCode ||
      !this.environment.otpHashSecret
    ) {
      return apiError(
        HttpStatus.SERVICE_UNAVAILABLE,
        "auth.otp_delivery_unavailable",
        "errors.auth.otpDeliveryUnavailable",
      );
    }

    const id = randomUUID();
    const expiresAt = new Date(Date.now() + OTP_LIFETIME_MS);
    const codeHash = hashOtp(
      id,
      this.environment.acceptanceOtpCode,
      this.environment.otpHashSecret,
    );
    await this.prisma.$transaction(async (transaction) => {
      await lockPhone(transaction, phoneE164);
      const recentCount = await transaction.otpChallenge.count({
        where: { phoneE164, createdAt: { gte: new Date(Date.now() - OTP_RESEND_WINDOW_MS) } },
      });
      if (recentCount >= OTP_RESEND_LIMIT) {
        return apiError(
          HttpStatus.TOO_MANY_REQUESTS,
          "auth.otp_resend_limited",
          "errors.auth.otpResendLimited",
        );
      }
      await transaction.otpChallenge.create({
        data: { id, phoneE164, codeHash, expiresAt, maxAttempts: OTP_MAX_ATTEMPTS },
      });
      await transaction.auditEvent.create({
        data: {
          id: randomUUID(),
          actorType: "ANONYMOUS",
          action: "OTP_CHALLENGE_REQUESTED",
          objectType: "OTP_CHALLENGE",
          objectId: id,
          purpose: "ACCOUNT_ACCESS",
          outcome: "SUCCEEDED",
          metadata: { deliveryAdapter: "acceptance" },
        },
      });
    });
    return { challengeId: id, expiresAt: expiresAt.toISOString(), retryAfterSeconds: 30 };
  }

  async verifyChallenge(challengeId: unknown, rawCode: unknown) {
    if (typeof challengeId !== "string" || typeof rawCode !== "string") {
      return apiError(HttpStatus.BAD_REQUEST, "auth.otp_invalid", "errors.auth.otpInvalid");
    }
    const otpHashSecret = this.environment.otpHashSecret;
    if (this.environment.otpMode !== "acceptance" || !otpHashSecret) {
      return apiError(
        HttpStatus.SERVICE_UNAVAILABLE,
        "auth.otp_delivery_unavailable",
        "errors.auth.otpDeliveryUnavailable",
      );
    }
    const initialChallenge = await this.prisma.otpChallenge.findUnique({
      where: { id: challengeId },
      select: { phoneE164: true },
    });
    if (!initialChallenge)
      return apiError(
        HttpStatus.NOT_FOUND,
        "auth.challenge_not_found",
        "errors.auth.challengeNotFound",
      );
    const rawSessionToken = randomBytes(32).toString("base64url");
    const rawCsrfToken = randomBytes(24).toString("base64url");
    const sessionId = randomUUID();
    const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);
    const result = await this.prisma.$transaction(async (transaction) => {
      await lockPhone(transaction, initialChallenge.phoneE164);
      const challenge = await transaction.otpChallenge.findUnique({ where: { id: challengeId } });
      if (!challenge) return { outcome: "NOT_FOUND" as const };
      if (challenge.consumedAt) return { outcome: "USED" as const };
      const now = new Date();
      if (challenge.expiresAt <= now) return { outcome: "EXPIRED" as const };

      const failureBudget = await transaction.otpChallenge.aggregate({
        where: {
          phoneE164: challenge.phoneE164,
          createdAt: { gte: new Date(now.getTime() - OTP_RESEND_WINDOW_MS) },
        },
        _sum: { failedAttempts: true },
      });
      if ((failureBudget._sum.failedAttempts ?? 0) >= OTP_MAX_ATTEMPTS) {
        return { outcome: "EXHAUSTED" as const };
      }

      const candidateHash = hashOtp(challenge.id, rawCode, otpHashSecret);
      const valid = timingSafeEqual(
        Buffer.from(candidateHash, "hex"),
        Buffer.from(challenge.codeHash, "hex"),
      );
      if (!valid) {
        await transaction.otpChallenge.update({
          where: { id: challenge.id },
          data: { failedAttempts: { increment: 1 } },
        });
        await transaction.auditEvent.create({
          data: {
            id: randomUUID(),
            actorType: "ANONYMOUS",
            action: "OTP_VERIFICATION_FAILED",
            objectType: "OTP_CHALLENGE",
            objectId: challenge.id,
            purpose: "ACCOUNT_ACCESS",
            outcome: "FAILED",
            metadata: { reason: "INVALID_CODE" },
          },
        });
        return { outcome: "INVALID" as const };
      }

      await transaction.otpChallenge.updateMany({
        where: { phoneE164: challenge.phoneE164, consumedAt: null },
        data: { consumedAt: now },
      });

      const identity = await transaction.phoneIdentity.findUnique({
        where: { phoneE164: challenge.phoneE164 },
        include: { user: true },
      });
      const user =
        identity?.user ??
        (await transaction.userAccount.create({
          data: {
            id: randomUUID(),
            phoneIdentities: {
              create: {
                id: randomUUID(),
                phoneE164: challenge.phoneE164,
                verifiedAt: new Date(),
              },
            },
          },
        }));
      const session = await transaction.session.create({
        data: {
          id: sessionId,
          userId: user.id,
          tokenHash: hashSessionToken(rawSessionToken),
          csrfTokenHash: hashSessionToken(rawCsrfToken),
          expiresAt,
        },
      });
      await transaction.auditEvent.createMany({
        data: [
          {
            id: randomUUID(),
            actorType: "USER",
            actorId: user.id,
            action: "OTP_VERIFICATION_SUCCEEDED",
            objectType: "OTP_CHALLENGE",
            objectId: challenge.id,
            purpose: "ACCOUNT_ACCESS",
            outcome: "SUCCEEDED",
            metadata: Prisma.JsonNull,
          },
          {
            id: randomUUID(),
            actorType: "USER",
            actorId: user.id,
            action: "SESSION_CREATED",
            objectType: "SESSION",
            objectId: session.id,
            purpose: "ACCOUNT_ACCESS",
            outcome: "SUCCEEDED",
            metadata: Prisma.JsonNull,
          },
        ],
      });
      return { outcome: "VERIFIED" as const, user, session };
    });
    if (result.outcome === "NOT_FOUND")
      return apiError(
        HttpStatus.NOT_FOUND,
        "auth.challenge_not_found",
        "errors.auth.challengeNotFound",
      );
    if (result.outcome === "USED")
      return apiError(HttpStatus.CONFLICT, "auth.otp_already_used", "errors.auth.otpAlreadyUsed");
    if (result.outcome === "EXPIRED")
      return apiError(HttpStatus.GONE, "auth.otp_expired", "errors.auth.otpExpired");
    if (result.outcome === "EXHAUSTED")
      return apiError(
        HttpStatus.TOO_MANY_REQUESTS,
        "auth.otp_attempts_exhausted",
        "errors.auth.otpAttemptsExhausted",
      );
    if (result.outcome === "INVALID")
      return apiError(HttpStatus.UNAUTHORIZED, "auth.otp_invalid", "errors.auth.otpInvalid");
    return {
      account: accountDto(result.user),
      session: { id: result.session.id, expiresAt: result.session.expiresAt.toISOString() },
      rawSessionToken,
      rawCsrfToken,
    };
  }

  async authenticateToken(rawToken: string | null): Promise<AuthContext> {
    if (!rawToken)
      return apiError(HttpStatus.UNAUTHORIZED, "auth.required", "errors.auth.required");
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashSessionToken(rawToken) },
      include: { user: true },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      return apiError(
        HttpStatus.UNAUTHORIZED,
        "auth.session_invalid",
        "errors.auth.sessionInvalid",
      );
    }
    return {
      user: session.user,
      session: {
        id: session.id,
        csrfTokenHash: session.csrfTokenHash,
        expiresAt: session.expiresAt,
      },
    };
  }

  me(context: AuthContext) {
    return {
      account: {
        id: context.user.id,
        displayName: context.user.displayName,
        preferredLocale: context.user.preferredLocale,
        accountPath: context.user.accountPath,
        onboardingComplete: context.user.onboardingCompletedAt !== null,
        selectedOrganizationId: context.user.selectedOrganizationId,
        testDataLabel: "Demonstration data" as const,
      },
      session: { id: context.session.id, expiresAt: context.session.expiresAt.toISOString() },
    };
  }

  async sessions(userId: string) {
    const sessions = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, lastSeenAt: true, expiresAt: true },
    });
    return {
      items: sessions.map((session) => ({
        ...session,
        createdAt: session.createdAt.toISOString(),
        lastSeenAt: session.lastSeenAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
      })),
    };
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      const result = await transaction.session.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (result.count === 0)
        return apiError(
          HttpStatus.NOT_FOUND,
          "auth.session_not_found",
          "errors.auth.sessionNotFound",
        );
      await transaction.auditEvent.create({
        data: {
          id: randomUUID(),
          actorType: "USER",
          actorId: userId,
          action: "SESSION_REVOKED",
          objectType: "SESSION",
          objectId: sessionId,
          purpose: "ACCOUNT_SECURITY",
          outcome: "SUCCEEDED",
          metadata: Prisma.JsonNull,
        },
      });
    });
  }
}
