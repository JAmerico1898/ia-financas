import { expect, test } from "@playwright/test";
import { login, semFalhasCriticas } from "./auxiliares.ts";

test("percurso da wiki: gerar, editar, pedir mudança, pesquisar, voltar, concluir e aprovar", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("duda@exemplo.com, edu@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "duda@exemplo.com" })).toBeVisible();

  const duda = await (await browser.newContext()).newPage();
  await login(duda, "duda@exemplo.com");
  await duda.goto("/wiki");
  await expect(duda).toHaveURL(/\/cobertura$/);
  await duda.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
  await duda.getByRole("button", { name: "Salvar cobertura" }).click();
  await expect(duda).toHaveURL(/\/wiki$/);
  await expect(duda.getByText("0 de 9 páginas aprovadas")).toBeVisible();
  await semFalhasCriticas(duda);
  await duda.screenshot({ path: "test-results/wiki-indice.png", fullPage: true });
  await duda.getByRole("link", { name: "Visão do setor", exact: true }).click();

  // prompt e custo à vista antes de gerar
  await expect(duda.getByRole("textbox", { name: "Prompt", exact: true })).toHaveValue(/setor de energia elétrica no Brasil.*quem regula cada um/);
  await expect(duda.getByText(/pode custar, no máximo, US\$ 0,4\d/)).toBeVisible();
  await semFalhasCriticas(duda);
  await duda.screenshot({ path: "test-results/wiki-prompt.png", fullPage: true });
  await duda.getByRole("button", { name: "Gerar página" }).click();
  await expect(duda.getByText("Pesquisando na web...")).toBeVisible();
  await expect(duda.getByText("Texto pronto. Agora revise.")).toBeVisible();

  // critério 5: número com fonte, com [CVM] ou com o aviso
  await expect(duda.locator("mark")).toHaveText(["O consumo cresceu 3% em 2025."]);
  await expect(duda.locator("[data-aviso]")).toHaveText(["sem fonte"]);
  await expect(duda.locator("#fonte-1").getByRole("link", { name: "ANEEL" })).toHaveAttribute("href", "https://www.gov.br/aneel");
  await expect(duda.getByText("Vou pesquisar.")).toHaveCount(0);
  await semFalhasCriticas(duda);
  await duda.screenshot({ path: "test-results/wiki-pagina.png", fullPage: true });

  // critério 6: o botão não funciona sem a conclusão
  const aprovar = duda.getByRole("button", { name: "Aprovar página" });
  const conclusao = duda.getByLabel("O que isto muda para quem analisa o setor?");
  await expect(aprovar).toBeDisabled();
  await conclusao.fill("Curta demais");
  await expect(aprovar).toBeDisabled();
  await conclusao.fill("A tarifa define a receita, então a revisão tarifária vem primeiro na análise.");
  await aprovar.click();
  await expect(duda.getByText("Página aprovada.", { exact: true })).toBeVisible();
  await expect(duda.getByText("Aprovada", { exact: true })).toBeVisible();

  // critério 7: editar devolve para revisão
  await duda.getByRole("button", { name: "Editar texto" }).click();
  const campo = duda.getByLabel("Texto da página");
  await campo.fill(`${await campo.inputValue()}\n\nFrase minha.`);
  await semFalhasCriticas(duda);
  await duda.getByRole("button", { name: "Salvar texto" }).click();
  await expect(duda.getByText("Frase minha.")).toBeVisible();
  await expect(duda.getByText("Em revisão", { exact: true })).toBeVisible();
  await expect(conclusao).toHaveValue(/A tarifa define a receita/); // a conclusão não se perde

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

  // falha: avisa, e a página continua como estava
  await duda.getByLabel("O que mudar").fill("FALHE");
  await duda.getByRole("button", { name: "Mudar o texto" }).click();
  await expect(duda.locator("main [role=alert]")).toContainText("Nada foi descontado");
  await expect(duda.getByText("Frase minha.")).toBeVisible();

  // sair no meio: o texto é salvo mesmo assim
  await duda.goto("/wiki/drivers");
  await duda.getByRole("button", { name: "Gerar página" }).click();
  await expect(duda.getByText("Pesquisando na web...")).toBeVisible();
  await duda.goto("/wiki/drivers");
  await expect(duda.getByText("O Claude está escrevendo esta página.")).toBeVisible();
  await expect(duda.getByRole("heading", { name: "1. Revise o texto" })).toBeVisible({ timeout: 15_000 });

  await duda.goto("/");
  await expect(duda.getByText("1 de 13 passos feitos")).toBeVisible();
  await expect(duda.getByText("A seguir: Visão do setor")).toBeVisible();
  await duda.screenshot({ path: "test-results/inicio.png", fullPage: true });
  await duda.setViewportSize({ width: 390, height: 800 });
  await duda.goto("/wiki/visao");
  await duda.screenshot({ path: "test-results/wiki-celular.png", fullPage: true });
  expect(await duda.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // critério 14: o mesmo endereço, com outro aluno, não mostra nada da Duda
  const edu = await (await browser.newContext()).newPage();
  await login(edu, "edu@exemplo.com");
  await edu.goto("/wiki/visao");
  await expect(edu).toHaveURL(/\/cobertura$/);
  await edu.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
  await edu.getByRole("button", { name: "Salvar cobertura" }).click();
  await expect(edu).toHaveURL(/\/wiki$/);
  await edu.goto("/wiki/visao");
  await expect(edu.getByRole("button", { name: "Gerar página" })).toBeVisible();
  await expect(edu.getByText("Frase minha.")).toHaveCount(0);
  expect((await edu.goto("/wiki/empresa-010456"))!.status()).toBe(404); // empresa fora da cobertura

  // critério 12: sem saldo, recusa e diz por quê
  await page.reload();
  await page.getByLabel("Limite de edu@exemplo.com, em US$").fill("0,01");
  await page.getByRole("button", { name: "Salvar limite de edu@exemplo.com" }).click();
  await expect(page.locator("tr", { hasText: "edu@exemplo.com" }).getByRole("status")).toContainText("Limite salvo");
  await edu.goto("/wiki/visao");
  await edu.getByRole("button", { name: "Gerar página" }).click();
  await expect(edu.locator("main [role=alert]")).toContainText("Ela não foi feita");
});

test("sem login, a geração é recusada", async ({ request }) => {
  expect((await request.post("/wiki/visao/gerar", { data: { modo: "gerar", pedido: "x" } })).status()).toBe(401);
});

test("dossiê: sai marcado sem páginas aprovadas, e tudo é baixado em Word mesmo sem saldo", async ({ page, browser }) => {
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
  await expect(fabi.getByText("Você ainda não escreveu suas conclusões.")).toBeVisible();
  await expect(fabi.getByRole("link", { name: "Ir para a wiki" })).toHaveAttribute("href", "/wiki");
  expect((await fabi.request.get("/wiki/dossie-020010/word")).status()).toBe(404); // ainda sem texto
  expect((await fabi.request.get("/wiki/word")).status()).toBe(404);
  await fabi.getByRole("button", { name: "Gerar dossiê" }).click();
  await expect(fabi.getByText("Texto pronto. Agora revise.")).toBeVisible();

  // critério 8
  for (const s of ["Como a empresa ganha dinheiro", "Números e pares", "Riscos"]) await expect(fabi.getByRole("heading", { name: `${s} (não revisado)` })).toBeVisible();
  await expect(fabi.getByRole("heading", { name: "3. Conclua e aprove" })).toHaveCount(0);
  await semFalhasCriticas(fabi);
  await fabi.screenshot({ path: "test-results/dossie.png", fullPage: true });

  await fabi.goto("/wiki/visao");
  await fabi.getByRole("button", { name: "Gerar página" }).click();
  await expect(fabi.getByText("Texto pronto. Agora revise.")).toBeVisible();
  await fabi.getByLabel("O que isto muda para quem analisa o setor?").fill("A tarifa define a receita, então a revisão tarifária vem primeiro na análise.");
  await fabi.getByRole("button", { name: "Aprovar página" }).click();
  await expect(fabi.getByText("Página aprovada.", { exact: true })).toBeVisible();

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
  await expect(fabi.getByText("A tarifa define a receita")).toBeVisible(); // a conclusão entrou sem gerar de novo
  await baixar("/wiki", "Baixar a wiki em Word", "wiki-energia-eletrica.docx");
  await semFalhasCriticas(fabi);
});

test("sem login, nada é baixado", async ({ request }) => {
  for (const url of ["/wiki/word", "/wiki/visao/word"]) expect((await request.get(url, { maxRedirects: 0 })).status()).toBe(307);
});
