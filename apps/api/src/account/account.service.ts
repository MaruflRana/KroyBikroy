import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";

const allowedAccountFields = new Set(["displayName", "preferredLocale", "accountPath"]);
const accountPaths = new Set(["INDIVIDUAL", "INDIVIDUAL_SELLER", "PROFESSIONAL"]);

function fail(code: string, messageKey: string): never {
  throw new PublicApiException(HttpStatus.BAD_REQUEST, { code, messageKey, retryable: false });
}

function mapAccount(account: {
  id: string;
  displayName: string | null;
  preferredLocale: "EN" | "BN";
  accountPath: "INDIVIDUAL" | "INDIVIDUAL_SELLER" | "PROFESSIONAL" | null;
  onboardingCompletedAt: Date | null;
  selectedOrganizationId: string | null;
}) {
  return {
    id: account.id,
    displayName: account.displayName,
    preferredLocale: account.preferredLocale,
    accountPath: account.accountPath,
    onboardingComplete: account.onboardingCompletedAt !== null,
    selectedOrganizationId: account.selectedOrganizationId,
    testDataLabel: "Demonstration data" as const,
  };
}

@Injectable()
export class AccountService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async get(userId: string) {
    const account = await this.prisma.userAccount.findUniqueOrThrow({ where: { id: userId } });
    return { account: mapAccount(account) };
  }

  async update(userId: string, input: unknown) {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      return fail("account.invalid", "errors.account.invalid");
    }
    const record = input as Record<string, unknown>;
    if (Object.keys(record).some((key) => !allowedAccountFields.has(key))) {
      return fail("account.field_not_allowed", "errors.account.fieldNotAllowed");
    }
    if (
      typeof record.displayName !== "string" ||
      record.displayName.trim().length < 2 ||
      record.displayName.trim().length > 80 ||
      (record.preferredLocale !== "EN" && record.preferredLocale !== "BN") ||
      typeof record.accountPath !== "string" ||
      !accountPaths.has(record.accountPath)
    ) {
      return fail("account.invalid", "errors.account.invalid");
    }
    const displayName = record.displayName.trim();
    const preferredLocale = record.preferredLocale;
    const accountPath = record.accountPath as "INDIVIDUAL" | "INDIVIDUAL_SELLER" | "PROFESSIONAL";
    const account = await this.prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw(
        Prisma.sql`SELECT "id" FROM "UserAccount" WHERE "id" = ${userId} FOR UPDATE`,
      );
      const existing = await transaction.userAccount.findUniqueOrThrow({ where: { id: userId } });
      if (existing.accountPath && existing.accountPath !== accountPath) {
        return fail("account.path_locked", "errors.account.pathLocked");
      }
      const updated = await transaction.userAccount.update({
        where: { id: userId },
        data: {
          displayName,
          preferredLocale,
          accountPath,
          onboardingCompletedAt: existing.onboardingCompletedAt ?? new Date(),
        },
      });
      await transaction.auditEvent.create({
        data: {
          id: randomUUID(),
          actorType: "USER",
          actorId: userId,
          action: "ONBOARDING_COMPLETED",
          objectType: "USER_ACCOUNT",
          objectId: userId,
          purpose: "ACCOUNT_SETUP",
          outcome: "SUCCEEDED",
          metadata: { accountPath },
        },
      });
      return updated;
    });
    return { account: mapAccount(account) };
  }

  async organizations(userId: string) {
    const memberships = await this.prisma.organizationMembership.findMany({
      where: { userId, status: "ACTIVE" },
      include: { organization: true, user: { select: { selectedOrganizationId: true } } },
      orderBy: { createdAt: "asc" },
    });
    return {
      items: memberships.map(({ organization, role, user }) => ({
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        synthetic: organization.synthetic,
        role,
        selected: user.selectedOrganizationId === organization.id,
        testDataLabel: "Demonstration data" as const,
      })),
    };
  }

  async createOrganization(userId: string, input: unknown) {
    const account = await this.prisma.userAccount.findUniqueOrThrow({ where: { id: userId } });
    if (account.accountPath !== "PROFESSIONAL" || !account.onboardingCompletedAt) {
      throw new PublicApiException(HttpStatus.FORBIDDEN, {
        code: "organization.professional_account_required",
        messageKey: "errors.organization.professionalAccountRequired",
        retryable: false,
      });
    }
    if (
      typeof input !== "object" ||
      input === null ||
      Array.isArray(input) ||
      Object.keys(input).some((key) => key !== "name") ||
      typeof (input as { name?: unknown }).name !== "string"
    ) {
      return fail("organization.invalid", "errors.organization.invalid");
    }
    const name = (input as { name: string }).name.trim();
    if (name.length < 2 || name.length > 100) {
      return fail("organization.invalid", "errors.organization.invalid");
    }
    const id = randomUUID();
    const baseSlug = name
      .toLocaleLowerCase("en")
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-|-$/gu, "")
      .slice(0, 60);
    const organization = await this.prisma.$transaction(async (transaction) => {
      const created = await transaction.organization.create({
        data: {
          id,
          name,
          slug: `${baseSlug || "demonstration-organization"}-${id.slice(0, 8)}`,
          synthetic: true,
          memberships: {
            create: { id: randomUUID(), userId, role: "OWNER", status: "ACTIVE" },
          },
        },
      });
      await transaction.userAccount.update({
        where: { id: userId },
        data: { selectedOrganizationId: created.id },
      });
      await transaction.auditEvent.create({
        data: {
          id: randomUUID(),
          actorType: "USER",
          actorId: userId,
          action: "ORGANIZATION_CREATED",
          objectType: "ORGANIZATION",
          objectId: created.id,
          purpose: "PROFESSIONAL_ONBOARDING",
          outcome: "SUCCEEDED",
          metadata: Prisma.JsonNull,
        },
      });
      return created;
    });
    return {
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        synthetic: organization.synthetic,
        role: "OWNER" as const,
        selected: true,
        testDataLabel: "Demonstration data" as const,
      },
    };
  }

  async selectOrganization(userId: string, organizationId: string) {
    const membership = await this.prisma.organizationMembership.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
    });
    if (membership?.status !== "ACTIVE") {
      throw new PublicApiException(HttpStatus.FORBIDDEN, {
        code: "organization.membership_required",
        messageKey: "errors.organization.membershipRequired",
        retryable: false,
      });
    }
    await this.prisma.userAccount.update({
      where: { id: userId },
      data: { selectedOrganizationId: organizationId },
    });
    return this.get(userId);
  }
}
