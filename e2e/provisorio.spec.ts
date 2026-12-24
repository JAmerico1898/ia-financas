import { expect, test } from "@playwright/test";
import { semFalhasCriticas } from "./auxiliares.ts";

test("com a chave provisória, entra sem código por e-mail", async ({ page }) => {
  await page.goto("/entrar");
  await expect(page.getByRole("button", { name: "Receber código" })).toHaveCount(0);
  await semFalhasCriticas(page);
  const entrar = page.getByRole("button", { name: "Entrar", exact: true });
  await page.getByLabel("Seu e-mail").fill("professor@exemplo.com");
  await page.getByLabel("Chave provisória").fill("errada");
  await entrar.click();
  await expect(page.locator("form [role=alert]")).toContainText("E-mail ou chave inválidos");
  await page.getByLabel("Seu e-mail").fill("professor@exemplo.com");
  await page.getByLabel("Chave provisória").fill("chave-de-teste-e2e");
  await entrar.click();
  await expect(page.getByRole("heading", { name: "Bem-vindo à Oficina" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Painel do professor" })).toBeVisible();
});

test("o código gerado pelo professor continua disponível, sem oferecer envio por e-mail", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("Seu e-mail").fill("ana@exemplo.com");
  await page.getByRole("button", { name: "Já tenho um código" }).click();
  await expect(page.getByLabel("Código de 6 dígitos")).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviar outro código" })).toHaveCount(0);
});
