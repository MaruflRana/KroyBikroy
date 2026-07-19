import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";

const root = process.cwd();
const requiredRoots = [
  "apps/web",
  "apps/api",
  "apps/worker",
  "packages/contracts",
  "packages/domain",
  "packages/ui",
  "packages/config",
  "packages/observability",
  "packages/testkit",
];

const errors = [];

for (const path of requiredRoots) {
  if (!existsSync(join(root, path))) {
    errors.push(`Missing required architecture root: ${path}`);
  }
}

function sourceFiles(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory).flatMap((entry) => {
    const absolute = join(directory, entry);
    return statSync(absolute).isDirectory()
      ? sourceFiles(absolute)
      : [".ts", ".tsx", ".mts", ".mjs"].includes(extname(absolute))
        ? [absolute]
        : [];
  });
}

for (const workspace of ["apps", "packages"]) {
  for (const file of sourceFiles(join(root, workspace))) {
    const content = readFileSync(file, "utf8");
    const path = relative(root, file).replaceAll("\\", "/");

    if (path.startsWith("packages/") && /from\s+["'][^"']*apps\//.test(content)) {
      errors.push(`${path}: packages must not import application implementation`);
    }

    if (
      (path.startsWith("apps/web/") ||
        path.startsWith("packages/ui/") ||
        path.startsWith("packages/domain/")) &&
      /@prisma\/client|from\s+["'][^"']*prisma/.test(content)
    ) {
      errors.push(`${path}: public UI/domain code must not import Prisma`);
    }

    if (
      path.startsWith("packages/contracts/") &&
      /@kroybikroy\/(domain|ui|config|observability|testkit)/.test(content)
    ) {
      errors.push(`${path}: contracts must remain dependency-free`);
    }
  }
}

if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log(`Architecture boundaries pass (${requiredRoots.length} roots checked).`);
