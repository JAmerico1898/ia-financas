import { defineConfig } from "vitest/config";

export default defineConfig({ resolve: { alias: { "@": `${import.meta.dirname}/src` } }, test: { include: ["testes/**/*.test.ts"], testTimeout: 20000, hookTimeout: 30000 } });
