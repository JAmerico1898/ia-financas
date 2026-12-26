import { expect, test } from "@playwright/test";
import { login, semFalhasCriticas } from "./auxiliares.ts";

const TELAS = ["/cerebro/exemplo", "/cerebro/exemplo/paginas/alfa", "/cerebro/exemplo/fontes", "/cerebro/exemplo/nova-fonte", "/cerebro/exemplo/registro"];

// Este servidor não tem EXEMPLO_LIBERADO.
test("exemplo antes de liberar: o professor confere, e para o aluno ele não existe", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("eva.exemplo@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "eva.exemplo@exemplo.com" })).toBeVisible();

  const eva = await (await browser.newContext()).newPage();
  await login(eva, "eva.exemplo@exemplo.com");
  await expect(eva.getByRole("link", { name: "Ver o exemplo do setor elétrico" })).toHaveCount(0);
  for (const t of TELAS) {
    expect((await eva.goto(t))!.status()).toBe(404);
    await expect(eva.getByText("Exemplo do professor")).toHaveCount(0);
  }

  await page.goto("/");
  await page.getByRole("link", { name: "Ver o exemplo do setor elétrico" }).click();
  await expect(page.getByText("Só você vê: ainda não foi liberado para a turma.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Alfa", exact: true })).toBeVisible();
  await semFalhasCriticas(page);
});
