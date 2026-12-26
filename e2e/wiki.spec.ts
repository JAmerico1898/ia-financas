import { expect, test } from "@playwright/test";
import { login, semFalhasCriticas } from "./auxiliares.ts";

test("percurso do dossiê: gerar, editar, pedir mudança, pesquisar, voltar e sair no meio", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("duda@exemplo.com, edu@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "duda@exemplo.com" })).toBeVisible();

  // quem tem uma entrevista amanhã escolhe o setor e já chega ao dossiê, sem cérebro
  const duda = await (await browser.newContext()).newPage();
  await login(duda, "duda@exemplo.com");
  await duda.getByRole("link", { name: "Tenho entrevista ou reunião amanhã" }).click();
  await expect(duda).toHaveURL(/\/cobertura$/);
  await duda.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
  await duda.getByRole("button", { name: "Salvar cobertura" }).click();
  await expect(duda).toHaveURL(/\/dossie$/);
  await duda.getByRole("link", { name: "Equatorial" }).click();

  // prompt e custo à vista antes de gerar
  await expect(duda.getByRole("textbox", { name: "Prompt", exact: true })).toHaveValue(/dossiê/);
  await expect(duda.getByText(/pode custar, no máximo, US\$ 0,\d\d/)).toBeVisible();
  await duda.getByRole("button", { name: "Gerar dossiê" }).click();
  await expect(duda.getByText("Pesquisando na web...")).toBeVisible();
  await expect(duda.getByText("Texto pronto. Agora revise.")).toBeVisible();

  // critério 5: número com fonte, com [CVM] ou com o aviso
  await expect(duda.locator("mark")).toHaveText(["O consumo cresceu 3% em 2025."]);
  await expect(duda.locator("[data-aviso]")).toHaveText(["sem fonte"]);
  await expect(duda.locator("#fonte-1").getByRole("link", { name: "BCB" })).toHaveAttribute("href", "https://www.bcb.gov.br");
  await expect(duda.getByText("Vou pesquisar.")).toHaveCount(0);

  await duda.getByRole("button", { name: "Editar texto" }).click();
  const campo = duda.getByLabel("Texto da página");
  await campo.fill(`${await campo.inputValue()}\n\nFrase minha.`);
  await semFalhasCriticas(duda);
  await duda.getByRole("button", { name: "Salvar texto" }).click();
  await expect(duda.getByText("Frase minha.")).toBeVisible();

  // mudança sem busca, pesquisa nova e volta de versão
  await duda.getByLabel("O que mudar").fill("Resuma em uma frase");
  await duda.getByRole("button", { name: "Mudar o texto" }).click();
  await expect(duda.getByText("A distribuição subiu 5% em 2025")).toBeVisible();
  await duda.getByLabel("O que mudar").fill("Traga dados novos");
  await duda.getByRole("button", { name: "Pesquisar de novo" }).click();
  await expect(duda.getByText("O consumo cresceu 3% em 2025.")).toBeVisible();
  await duda.getByText("Versões anteriores (3)").click();
  await duda.getByRole("button", { name: "Voltar à versão 2" }).click();
  await expect(duda.getByText("Frase minha.")).toBeVisible();

  // falha: avisa, e o dossiê continua como estava
  await duda.getByLabel("O que mudar").fill("FALHE");
  await duda.getByRole("button", { name: "Mudar o texto" }).click();
  await expect(duda.locator("main [role=alert]")).toContainText("Nada foi descontado");
  await expect(duda.getByText("Frase minha.")).toBeVisible();

  // sair no meio: o texto é salvo mesmo assim
  await duda.goto("/dossie");
  await duda.getByRole("link", { name: "CPFL Energia" }).click();
  await duda.getByRole("button", { name: "Gerar dossiê" }).click();
  await expect(duda.getByText("Pesquisando na web...")).toBeVisible();
  await duda.reload();
  await expect(duda.getByText("O Claude está escrevendo esta página.")).toBeVisible();
  await expect(duda.getByRole("heading", { name: "1. Revise o texto" })).toBeVisible({ timeout: 15_000 });
  await duda.setViewportSize({ width: 390, height: 800 });
  await duda.goto("/wiki/dossie-020010");
  await duda.screenshot({ path: "test-results/dossie-celular.png", fullPage: true });
  expect(await duda.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // critério 14: o mesmo endereço, com outro aluno, não mostra nada da Duda
  const edu = await (await browser.newContext()).newPage();
  await login(edu, "edu@exemplo.com");
  await edu.goto("/wiki/dossie-020010");
  await expect(edu).toHaveURL(/\/cobertura$/);
  await edu.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
  await edu.getByRole("button", { name: "Salvar cobertura" }).click();
  await expect(edu).toHaveURL(/\/dossie$/);
  await edu.goto("/wiki/dossie-020010");
  await expect(edu.getByRole("button", { name: "Gerar dossiê" })).toBeVisible();
  await expect(edu.getByText("Frase minha.")).toHaveCount(0);
  expect((await edu.goto("/wiki/dossie-010456"))!.status()).toBe(404); // empresa fora da cobertura
  expect((await edu.request.post("/wiki/visao/gerar", { data: { modo: "gerar", pedido: "x" } })).status()).toBe(400); // página da versão 1

  // critério 12: sem saldo, recusa e diz por quê
  await page.reload();
  await page.getByLabel("Limite de edu@exemplo.com, em US$").fill("0,01");
  await page.getByRole("button", { name: "Salvar limite de edu@exemplo.com" }).click();
  await expect(page.locator("tr", { hasText: "edu@exemplo.com" }).getByRole("status")).toContainText("Limite salvo");
  await edu.goto("/wiki/dossie-020010");
  await edu.getByRole("button", { name: "Gerar dossiê" }).click();
  await expect(edu.locator("main [role=alert]")).toContainText("Ela não foi feita");
});

test("sem login, a geração é recusada", async ({ request }) => {
  expect((await request.post("/wiki/visao/gerar", { data: { modo: "gerar", pedido: "x" } })).status()).toBe(401);
});

test("dossiê: sai marcado sem páginas aceitas, e é baixado em Word mesmo sem saldo", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("fabi@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "fabi@exemplo.com" })).toBeVisible();

  const fabi = await (await browser.newContext()).newPage();
  await login(fabi, "fabi@exemplo.com");
  await fabi.goto("/cobertura");
  await fabi.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
  await fabi.getByRole("button", { name: "Salvar cobertura" }).click();
  await fabi.getByRole("link", { name: "Dossiê" }).click();
  await expect(fabi.getByText("Ainda não gerado")).toHaveCount(4);
  await semFalhasCriticas(fabi);
  await fabi.getByRole("link", { name: "Equatorial" }).click();
  await expect(fabi.getByRole("heading", { name: "Comentários do aluno" })).toHaveCount(0);
  expect((await fabi.request.get("/wiki/dossie-020010/word")).status()).toBe(404); // ainda sem texto
  await fabi.getByRole("button", { name: "Gerar dossiê" }).click();
  await expect(fabi.getByText("Texto pronto. Agora revise.")).toBeVisible();

  // critério 8
  for (const s of ["Como a empresa ganha dinheiro", "Números e pares", "Riscos"]) await expect(fabi.getByRole("heading", { name: `${s} (não revisado)` })).toBeVisible();
  await expect(fabi.getByRole("heading", { name: "3. Conclua e aprove" })).toHaveCount(0);
  await semFalhasCriticas(fabi);
  await fabi.screenshot({ path: "test-results/dossie.png", fullPage: true });

  // sem saldo, exportar continua funcionando
  await page.getByLabel("Limite de fabi@exemplo.com, em US$").fill("0");
  await page.getByRole("button", { name: "Salvar limite de fabi@exemplo.com" }).click();
  await expect(page.locator("tr", { hasText: "fabi@exemplo.com" }).getByRole("status")).toContainText("Limite salvo");
  const baixar = async (url: string, botao: string, nome: string) => {
    await fabi.goto(url);
    const [arquivo] = await Promise.all([fabi.waitForEvent("download"), fabi.getByRole("link", { name: botao }).click()]);
    expect(arquivo.suggestedFilename()).toBe(nome);
    await arquivo.saveAs(`test-results/${nome}`);
  };
  await baixar("/wiki/dossie-020010", "Baixar em Word", "dossie-equatorial.docx");
  await semFalhasCriticas(fabi);
});

test("sem login, nada é baixado", async ({ request }) => {
  for (const url of ["/wiki/word", "/wiki/dossie-020010/word"]) expect((await request.get(url, { maxRedirects: 0 })).status()).toBe(307);
});
