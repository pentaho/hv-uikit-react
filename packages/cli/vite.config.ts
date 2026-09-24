import { defineConfig } from "vite";

/**
 * Tests only. This package ships its `src` as-is rather than being bundled, so
 * it does not extend the shared library config.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    testTimeout: 30_000,
  },
});
