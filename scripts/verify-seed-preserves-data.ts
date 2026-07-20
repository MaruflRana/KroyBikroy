import "dotenv/config";

import { PrismaClient, type Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

const prisma = new PrismaClient();
const sentinelId = `seed-safety-${randomUUID()}`;
const categoryVersionId = "catver-property-rent-v1";
let originalSchema: Prisma.JsonValue | undefined;

try {
  await prisma.userAccount.create({
    data: { id: sentinelId, displayName: "Seed preservation sentinel" },
  });
  const categoryVersion = await prisma.categoryVersion.findUniqueOrThrow({
    where: { id: categoryVersionId },
    select: { publicAttributeSchema: true },
  });
  originalSchema = categoryVersion.publicAttributeSchema;
  const schemaSentinel = { seedImmutabilitySentinel: sentinelId };
  await prisma.categoryVersion.update({
    where: { id: categoryVersionId },
    data: { publicAttributeSchema: schemaSentinel },
  });
  await import("../prisma/seed.js");
  const sentinel = await prisma.userAccount.findUnique({ where: { id: sentinelId } });
  if (!sentinel) {
    throw new Error("Normal fixture seeding deleted a non-fixture account.");
  }
  const preservedVersion = await prisma.categoryVersion.findUniqueOrThrow({
    where: { id: categoryVersionId },
    select: { publicAttributeSchema: true },
  });
  if (JSON.stringify(preservedVersion.publicAttributeSchema) !== JSON.stringify(schemaSentinel)) {
    throw new Error("Normal fixture seeding rewrote an immutable category version.");
  }
  console.log("Seed preservation verified: unrelated data and pinned schemas remain intact.");
} finally {
  if (originalSchema !== undefined) {
    await prisma.categoryVersion.update({
      where: { id: categoryVersionId },
      data: { publicAttributeSchema: originalSchema as Prisma.InputJsonValue },
    });
  }
  await prisma.userAccount.deleteMany({ where: { id: sentinelId } });
  await prisma.$disconnect();
}
