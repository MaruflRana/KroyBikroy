import "dotenv/config";

import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

const prisma = new PrismaClient();
const sentinelId = `seed-safety-${randomUUID()}`;

try {
  await prisma.userAccount.create({
    data: { id: sentinelId, displayName: "Seed preservation sentinel" },
  });
  await import("../prisma/seed.js");
  const sentinel = await prisma.userAccount.findUnique({ where: { id: sentinelId } });
  if (!sentinel) {
    throw new Error("Normal fixture seeding deleted a non-fixture account.");
  }
  console.log("Seed preservation verified: unrelated account data remains intact.");
} finally {
  await prisma.userAccount.deleteMany({ where: { id: sentinelId } });
  await prisma.$disconnect();
}
