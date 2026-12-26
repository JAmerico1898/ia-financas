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

// Cérebro de cobertura das quatro maiores elétricas, com três fontes do aluno e a estrutura aprovada.
export async function criarCobertura(page: Page) {
  await page.goto("/cobertura?cerebro=novo");
  await page.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
  await page.getByLabel("3. Para que você vai usar?").fill("Entrevista para analista de crédito");
  await page.getByRole("button", { name: "Criar meu cérebro" }).click();
  await expect(page).toHaveURL(/\/cerebro\/fontes$/);
  await aprovarCobertura(page);
}
export async function aprovarCobertura(page: Page) {
  for (const titulo of ["Artigo um", "Artigo dois", "Artigo três"]) {
    const texto = Array.from({ length: 30 }, (_, i) => `Parágrafo ${i + 1} de ${titulo}. ${"A tarifa define a receita. ".repeat(12)}`).join("\n\n");
    expect((await (await page.request.post("/cerebro/fontes/guardar", { data: { titulo, tipo: "artigo", texto, confirmou: true } })).json()).ok).toBe(true);
  }
  expect((await (await page.request.post("/cerebro/estrutura/propor")).json()).ok).toBe(true);
  await page.goto("/cerebro/estrutura");
  await page.getByRole("button", { name: "Aprovar a estrutura" }).click();
  await expect(page.getByText(/^Estrutura aprovada\./)).toBeVisible();
}
