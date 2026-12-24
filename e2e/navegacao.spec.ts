import { expect, test, type Page } from "@playwright/test";
import { login, semFalhasCriticas } from "./auxiliares.ts";

const barra = (page: Page) => page.locator("header").getByRole("navigation");
const TRILHAS = ["Meu Segundo Cérebro", "Minha Skill", "Meu App"];

test("três trilhas independentes, e a wiki segue de uma página à outra sem voltar", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("nina@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "nina@exemplo.com" })).toBeVisible();

  const nina = await (await browser.newContext()).newPage();
  await login(nina, "nina@exemplo.com");
  await expect(nina.locator("main h2")).toHaveText([...TRILHAS, "Saldo para usar o Claude"]);
  await expect(barra(nina).getByRole("link")).toHaveText(TRILHAS);
  await semFalhasCriticas(nina);
  await nina.screenshot({ path: "test-results/nav-inicio.png", fullPage: true });

  // dentro de uma trilha, as outras duas não aparecem
  for (const [i, nome] of TRILHAS.entries()) {
    await nina.goto("/");
    await nina.getByRole("link", { name: `Começar: ${nome}` }).click();
    await expect(nina.locator("header").getByText(nome, { exact: true })).toBeVisible();
    for (const outra of TRILHAS.filter((t) => t !== nome)) await expect(nina.getByText(outra, { exact: true })).toHaveCount(0);
    await semFalhasCriticas(nina);
    await nina.screenshot({ path: `test-results/nav-trilha-${i + 1}.png`, fullPage: true });
    await nina.getByRole("link", { name: "Trocar de trilha" }).click();
    await expect(nina.getByRole("heading", { name: "Bem-vindo à Oficina" })).toBeVisible();
  }

  await nina.getByRole("link", { name: "Começar: Meu Segundo Cérebro" }).click();
  await nina.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
  await nina.getByRole("button", { name: "Salvar cobertura" }).click();
  await nina.getByRole("link", { name: "Começar: Visão do setor" }).click();
  await nina.getByRole("button", { name: "Gerar página" }).click();
  await expect(nina.getByText("Texto pronto. Agora revise.")).toBeVisible();
  const conclusao = nina.getByLabel("O que isto muda para quem analisa o setor?");
  await conclusao.fill("A tarifa define a receita, então a revisão tarifária vem primeiro na análise.");
  await nina.getByRole("button", { name: "Aprovar página" }).click();
  const continuar = nina.getByRole("link", { name: "Continuar: Como o negócio ganha dinheiro" });
  await expect(continuar).toBeVisible();
  await expect(nina.getByText("Página aprovada.", { exact: true })).toBeVisible();
  await semFalhasCriticas(nina);
  await nina.screenshot({ path: "test-results/nav-aprovada.png", fullPage: true });
  await continuar.click();

  // a página seguinte começa limpa
  await expect(nina).toHaveURL(/\/wiki\/receita$/);
  await expect(nina.getByRole("textbox", { name: "Prompt", exact: true })).toHaveValue(/Como o negócio ganha dinheiro/);
  await nina.getByRole("button", { name: "Gerar página" }).click();
  await expect(nina.getByText("Texto pronto. Agora revise.")).toBeVisible();
  await expect(conclusao).toHaveValue("");

  // até o fim da trilha só com "Próxima"
  const visitadas: string[] = [];
  for (let i = 0; i < 10; i++) {
    await nina.getByRole("link", { name: /^Próxima: / }).click();
    await nina.waitForURL((u) => !visitadas.includes(u.pathname) && u.pathname !== "/wiki/receita");
    visitadas.push(new URL(nina.url()).pathname);
  }
  expect(visitadas.slice(-3)).toEqual(["/comparaveis", "/contrato", "/chat"]);
  await expect(nina.getByRole("link", { name: "Falta fazer: Como o negócio ganha dinheiro" })).toBeVisible();

  // o card retoma do ponto certo
  await nina.goto("/");
  await expect(nina.getByText("2 de 13 passos feitos")).toBeVisible();
  await nina.getByRole("link", { name: "Continuar: Meu Segundo Cérebro" }).click();
  await expect(nina).toHaveURL(/\/wiki\/receita$/);

  await nina.setViewportSize({ width: 390, height: 800 });
  for (const [i, url] of ["/", "/wiki/visao", "/meu-app"].entries()) {
    await nina.goto(url);
    await nina.screenshot({ path: `test-results/nav-celular-${i + 1}.png`, fullPage: true });
    expect(await nina.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await nina.locator("main a").evaluateAll((l) => l.filter((a) => a.clientWidth > 0 && a.scrollWidth > a.clientWidth).map((a) => a.textContent))).toEqual([]); // texto não vaza do botão
  }
});
