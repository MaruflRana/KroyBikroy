import { z } from "zod";

const optionalAcceptanceCode = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z
    .string()
    .regex(/^\d{6,10}$/u, "ACCEPTANCE_OTP_CODE must contain 6 to 10 digits")
    .optional(),
);

const optionalHashSecret = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().min(32, "AUTH_OTP_HASH_SECRET must contain at least 32 characters").optional(),
);

const optionalCursorSecret = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().min(32, "INTERACTION_CURSOR_SECRET must contain at least 32 characters").optional(),
);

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
    WEB_ORIGIN: z.url().default("http://localhost:3000"),
    AUTH_OTP_MODE: z.enum(["disabled", "acceptance"]).default("disabled"),
    ACCEPTANCE_OTP_CODE: optionalAcceptanceCode,
    AUTH_OTP_HASH_SECRET: optionalHashSecret,
    INTERACTION_CURSOR_SECRET: optionalCursorSecret,
  })
  .superRefine((value, context) => {
    if (value.AUTH_OTP_MODE !== "acceptance") return;

    if (value.NODE_ENV === "production") {
      context.addIssue({
        code: "custom",
        path: ["AUTH_OTP_MODE"],
        message: "acceptance OTP mode cannot be enabled in production",
      });
    }
    if (!value.ACCEPTANCE_OTP_CODE) {
      context.addIssue({
        code: "custom",
        path: ["ACCEPTANCE_OTP_CODE"],
        message: "ACCEPTANCE_OTP_CODE is required in acceptance OTP mode",
      });
    }
    if (!value.AUTH_OTP_HASH_SECRET) {
      context.addIssue({
        code: "custom",
        path: ["AUTH_OTP_HASH_SECRET"],
        message: "AUTH_OTP_HASH_SECRET is required in acceptance OTP mode",
      });
    }
  })
  .superRefine((value, context) => {
    if (value.NODE_ENV === "production" && !value.INTERACTION_CURSOR_SECRET) {
      context.addIssue({
        code: "custom",
        path: ["INTERACTION_CURSOR_SECRET"],
        message: "INTERACTION_CURSOR_SECRET is required in production",
      });
    }
  })
  .transform((value) => ({
    nodeEnv: value.NODE_ENV,
    webPort: value.WEB_PORT,
    apiPort: value.API_PORT,
    publicApiUrl: value.NEXT_PUBLIC_API_URL,
    databaseUrl: value.DATABASE_URL,
    redisUrl: value.REDIS_URL,
    logLevel: value.LOG_LEVEL,
    webOrigin: value.WEB_ORIGIN,
    otpMode: value.AUTH_OTP_MODE,
    acceptanceOtpCode: value.ACCEPTANCE_OTP_CODE ?? null,
    otpHashSecret: value.AUTH_OTP_HASH_SECRET ?? null,
    interactionCursorSecret:
      value.INTERACTION_CURSOR_SECRET ?? "development-kroybikroy-private-cursor-secret",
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
