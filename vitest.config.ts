import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      "@kroybikroy/config": fileURLToPath(
        new URL("./packages/config/src/index.ts", import.meta.url),
      ),
      "@kroybikroy/contracts": fileURLToPath(
        new URL("./packages/contracts/src/index.ts", import.meta.url),
      ),
      "@kroybikroy/domain": fileURLToPath(
        new URL("./packages/domain/src/index.ts", import.meta.url),
      ),
      "@kroybikroy/observability": fileURLToPath(
        new URL("./packages/observability/src/index.ts", import.meta.url),
      ),
      "@kroybikroy/testkit": fileURLToPath(
        new URL("./packages/testkit/src/index.ts", import.meta.url),
      ),
      "@kroybikroy/ui": fileURLToPath(new URL("./packages/ui/src/index.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    // Database-backed API files share one migrated seed and may intentionally mutate governed references.
    fileParallelism: false,
    // Nest/Prisma integration cases perform full OTP, submission, and review transactions on Windows.
    testTimeout: 15_000,
    include: [
      "apps/**/*.test.ts",
      "apps/**/*.spec.ts",
      "packages/**/*.test.ts",
      "prisma/**/*.test.ts",
    ],
    exclude: ["apps/web/e2e/**", "**/node_modules/**", "**/dist/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
    },
  },
});
