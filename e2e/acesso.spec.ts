import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ultimoCodigo = (email: string) => readFileSync(".dados/emails.log", "utf8").trim().split("\n").filter((l) => l.startsWith(`${email} `)).at(-1)!.split(" ")[1];
const semFalhasCriticas = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
};
async function pedir(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("Seu e-mail").fill(email);
  await page.getByRole("button", { name: "Receber código" }).click();
}
async function login(page: Page, email: string) {
  await pedir(page, email);
  await expect(page.getByRole("status")).toContainText("Enviamos um código");
  await page.getByLabel("Código de 6 dígitos").fill(ultimoCodigo(email));
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo à Oficina" })).toBeVisible();
}

test("critério 1: e-mail não cadastrado não entra", async ({ page }) => {
  await pedir(page, "intruso@exemplo.com");
  await expect(page.locator("form [role=alert]")).toContainText("não está cadastrado");
});

test("sem login, as páginas levam à entrada", async ({ page }) => {
  for (const url of ["/", "/professor"]) {
    await page.goto(url);
    await expect(page).toHaveURL(/\/entrar$/);
  }
  await semFalhasCriticas(page);
});

test("professor cadastra, gera código, e o aluno entra sem depender do e-mail", async ({ page, browser }) => {
  await login(page, "professor@exemplo.com");
  await page.getByRole("link", { name: "Painel do professor" }).click();
  await page.getByLabel(/E-mails dos alunos/).fill("ana@exemplo.com, bia@exemplo.com, errado");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.getByText("Cadastrados: 2. Não parecem e-mails: errado.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Alunos cadastrados: 2" })).toBeVisible();
  await page.getByRole("button", { name: "Gerar código para ana@exemplo.com" }).click();
  const codigo = (await page.getByText(/Código: \d{6}/).innerText()).match(/\d{6}/)![0];
  await semFalhasCriticas(page);
  await page.screenshot({ path: "test-results/painel.png", fullPage: true });

  const aluna = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  await aluna.goto("/entrar");
  await aluna.getByLabel("Seu e-mail").fill("ana@exemplo.com");
  await aluna.getByRole("button", { name: "Já tenho um código" }).click();
  await aluna.getByLabel("Código de 6 dígitos").fill(codigo === "000000" ? "111111" : "000000");
  await aluna.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(aluna.locator("form [role=alert]")).toContainText("Código inválido");
  await semFalhasCriticas(aluna);
  await aluna.screenshot({ path: "test-results/codigo-celular.png" });
  await aluna.getByLabel("Código de 6 dígitos").fill(codigo);
  await aluna.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(aluna.getByRole("heading", { name: "Bem-vindo à Oficina" })).toBeVisible();

  // aluna não alcança o painel
  await expect(aluna.getByRole("link", { name: "Painel do professor" })).toHaveCount(0);
  await aluna.goto("/professor");
  await expect(aluna).toHaveURL("http://localhost:3210/");

  // removida, perde o acesso na hora
  await page.getByLabel("Remover ana@exemplo.com").click();
  await page.locator("tr", { hasText: "ana@exemplo.com" }).getByRole("button", { name: "Remover e apagar os dados" }).click();
  await expect(page.getByRole("heading", { name: "Alunos cadastrados: 1" })).toBeVisible();
  await aluna.goto("/");
  await expect(aluna).toHaveURL(/\/entrar$/);
});

test("sair encerra a sessão", async ({ page }) => {
  await login(page, "professor@exemplo.com");
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await page.goto("/professor");
  await expect(page).toHaveURL(/\/entrar$/);
});
