import { z } from "zod";

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    WEB_PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    NEXT_PUBLIC_API_URL: z.url(),
    DATABASE_URL: z.url().refine((value) => value.startsWith("postgresql://"), {
      message: "DATABASE_URL must use the postgresql protocol",
    }),
    REDIS_URL: z
      .url()
      .refine((value) => value.startsWith("redis://") || value.startsWith("rediss://"), {
        message: "REDIS_URL must use the redis or rediss protocol",
      }),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  })
  .transform((value) => ({
    nodeEnv: value.NODE_ENV,
    webPort: value.WEB_PORT,
    apiPort: value.API_PORT,
    publicApiUrl: value.NEXT_PUBLIC_API_URL,
    databaseUrl: value.DATABASE_URL,
    redisUrl: value.REDIS_URL,
    logLevel: value.LOG_LEVEL,
  }));

export type AppEnvironment = z.output<typeof environmentSchema>;

export function parseEnvironment(source: Record<string, string | undefined>): AppEnvironment {
  const result = environmentSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration — ${details}`);
  }
  return result.data;
}

export function redisConnectionFromUrl(redisUrl: string): {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db: number;
  tls?: Record<string, never>;
} {
  const url = new URL(redisUrl);
  const databaseSegment = url.pathname.replace(/^\//, "");
  const connection: {
    host: string;
    port: number;
    username?: string;
    password?: string;
    db: number;
    tls?: Record<string, never>;
  } = {
    host: url.hostname,
    port: Number(url.port || 6379),
    db: databaseSegment ? Number(databaseSegment) : 0,
  };
  if (url.username) connection.username = decodeURIComponent(url.username);
  if (url.password) connection.password = decodeURIComponent(url.password);
  if (url.protocol === "rediss:") connection.tls = {};
  return connection;
}
