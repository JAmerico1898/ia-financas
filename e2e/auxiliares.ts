import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const ultimoCodigo = (email: string) => readFileSync(".dados/emails.log", "utf8").trim().split("\n").filter((l) => l.startsWith(`${email} `)).at(-1)!.split(" ")[1];
export const semFalhasCriticas = async (page: Page) => {
  await expect(page).toHaveTitle(/./); // o Next pode enviar o título depois do corpo
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
};
export async function pedir(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("Seu e-mail").fill(email);
  await page.getByRole("button", { name: "Receber código" }).click();
}
export async function login(page: Page, email: string) {
  await pedir(page, email);
  await expect(page.getByRole("status")).toContainText("Enviamos um código");
  await page.getByLabel("Código de 6 dígitos").fill(ultimoCodigo(email));
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo à Oficina" })).toBeVisible();
}
