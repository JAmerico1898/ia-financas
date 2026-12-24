import { expect, test } from "@playwright/test";
import { login, semFalhasCriticas } from "./auxiliares.ts";

test("escolhe setor e empresas e vê os números das seis elétricas", async ({ page }) => {
  await login(page, "professor@exemplo.com");
  await page.goto("/numeros");
  await expect(page).toHaveURL(/\/cobertura$/); // sem cobertura, não há números

  await page.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
  await expect(page.getByText("4 empresas marcadas")).toBeVisible();

  // critério 2: 2 e 7 são recusadas
  for (const nome of ["Copel", "CPFL Energia"]) await page.getByRole("button", { name: `Desmarcar ${nome}` }).click();
  await page.getByRole("button", { name: "Salvar cobertura" }).click();
  await expect(page.locator("form [role=alert]")).toContainText("Você marcou 2");
  for (const nome of ["Copel", "CPFL Energia", "Neoenergia", "Cemig", "Axia Energia"]) await page.getByRole("checkbox", { name: new RegExp(`^${nome} R`) }).check();
  await page.getByRole("button", { name: "Salvar cobertura" }).click();
  await expect(page.locator("form [role=alert]")).toContainText("Você marcou 7");

  // critério 3: banco e seguradora não aparecem
  const busca = page.getByLabel("Buscar por nome, em todos os setores");
  for (const nome of ["Bradesco", "Banco do Brasil", "BB Seguridade"]) {
    await busca.fill(nome);
    await expect(page.getByText("Nenhuma empresa encontrada")).toBeVisible();
  }
  await busca.fill("alpargatas");
  await expect(page.getByRole("checkbox", { name: /Alpargatas.*Têxtil/ })).toBeVisible();
  await busca.fill("");
  await semFalhasCriticas(page);
  await page.screenshot({ path: "test-results/cobertura.png", fullPage: true });

  await page.getByRole("button", { name: "Desmarcar Axia Energia" }).click();
  await page.getByRole("button", { name: "Salvar cobertura" }).click();
  await expect(page.getByText(/Energia elétrica:/)).toBeVisible();

  // critério 4
  await page.getByRole("navigation").getByRole("link", { name: "Números" }).click();
  await expect(page.getByRole("heading", { name: "Números", exact: true })).toBeVisible();
  const nomes = await page.locator("thead th").allInnerTexts();
  const receitas = await page.locator("tbody tr", { hasText: "Receita líquida" }).locator("td").allInnerTexts();
  expect(Object.fromEntries(nomes.slice(1).map((n, i) => [n, receitas[i]]))).toEqual({
    Equatorial: "52.073,8", Energisa: "35.441,4", Neoenergia: "52.633,0", "CPFL Energia": "44.367,8", Copel: "26.116,9", Cemig: "42.751,3",
  });
  await semFalhasCriticas(page);
  await page.screenshot({ path: "test-results/numeros.png", fullPage: true });
});

test("setor pequeno e exercício diferente trazem aviso", async ({ page }) => {
  await login(page, "professor@exemplo.com");
  await page.goto("/cobertura");
  await page.getByLabel("1. Setor").selectOption({ label: "Mineração" });
  await expect(page.getByText(/Este setor tem só \d+ companhias/)).toBeVisible();
  await page.getByLabel("1. Setor").selectOption({ label: "Agronegócio" });
  await page.getByRole("button", { name: "Salvar cobertura" }).click();
  await page.getByRole("navigation").getByRole("link", { name: "Números" }).click();
  await expect(page.getByText("São Martinho: O exercício terminou em 31/03/2025, e não em dezembro.")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 800 });
  await page.screenshot({ path: "test-results/numeros-celular.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
