import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

import { env } from "../../env";

type GlobalWithPrisma = typeof globalThis & {
  __prismaClient__?: PrismaClient;
};

function createClient() {
  const adapter = new PrismaPg({
    connectionString: env.DATABASE_URL,
  });

  return new PrismaClient({
    adapter,
    log: ["error", "warn"],
  });
}

const globalForPrisma = globalThis as GlobalWithPrisma;

export const prisma = globalForPrisma.__prismaClient__ ?? createClient();

if (env.NODE_ENV !== "production") {
  globalForPrisma.__prismaClient__ = prisma;
}
