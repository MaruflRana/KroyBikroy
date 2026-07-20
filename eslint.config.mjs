import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/.next/**",
      "**/.next-kroybikroy/**",
      "**/coverage/**",
      "**/dist/**",
      "**/node_modules/**",
      "docs/source/**",
      "tmp/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-confusing-void-expression": "off",
      "@typescript-eslint/no-magic-numbers": "off",
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  {
    files: [
      "**/*.mjs",
      "scripts/**/*.mjs",
      "**/*.config.ts",
      "**/*.test.ts",
      "**/*.spec.ts",
      "apps/web/e2e/**/*.ts",
      "prisma/**/*.ts",
      "scripts/**/*.ts",
    ],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ["apps/api/src/**/*.module.ts", "apps/worker/src/**/*.module.ts"],
    rules: {
      "@typescript-eslint/no-extraneous-class": "off",
    },
  },
);
