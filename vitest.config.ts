import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["tests/**/*.test.ts"],
    fileParallelism: false
  },
  resolve: {
    alias: {
      "@xenteck/core": new URL("./packages/core/src/index.ts", import.meta.url).pathname,
      "@xenteck/db": new URL("./packages/db/src/index.ts", import.meta.url).pathname,
      "@xenteck/ui": new URL("./packages/ui/src/index.tsx", import.meta.url).pathname,
      "@xenteck/auth": new URL("./packages/auth/src/index.ts", import.meta.url).pathname,
      "@xenteck/audit": new URL("./packages/audit/src/index.ts", import.meta.url).pathname,
      "@xenteck/compliance": new URL("./packages/compliance/src/index.ts", import.meta.url).pathname,
      "@xenteck/workflows": new URL("./packages/workflows/src/index.ts", import.meta.url).pathname,
      "@xenteck/ai": new URL("./packages/ai/src/index.ts", import.meta.url).pathname,
      "@xenteck/integrations": new URL("./packages/integrations/src/index.ts", import.meta.url).pathname,
      "@xenteck/config": new URL("./packages/config/src/index.ts", import.meta.url).pathname,
      "@xenteck/observability": new URL("./packages/observability/src/index.ts", import.meta.url).pathname
    }
  }
});
