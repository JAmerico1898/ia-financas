import { defineConfig } from "@playwright/test";

const env = { BANCO_LOCAL: "1", PROFESSOR_EMAIL: "professor@exemplo.com", ANTHROPIC_BASE_URL: "http://127.0.0.1:3211", ANTHROPIC_API_KEY: "chave-de-teste", EXEMPLO_LOCAL: "testes/amostras/exemplo.json" };

// Cada projeto tem o seu servidor, com banco na memória próprio, e roda um teste por vez.
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/preparar.ts",
  workers: 2,
  use: { channel: "chrome", screenshot: "only-on-failure" },
  projects: [
    { name: "geral", testIgnore: /(wiki|protecao|provisorio|exemplo-liberado)\.spec\.ts/, workers: 1, use: { baseURL: "http://localhost:3210" } },
    { name: "wiki", testMatch: /(wiki|protecao|exemplo-liberado)\.spec\.ts/, workers: 1, use: { baseURL: "http://localhost:3212" } },
    { name: "provisorio", testMatch: /provisorio\.spec\.ts/, workers: 1, use: { baseURL: "http://localhost:3213" } },
  ],
  webServer: [
    { command: "node e2e/claude.ts", url: "http://127.0.0.1:3211/pronto" },
    { command: "npm run build && npx next start -p 3210", url: "http://localhost:3210/entrar", timeout: 180_000, env },
    { command: "npx next start -p 3212", url: "http://localhost:3212/entrar", env: { ...env, EXEMPLO_LIBERADO: "1" } },
    { command: "npx next start -p 3213", url: "http://localhost:3213/entrar", env: { ...env, CHAVE_PROVISORIA: "chave-de-teste-e2e" } },
  ],
});
