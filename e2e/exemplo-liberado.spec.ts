import { expect, test } from "@playwright/test";
import { login, semFalhasCriticas } from "./auxiliares.ts";

// Este servidor tem EXEMPLO_LIBERADO=1.
test("exemplo liberado: o aluno lê páginas, citações, mudança e registro, e não altera nada", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("davi.exemplo@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "davi.exemplo@exemplo.com" })).toBeVisible();
  const davi = await (await browser.newContext()).newPage();
  const conferir = async (nome: string) => {
    await semFalhasCriticas(davi);
    await davi.screenshot({ path: `test-results/${nome}.png`, fullPage: true });
    // no conteúdo do exemplo não há campo nem botão que grave: só as citações
    await expect(davi.locator("main").locator("input, textarea, select, form")).toHaveCount(0);
    for (const b of await davi.locator("main").getByRole("button").all()) await expect(b).toHaveAccessibleName(/^Fonte \d+$/);
    await davi.setViewportSize({ width: 390, height: 800 });
    expect(await davi.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await davi.setViewportSize({ width: 1280, height: 800 });
  };
  await login(davi, "davi.exemplo@exemplo.com");
  await davi.getByRole("link", { name: "Ver o exemplo do setor elétrico" }).click();
  await expect(davi.getByText("Exemplo do professor, só para leitura.")).toBeVisible();
  await expect(davi.getByText("Só você vê")).toHaveCount(0);
  await conferir("exemplo-paginas");

  // os links entre páginas ficam dentro do exemplo, e a citação abre o trecho da fonte
  await davi.getByRole("link", { name: "Visão do setor" }).click();
  await davi.getByRole("article").getByRole("link", { name: "Alfa" }).click();
  await expect(davi).toHaveURL(/\/cerebro\/exemplo\/paginas\/alfa$/);
  await expect(davi.getByRole("article")).toContainText("vence em 2057");
  await conferir("exemplo-pagina");
  await davi.getByRole("button", { name: "Fonte 2" }).click();
  await expect(davi.getByRole("dialog")).toContainText("Resultado da Alfa no 3T26");
  await davi.keyboard.press("Escape");

  const abas = davi.getByRole("navigation", { name: "Exemplo" });
  await abas.getByRole("link", { name: "Fontes" }).click();
  await expect(davi.getByRole("heading", { name: "Relatório da Alfa" })).toBeVisible();
  await conferir("exemplo-fontes");
  await abas.getByRole("link", { name: "Nova fonte" }).click();
  await expect(davi.getByRole("region", { name: "Contradições" })).toContainText("A concessão foi prorrogada até 2057.");
  await expect(davi.getByText("Antes dizia")).toBeVisible();
  await expect(davi.getByText("Comentário do professor: O risco de prazo saiu da conta.")).toBeVisible();
  await expect(davi.getByRole("link", { name: "Incluir outra fonte" })).toHaveCount(0);
  await conferir("exemplo-nova-fonte");
  await abas.getByRole("link", { name: "Regras e registro" }).click();
  await expect(davi.getByRole("heading", { name: "Regras", exact: true })).toBeVisible();
  await expect(davi.getByText("Páginas aceitas: Alfa")).toBeVisible();
  await conferir("exemplo-registro");
  expect((await davi.goto("/cerebro/exemplo/paginas/nao-existe"))!.status()).toBe(404);
});
