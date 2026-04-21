import "dotenv/config";

import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // eslint-disable-next-line node/no-process-env
    url: process.env.DATABASE_URL ?? "postgresql://continuos:continuos@localhost:5432/continuos?schema=public",
  },
});
