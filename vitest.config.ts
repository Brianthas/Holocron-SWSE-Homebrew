import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // The validator's tests check every pack several times each; the default 5 seconds is short on a busy machine.
    testTimeout: 20000,
  },
});
