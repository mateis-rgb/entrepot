import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        environment: "node",
        setupFiles: ["./src/test/setup.ts"],
        globalSetup: ["./src/test/globalSetup.ts"],
        testTimeout: 30000,
        hookTimeout: 60000,
        pool: "forks",
        singleFork: true,
        include: ["src/test/**/*.test.ts"],
    },
});
