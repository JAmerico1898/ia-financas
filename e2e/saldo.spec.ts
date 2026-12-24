import { expect, test } from "@playwright/test";
import { login, semFalhasCriticas } from "./auxiliares.ts";

test("professor muda o limite; sem saldo, o aluno é avisado e continua lendo", async ({ page, browser }) => {
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("caio@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  const linha = page.locator("tr", { hasText: "caio@exemplo.com" });
  await expect(linha).toContainText("US$ 0,00 (0%)");
  await expect(page.getByText(/Gasto total do app: US\$ \d+,\d\d/)).toBeVisible();

  const limite = page.getByLabel("Limite de caio@exemplo.com, em US$");
  await expect(limite).toHaveValue("10,00");
  await limite.fill("abc");
  await linha.getByRole("button", { name: "Salvar limite de caio@exemplo.com" }).click();
  await expect(linha.getByRole("status")).toContainText("Escreva um valor de 0 a 200");
  await limite.fill("12,5");
  await linha.getByRole("button", { name: "Salvar limite de caio@exemplo.com" }).click();
  await expect(linha.getByRole("status")).toContainText("Limite salvo");
  await expect(limite).toHaveValue("12,50");
  await semFalhasCriticas(page);
  await page.screenshot({ path: "test-results/painel-gasto.png", fullPage: true });

  const aluno = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  await login(aluno, "caio@exemplo.com");
  await expect(aluno.getByText("US$ 12,50 de US$ 12,50")).toBeVisible();

  await limite.fill("0");
  await linha.getByRole("button", { name: "Salvar limite de caio@exemplo.com" }).click();
  await expect(limite).toHaveValue("0,00");
  await aluno.goto("/cobertura");
  await aluno.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
  await aluno.getByRole("button", { name: "Salvar cobertura" }).click();
  await expect(aluno).toHaveURL(/\/wiki$/);
  await aluno.goto("/");
  await expect(aluno.getByText("O saldo acabou")).toBeVisible();
  await semFalhasCriticas(aluno);
  await aluno.screenshot({ path: "test-results/saldo-celular.png", fullPage: true });
  await aluno.getByRole("link", { name: "Continuar: Meu Segundo Cérebro" }).click();
  await aluno.getByRole("navigation").getByRole("link", { name: "Números" }).click();
  await expect(aluno.getByRole("heading", { name: "Números", exact: true })).toBeVisible();
});
