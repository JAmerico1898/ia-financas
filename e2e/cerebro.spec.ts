import { expect, test, type Page } from "@playwright/test";
import { login, semFalhasCriticas } from "./auxiliares.ts";
import { PAGINAS, pdfDe } from "./respostas/contrato.ts";

const alerta = (page: Page) => page.locator("main [role=alert]").filter({ visible: true });
const CONFIRMACAO = "Não há dados confidenciais, de cliente, de empregador, de saúde nem dados pessoais de terceiros";
const cabeNaTela = async (page: Page, foto: string) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.screenshot({ path: `test-results/${foto}`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
};

test("assunto e fontes: procurar, guardar, colar, enviar PDF e retirar", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("sofia.cerebro@exemplo.com, tito.cerebro@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "sofia.cerebro@exemplo.com" })).toBeVisible();

  const sofia = await (await browser.newContext()).newPage();
  await login(sofia, "sofia.cerebro@exemplo.com");
  await sofia.goto("/cerebro/fontes"); // sem cérebro, volta ao primeiro passo
  await expect(sofia).toHaveURL(/\/cerebro\/assunto$/);
  await expect(sofia.locator("header nav li")).toHaveCount(7);
  await semFalhasCriticas(sofia);

  // o erro não apaga o que foi escrito
  await sofia.getByLabel("2. Sobre o que é?").fill("Sono e memória");
  await sofia.getByRole("button", { name: "Criar meu cérebro" }).click();
  await expect(alerta(sofia)).toHaveText("Escolha um ponto de partida.");
  await sofia.getByLabel("Outro assunto").check();
  await sofia.getByRole("button", { name: "Criar meu cérebro" }).click();
  await expect(alerta(sofia)).toHaveText("Escreva para que você vai usar.");
  await expect(sofia.getByLabel("2. Sobre o que é?")).toHaveValue("Sono e memória");
  await sofia.getByLabel("3. Para que você vai usar?").fill("Preparar uma aula");
  await semFalhasCriticas(sofia);
  await sofia.screenshot({ path: "test-results/cerebro-assunto.png", fullPage: true });
  await cabeNaTela(sofia, "cerebro-assunto-celular.png");
  await sofia.getByRole("button", { name: "Criar meu cérebro" }).click();
  await expect(sofia).toHaveURL(/\/cerebro\/fontes$/);
  await expect(sofia.getByText("0 de 10 fontes. Faltam 3 para seguir.")).toBeVisible();
  await semFalhasCriticas(sofia);

  // procurar: custo à vista; endereço que não veio da busca não aparece
  await expect(sofia.getByText(/Esta busca custa, no máximo, US\$ 0,\d\d/)).toBeVisible();
  const procurar = sofia.getByRole("button", { name: "Procurar", exact: true });
  await expect(procurar).toBeDisabled();
  await sofia.getByLabel("O que procurar?").fill("FALHE");
  await procurar.click();
  await expect(alerta(sofia)).toContainText("Nada foi descontado");
  await sofia.getByLabel("O que procurar?").fill("estudos sobre sono e memória");
  await procurar.click();
  await expect(sofia.getByText("4 páginas encontradas.")).toBeVisible();
  await expect(sofia.getByText("Página inventada")).toHaveCount(0);
  await expect(sofia.getByText(/PDF: custa mais que uma página/)).toHaveCount(1);
  for (const t of ["Revisão sobre sono", "Guia oficial do sono", "Notícia fechada"]) await sofia.getByRole("checkbox", { name: t }).check();
  await expect(sofia.getByText(/no máximo, US\$ 0,51/).filter({ visible: true })).toBeVisible();
  await semFalhasCriticas(sofia);
  await sofia.screenshot({ path: "test-results/cerebro-sugestoes.png", fullPage: true });

  // o texto que a tela esconde continua lá quando se troca de forma
  await sofia.getByLabel("Colar um texto").check();
  await sofia.getByLabel("Procurar na internet").check();
  await sofia.getByRole("button", { name: "Guardar 3 fontes" }).click();
  await expect(sofia.getByText("Guardada", { exact: true })).toHaveCount(2);
  await expect(alerta(sofia)).toContainText("O site não deixou o app ler esta página. Abra o endereço e cole o texto ou envie o PDF.");
  await expect(sofia.getByText("2 de 10 fontes. Falta 1 para seguir.")).toBeVisible();
  const fonte = (titulo: string) => sofia.getByRole("listitem").filter({ has: sofia.getByRole("heading", { name: titulo }) });
  await expect(fonte("Revisão sobre sono")).toContainText(/Artigo · guardada em \d\d\/\d\d\/\d{4} · 3 mil letras/);
  await expect(fonte("Revisão sobre sono")).toContainText("Resumo automático: A página resume o que se sabe");
  await expect(fonte("Revisão sobre sono")).toContainText("Começo do texto: # Sono e memória Veja o estudo.");

  // colar uma anotação: só com a confirmação
  await sofia.getByLabel("Colar um texto").check();
  await sofia.getByLabel("Título", { exact: true }).fill("Minha anotação");
  await sofia.getByLabel("Texto", { exact: true }).fill("Perguntar à turma quantas horas cada um dorme.");
  const guardarTexto = sofia.getByRole("button", { name: "Guardar o texto" });
  await expect(guardarTexto).toBeDisabled();
  await sofia.getByLabel(CONFIRMACAO).filter({ visible: true }).check();
  await semFalhasCriticas(sofia);
  await guardarTexto.click();
  await expect(sofia.getByText("3 de 10 fontes", { exact: true })).toBeVisible();
  await expect(sofia.getByText(/Fonte guardada\. Esta fonte ficou quase sem texto/)).toBeVisible();
  await expect(fonte("Minha anotação")).toContainText("Anotação minha");
  await expect(fonte("Minha anotação")).toContainText("Quase sem texto");
  await expect(fonte("Minha anotação")).not.toContainText("Resumo automático");

  // PDF: o aluno escolhe as páginas, vê o começo e confirma
  await sofia.getByLabel("Enviar um PDF").check();
  const arquivo = (name: string, buffer: Buffer) => ({ name, mimeType: "application/pdf", buffer });
  await sofia.getByLabel("Arquivo PDF").setInputFiles(arquivo("escaneado.pdf", pdfDe([[], []])));
  await expect(alerta(sofia)).toContainText("escaneado");
  await sofia.getByLabel("Arquivo PDF").setInputFiles(arquivo("longo.pdf", pdfDe(Array.from({ length: 120 }, (_, i) => [`Trecho ${i + 1} do relatório`, ...PAGINAS[1]]))));
  await expect(sofia.getByLabel(/^Páginas/)).toHaveValue("1-100");
  await sofia.getByLabel(/^Páginas/).fill("1-120");
  await expect(sofia.getByText("São até 100 páginas por PDF, e você escolheu 120.")).toBeVisible();
  await sofia.getByLabel(/^Páginas/).fill("101-120, 7");
  await expect(sofia.getByText(/^Trecho 7 do relatório/)).toBeVisible();
  const guardarPdf = sofia.getByRole("button", { name: "Guardar o PDF" });
  await expect(guardarPdf).toBeDisabled();
  await sofia.getByLabel(CONFIRMACAO).filter({ visible: true }).check();
  await semFalhasCriticas(sofia);
  await sofia.screenshot({ path: "test-results/cerebro-pdf.png", fullPage: true });
  await guardarPdf.click();
  await expect(fonte("longo")).toContainText("Texto cortado");
  await expect(sofia.getByText("4 de 10 fontes")).toBeVisible();

  // endereço repetido
  await sofia.getByLabel("Colar um endereço").check();
  await sofia.getByLabel("Endereço da página ou do PDF").fill("https://saude.example.gov/guia#parte-2");
  await semFalhasCriticas(sofia);
  await sofia.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(sofia.getByText('Este endereço já está nas suas fontes, como "Guia oficial do sono".')).toBeVisible();

  // retirar mostra antes o que muda
  await sofia.getByRole("button", { name: "Retirar longo" }).click();
  await expect(sofia.getByText(/Nenhuma página cita esta fonte/)).toBeVisible();
  await semFalhasCriticas(sofia);
  await sofia.getByRole("button", { name: "Retirar a fonte" }).click();
  await expect(sofia.getByText("3 de 10 fontes", { exact: true })).toBeVisible();
  await expect(fonte("longo")).toHaveCount(0);
  await expect(sofia.getByText("Trilha concluída")).toHaveCount(0); // 2 de 7 passos
  await sofia.reload();
  await semFalhasCriticas(sofia);
  await sofia.screenshot({ path: "test-results/cerebro-fontes.png", fullPage: true });
  await cabeNaTela(sofia, "cerebro-fontes-celular.png");

  // a confirmação é conferida no servidor, e o tipo da CVM não vem do navegador
  const direto = async (dados: object) => (await sofia.request.post("/cerebro/fontes/guardar", { data: { titulo: "x", tipo: "artigo", texto: "abc", confirmou: true, ...dados } })).json();
  expect((await direto({ confirmou: false })).aviso).toContain("Marque que não há dados confidenciais");
  expect((await direto({ tipo: "cvm" })).ok).toBe(false);

  // outro aluno não vê nada disso, e apagar recomeça
  const tito = await (await browser.newContext()).newPage();
  await login(tito, "tito.cerebro@exemplo.com");
  await tito.goto("/cerebro");
  await expect(tito.getByRole("button", { name: "Criar meu cérebro" })).toBeVisible();
  await tito.getByLabel("Tema de pesquisa").check();
  await tito.getByLabel("2. Sobre o que é?").fill("Outro tema");
  await tito.getByLabel("3. Para que você vai usar?").fill("Estudar");
  await tito.getByRole("button", { name: "Criar meu cérebro" }).click();
  await expect(tito.getByText("0 de 10 fontes")).toBeVisible();
  await tito.goto("/cerebro/assunto");
  await expect(tito.getByText("Outro tema")).toBeVisible();
  await semFalhasCriticas(tito);
  tito.once("dialog", (d) => d.accept());
  await tito.getByRole("button", { name: "Apagar e recomeçar" }).click();
  await expect(tito.getByRole("button", { name: "Criar meu cérebro" })).toBeVisible();
});

test("sem login, nada do cérebro responde", async ({ request }) => {
  for (const url of ["/cerebro/fontes/procurar", "/cerebro/fontes/guardar"]) expect((await request.post(url, { data: {} })).status(), url).toBe(401);
  for (const url of ["/cerebro", "/cerebro/assunto", "/cerebro/fontes"]) expect((await request.get(url, { maxRedirects: 0 })).status(), url).toBe(307);
});
