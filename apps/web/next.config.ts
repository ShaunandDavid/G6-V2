import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@xenteck/ai",
    "@xenteck/audit",
    "@xenteck/auth",
    "@xenteck/compliance",
    "@xenteck/config",
    "@xenteck/core",
    "@xenteck/db",
    "@xenteck/integrations",
    "@xenteck/observability",
    "@xenteck/ui",
    "@xenteck/workflows"
  ],
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url))
};

export default nextConfig;
