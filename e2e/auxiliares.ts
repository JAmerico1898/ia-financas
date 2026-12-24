import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const ultimoCodigo = (email: string) => readFileSync(".dados/emails.log", "utf8").trim().split("\n").filter((l) => l.startsWith(`${email} `)).at(-1)!.split(" ")[1];
export const semFalhasCriticas = async (page: Page) => {
  await expect(page).toHaveTitle(/./); // o Next pode enviar o título depois do corpo
  await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch {} })); // botão a meio da transição falha no contraste
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
};
export async function pedir(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("Seu e-mail").fill(email);
  await page.getByRole("button", { name: "Receber código" }).click();
}
// O app aceita 5 pedidos de código por hora: a sessão aberta é reaproveitada enquanto vale.
const sessoes = new Map<string, Awaited<ReturnType<ReturnType<Page["context"]>["cookies"]>>>();

export async function login(page: Page, email: string) {
  await page.goto("/entrar");
  const quem = `${new URL(page.url()).origin} ${email}`;
  const guardada = sessoes.get(quem);
  if (guardada) {
    await page.context().addCookies(guardada);
    await page.goto("/");
    if (!page.url().endsWith("/entrar")) return;
  }
  await pedir(page, email);
  await expect(page.getByRole("status")).toContainText("Enviamos um código");
  await page.getByLabel("Código de 6 dígitos").fill(ultimoCodigo(email));
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo à Oficina" })).toBeVisible();
  sessoes.set(quem, await page.context().cookies());
}
