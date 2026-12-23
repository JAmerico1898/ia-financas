import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  workers: 1, // os testes compartilham o banco na memória do servidor
  use: { baseURL: "http://localhost:3210", channel: "chrome", screenshot: "only-on-failure" },
  webServer: {
    command: "npm run build && npx next start -p 3210",
    url: "http://localhost:3210/entrar",
    timeout: 180_000,
    env: { BANCO_LOCAL: "1", PROFESSOR_EMAIL: "professor@exemplo.com" },
  },
});
