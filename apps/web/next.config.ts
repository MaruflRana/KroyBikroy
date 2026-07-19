import type { NextConfig } from "next";
import { resolve } from "node:path";
import { config as loadEnvironment } from "dotenv";

loadEnvironment({ path: resolve(import.meta.dirname, "../../.env"), quiet: true });

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  distDir: ".next-kroybikroy",
  output: "standalone",
  transpilePackages: ["@kroybikroy/contracts", "@kroybikroy/ui"],
  turbopack: { root: resolve(import.meta.dirname, "../..") },
};

export default nextConfig;
