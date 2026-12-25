import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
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

test("estrutura: propor, editar, regras e aprovar", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("vera.cerebro@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "vera.cerebro@exemplo.com" })).toBeVisible();
  const vera = await (await browser.newContext()).newPage();
  await login(vera, "vera.cerebro@exemplo.com");
  await vera.goto("/cerebro");
  await vera.getByLabel("Outro assunto").check();
  await vera.getByLabel("2. Sobre o que é?").fill("Sono e memória");
  await vera.getByLabel("3. Para que você vai usar?").fill("Preparar uma aula");
  await vera.getByRole("button", { name: "Criar meu cérebro" }).click();
  await expect(vera).toHaveURL(/\/cerebro\/fontes$/);

  // sem fontes, a tela manda de volta
  await vera.goto("/cerebro/estrutura");
  await expect(vera.getByText("Guarde pelo menos 3 para começar.")).toBeVisible();
  await semFalhasCriticas(vera);
  expect(await (await vera.request.post("/cerebro/estrutura/propor")).json()).toMatchObject({ ok: false });
  for (const titulo of ["Artigo um", "Artigo dois", "Artigo três"]) {
    const r = await vera.request.post("/cerebro/fontes/guardar", { data: { titulo, tipo: "artigo", texto: "O sono consolida a memória. ".repeat(80), confirmou: true } });
    expect((await r.json()).ok).toBe(true);
  }

  // propor: custo à vista; recarregar no meio não perde nada
  await vera.goto("/cerebro"); // leva ao passo que falta
  await expect(vera).toHaveURL(/\/cerebro\/estrutura$/);
  await expect(vera.getByText(/Esta proposta custa, no máximo, US\$ 0,\d\d/)).toBeVisible();
  await expect(vera.getByRole("button", { name: "Aprovar a estrutura" })).toBeDisabled();
  await vera.getByRole("button", { name: "Propor a estrutura" }).click();
  await expect(vera.getByText("O Claude está montando a estrutura.")).toBeVisible();
  await vera.reload();
  const titulos = vera.locator("main ol h3");
  await expect(titulos).toHaveText(["Visão geral", "Fases do sono", "Memória", "O que fazer na aula", "Perguntas em aberto"], { timeout: 15_000 });
  const regras = vera.getByLabel("Suas regras");
  await expect(regras).toHaveValue(/Preparar uma aula sobre sono/);
  await expect(vera.getByText("Toda afirmação de fato aponta para uma fonte de raw/.")).toBeVisible();
  await expect(vera.getByText("inventada")).toHaveCount(0);
  await semFalhasCriticas(vera);
  await vera.screenshot({ path: "test-results/cerebro-estrutura.png", fullPage: true });

  // editar uma página; com a edição aberta, não aprova
  await vera.getByRole("button", { name: "Editar Memória" }).click();
  await expect(vera.getByText("Salve ou cancele a página em edição antes de aprovar.")).toBeVisible();
  await expect(vera.getByRole("button", { name: "Aprovar a estrutura" })).toBeDisabled();
  const edicao = vera.getByRole("form", { name: "Editar Memória" });
  await edicao.getByLabel("Título").fill("Memória e aprendizado");
  await edicao.getByLabel("Artigo um").check();
  await semFalhasCriticas(vera);
  await vera.screenshot({ path: "test-results/cerebro-estrutura-edicao.png", fullPage: true });
  await edicao.getByRole("button", { name: "Salvar página" }).click();
  await expect(vera.locator("main ol > li", { hasText: "Memória e aprendizado" })).toContainText("Fontes: Artigo um; Artigo três");

  // mudar de lugar, retirar e acrescentar
  await vera.getByRole("button", { name: "Subir Memória e aprendizado" }).click();
  await expect(titulos).toHaveText(["Visão geral", "Memória e aprendizado", "Fases do sono", "O que fazer na aula", "Perguntas em aberto"]);
  await vera.getByRole("button", { name: "Retirar O que fazer na aula" }).click();
  await expect(titulos).toHaveCount(4);
  await vera.getByRole("button", { name: "Acrescentar página" }).click();
  const nova = vera.getByRole("form", { name: "Página nova" });
  await nova.getByLabel("Título").fill("Roteiro");
  await nova.getByLabel("Pergunta que a página responde").fill("Em que ordem a aula segue?");
  await nova.getByRole("button", { name: "Salvar página" }).click();
  await expect(titulos).toHaveText(["Visão geral", "Memória e aprendizado", "Fases do sono", "Perguntas em aberto", "Roteiro"]);
  await expect(vera.getByText(/Sem fonte marcada/)).toHaveCount(1);

  // regras: salvar antes de aprovar
  await regras.fill("## Objetivo\nMinha regra");
  await expect(vera.getByText("Salve as regras antes de aprovar.")).toBeVisible();
  await vera.getByRole("button", { name: "Salvar regras" }).click();
  await expect(vera.getByText("Salve as regras antes de aprovar.")).toHaveCount(0);
  await vera.getByRole("button", { name: "Aprovar a estrutura" }).click();
  await expect(vera.getByText(/^Estrutura aprovada\./)).toBeVisible();
  await vera.reload();
  await expect(regras).toHaveValue("## Objetivo\nMinha regra");
  await expect(vera.locator("header nav li", { hasText: "Estrutura" })).toContainText("(feito)");
  await semFalhasCriticas(vera);
  await vera.screenshot({ path: "test-results/cerebro-estrutura-aprovada.png", fullPage: true });
  await cabeNaTela(vera, "cerebro-estrutura-celular.png");

  // propor de novo avisa o que troca; recusar não muda nada
  vera.once("dialog", (d) => d.dismiss());
  await vera.getByRole("button", { name: "Propor de novo" }).click();
  await expect(titulos).toHaveCount(5);
  await expect(vera.getByText(/^Estrutura aprovada\./)).toBeVisible();
});

test("páginas: escrever todas, citação, o que falta, editar, mudar e aceitar", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("lia.cerebro@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "lia.cerebro@exemplo.com" })).toBeVisible();
  const lia = await (await browser.newContext()).newPage();
  await login(lia, "lia.cerebro@exemplo.com");
  await lia.goto("/cerebro");
  await lia.getByLabel("Outro assunto").check();
  await lia.getByLabel("2. Sobre o que é?").fill("Sono e memória");
  await lia.getByLabel("3. Para que você vai usar?").fill("Preparar uma aula");
  await lia.getByRole("button", { name: "Criar meu cérebro" }).click();
  await expect(lia).toHaveURL(/\/cerebro\/fontes$/);
  await lia.goto("/cerebro/paginas"); // ainda sem lista
  await expect(lia.getByRole("link", { name: "Ir para a estrutura" })).toBeVisible();
  await semFalhasCriticas(lia);
  for (const titulo of ["Artigo um", "Artigo dois", "Artigo três"]) {
    const texto = Array.from({ length: 30 }, (_, i) => `Parágrafo ${i + 1} de ${titulo}: <b>o sono</b> consolida a memória [9]. ${"Dormir ajuda a lembrar. ".repeat(12)}`).join("\n\n");
    expect((await (await lia.request.post("/cerebro/fontes/guardar", { data: { titulo, tipo: "artigo", texto, confirmou: true } })).json()).ok).toBe(true);
  }
  expect((await (await lia.request.post("/cerebro/estrutura/propor")).json()).ok).toBe(true);

  // lista à vista, mas só escreve depois da aprovação
  await lia.goto("/cerebro/paginas");
  await expect(lia.getByText("Aprove a estrutura antes de escrever as páginas.")).toBeVisible();
  await expect(lia.getByRole("button", { name: /^Escrever/ })).toHaveCount(0);
  await lia.goto("/cerebro/levar");
  await expect(lia.getByText("As suas regras só vão na pasta depois que você aprovar a estrutura.")).toBeVisible();
  await semFalhasCriticas(lia);
  await lia.goto("/cerebro/estrutura");
  await lia.getByRole("button", { name: "Retirar Perguntas em aberto" }).click();
  await expect(lia.locator("main ol h3")).toHaveCount(4);
  await lia.getByRole("button", { name: "Aprovar a estrutura" }).click();
  await expect(lia.getByText(/^Estrutura aprovada\./)).toBeVisible();

  // escrever todas, até 3 por vez; recarregar no meio; continuar
  await lia.goto("/cerebro"); // leva ao passo que falta
  await expect(lia).toHaveURL(/\/cerebro\/paginas$/);
  await expect(lia.getByText(/no máximo, US\$ 0,\d\d/)).toBeVisible();
  await semFalhasCriticas(lia);
  const item = (titulo: string) => lia.locator("main ul > li").filter({ has: lia.getByRole("heading", { name: titulo, exact: true }) });
  const escrevendo = lia.locator("main ul > li").getByText("Escrevendo...", { exact: true });
  await lia.getByRole("button", { name: "Escrever todas (4)" }).click();
  await expect(escrevendo).toHaveCount(3);
  await lia.screenshot({ path: "test-results/cerebro-paginas-escrevendo.png", fullPage: true });
  await lia.reload(); // as três em andamento continuam; a quarta não começou
  await expect(lia.locator("main ul > li").getByText("Não revisada", { exact: true })).toHaveCount(3, { timeout: 20_000 });
  await expect(item("O que fazer na aula")).toContainText("Não escrita");
  await expect(lia.getByText("0 de 4 páginas aceitas")).toBeVisible();
  await lia.getByRole("button", { name: "Escrever a que falta" }).click();
  await expect(lia.locator("main ul > li").getByText("Não revisada", { exact: true })).toHaveCount(4, { timeout: 15_000 });
  await expect(lia.getByRole("button", { name: /^Escrever/ })).toHaveCount(0);
  await expect(item("Memória")).toContainText("1 trecho sem fonte");
  await semFalhasCriticas(lia);

  // a página: link para outra página, frase com número sem fonte e citação que abre o trecho
  await lia.getByRole("link", { name: "Memória", exact: true }).click();
  await expect(lia).toHaveURL(/\/cerebro\/paginas\/memoria$/);
  await expect(lia.getByRole("heading", { level: 1, name: "Memória" })).toBeVisible();
  await expect(lia.locator("mark")).toHaveText(["Adultos dormem 7 horas."]);
  await lia.getByRole("button", { name: "Fonte 1" }).first().click();
  const painel = lia.getByRole("dialog");
  await expect(painel).toContainText("Artigo três");
  await expect(painel).toContainText(/Artigo · guardada em \d\d\/\d\d\/\d{4} · trecho 2/);
  await expect(painel.locator("mark")).toContainText("<b>o sono</b> consolida a memória [9]"); // texto puro
  await expect(painel.locator("mark b, mark a")).toHaveCount(0);
  await semFalhasCriticas(lia);
  await lia.screenshot({ path: "test-results/cerebro-citacao.png" });
  await lia.setViewportSize({ width: 390, height: 800 });
  await lia.screenshot({ path: "test-results/cerebro-citacao-celular.png" });
  await lia.setViewportSize({ width: 1280, height: 800 });
  await lia.keyboard.press("Escape");
  await expect(painel).toBeHidden();
  await expect(lia.getByRole("button", { name: "Fonte 1" }).first()).toBeFocused();
  await semFalhasCriticas(lia);
  await lia.screenshot({ path: "test-results/cerebro-pagina.png", fullPage: true });
  await cabeNaTela(lia, "cerebro-pagina-celular.png");

  // o que falta leva às fontes, com o pedido pronto
  await expect(lia.getByRole("heading", { name: "O que falta" })).toBeVisible();
  await lia.getByRole("link", { name: /^Procurar uma fonte/ }).click();
  await expect(lia).toHaveURL(/\/cerebro\/fontes\?procurar=/);
  await expect(lia.getByLabel("O que procurar?")).toHaveValue("Memória: O efeito em crianças é");
  await lia.goBack();
  await lia.locator("article").getByRole("link", { name: "Visão geral" }).click();
  await expect(lia).toHaveURL(/\/cerebro\/paginas\/visao-geral$/);
  await lia.goto("/cerebro/paginas/memoria");

  // aceitar sem comentário; editar devolve para revisão; o erro fica à vista
  await lia.getByRole("button", { name: "Aceitar", exact: true }).click();
  await expect(lia.getByText("Aceita", { exact: true })).toBeVisible();
  await lia.getByRole("button", { name: "Editar texto" }).click();
  const editor = lia.getByLabel("Texto da página");
  await expect(editor).toHaveValue(/consolida a memória \[1\]/);
  await editor.fill("Texto meu [1]. O efeito é [sem fonte].");
  await semFalhasCriticas(lia);
  await lia.getByRole("button", { name: "Salvar texto" }).click();
  await expect(lia.locator("article")).toContainText("Texto meu [1]");
  await expect(lia.getByText("Não revisada", { exact: true })).toBeVisible();

  // pedir uma mudança: custo à vista, falha não perde o pedido
  await expect(lia.getByText(/Esta mudança custa, no máximo, US\$ 0,\d\d/)).toBeVisible();
  await lia.getByLabel("O que mudar").fill("FALHE");
  await lia.getByRole("button", { name: "Mudar o texto" }).click();
  await expect(alerta(lia)).toContainText("Nada foi descontado");
  await expect(lia.getByLabel("O que mudar")).toHaveValue("FALHE");
  await lia.getByLabel("O que mudar").fill("Encurte");
  await lia.getByRole("button", { name: "Mudar o texto" }).click();
  await expect(lia.locator("article")).toContainText("Texto mudado [1]");
  await lia.getByText("Versões anteriores (2)").click();
  await lia.getByRole("button", { name: "Voltar à versão 1" }).click();
  await expect(lia.locator("article")).toContainText("consolida a memória [1]");
  await semFalhasCriticas(lia);

  // levar antes de revisar: a tela diz o que sai marcado
  await lia.goto("/cerebro/levar");
  await expect(lia.getByRole("status")).toHaveText("Vão na pasta: 4 páginas escritas.");
  await expect(lia.getByText("4 páginas saem marcadas como “não revisada”.")).toBeVisible();
  await semFalhasCriticas(lia);
  await lia.screenshot({ path: "test-results/cerebro-levar-revisar.png", fullPage: true });

  // aceitar as marcadas
  await lia.goto("/cerebro/paginas");
  await lia.getByRole("checkbox", { name: "Marcar Visão geral" }).check();
  await lia.getByRole("button", { name: "Aceitar a marcada" }).click();
  await expect(lia.getByText("1 de 4 páginas aceitas")).toBeVisible();
  await lia.getByRole("button", { name: "Marcar todas" }).click();
  await lia.getByRole("button", { name: "Aceitar as 3 marcadas" }).click();
  await expect(lia.getByText("4 de 4 páginas aceitas")).toBeVisible();
  await expect(lia.locator("header nav li", { hasText: "Páginas" })).toContainText("(feito)");
  await semFalhasCriticas(lia);
  await lia.screenshot({ path: "test-results/cerebro-paginas.png", fullPage: true });
  await cabeNaTela(lia, "cerebro-paginas-celular.png");

  // levar: a pasta e o Word, sem custo; baixar completa o passo
  await lia.goto("/cerebro"); // leva ao passo que falta
  await expect(lia).toHaveURL(/\/cerebro\/nova-fonte$/);
  await lia.goto("/cerebro/levar");
  await expect(lia.getByText(/saem marcadas/)).toHaveCount(0);
  await expect(lia.locator("header nav li", { hasText: "Levar" })).not.toContainText("(feito)");
  const baixar = async (nome: string) => {
    const [arquivo] = await Promise.all([lia.waitForEvent("download"), lia.getByRole("link", { name: nome }).click()]);
    await arquivo.saveAs(`test-results/${arquivo.suggestedFilename()}`);
    return arquivo.suggestedFilename();
  };
  expect(await baixar("Baixar as páginas em Word")).toBe("meu-segundo-cerebro.docx");
  expect(await baixar("Baixar meu cérebro")).toBe("meu-cerebro.zip");
  const pasta = unzipSync(readFileSync("test-results/meu-cerebro.zip"));
  expect(Object.keys(pasta)).toEqual(expect.arrayContaining(["COMECE_AQUI.md", "CLAUDE.md", "index.md", "log.md", "wiki/memoria.md", ".claude/skills/nova-fonte/SKILL.md"].map((c) => `meu-cerebro/${c}`)));
  expect(strFromU8(pasta["meu-cerebro/wiki/memoria.md"])).toMatch(/consolida a memória \[\[1\]\]\(\.\.\/raw\/[\w-]+artigo-tres\.md#trecho-2\)/);
  await lia.reload();
  await expect(lia.locator("header nav li", { hasText: "Levar" })).toContainText("(feito)");
  await semFalhasCriticas(lia);
  await lia.screenshot({ path: "test-results/cerebro-levar.png", fullPage: true });
  await cabeNaTela(lia, "cerebro-levar-celular.png");
  expect((await lia.request.get("/cerebro/paginas/nao-existe")).status()).toBe(404);
  expect((await lia.request.post("/cerebro/paginas/memoria/gerar", { data: { modo: "outro" } })).status()).toBe(400);
});

test("nova fonte: plano, propostas, antes e agora, aceitar uma, recusar outra e registro", async ({ page, browser }) => {
  test.setTimeout(150_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("nina.cerebro@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "nina.cerebro@exemplo.com" })).toBeVisible();
  const nina = await (await browser.newContext()).newPage();
  await login(nina, "nina.cerebro@exemplo.com");
  await nina.goto("/cerebro/nova-fonte"); // sem cérebro, volta ao primeiro passo
  await expect(nina).toHaveURL(/\/cerebro\/assunto$/);
  await nina.getByLabel("Outro assunto").check();
  await nina.getByLabel("2. Sobre o que é?").fill("Sono e memória");
  await nina.getByLabel("3. Para que você vai usar?").fill("Preparar uma aula");
  await nina.getByRole("button", { name: "Criar meu cérebro" }).click();
  await expect(nina).toHaveURL(/\/cerebro\/fontes$/);
  const guardar = async (titulo: string) => {
    const texto = Array.from({ length: 30 }, (_, i) => `Parágrafo ${i + 1} de ${titulo}: o sono consolida a memória. ${"Dormir ajuda a lembrar. ".repeat(12)}`).join("\n\n");
    expect((await (await nina.request.post("/cerebro/fontes/guardar", { data: { titulo, tipo: "artigo", texto, confirmou: true } })).json()).ok).toBe(true);
  };
  for (const titulo of ["Artigo um", "Artigo dois", "Artigo três"]) await guardar(titulo);
  expect((await (await nina.request.post("/cerebro/estrutura/propor")).json()).ok).toBe(true);

  // antes de escrever as páginas, a tela diz o que falta
  await nina.goto("/cerebro/nova-fonte");
  await expect(nina.getByText(/^Aprove a estrutura e escreva as páginas/)).toBeVisible();
  await semFalhasCriticas(nina);
  await nina.goto("/cerebro/estrutura");
  await nina.getByRole("button", { name: "Aprovar a estrutura" }).click();
  await expect(nina.getByText(/^Estrutura aprovada\./)).toBeVisible();
  await Promise.all(["visao-geral", "fases-do-sono", "memoria", "o-que-fazer-na-aula", "perguntas-em-aberto"].map(async (slug) => expect((await nina.request.post(`/cerebro/paginas/${slug}/gerar`, { data: { modo: "gerar" } })).ok()).toBe(true)));
  await nina.goto("/cerebro/paginas");
  await nina.getByRole("button", { name: "Marcar todas" }).click();
  await nina.getByRole("button", { name: "Aceitar as 5 marcadas" }).click();
  await expect(nina.getByText("5 de 5 páginas aceitas")).toBeVisible();

  // incluir a fonte na própria tela; sem relação: nenhuma página muda
  await nina.goto("/cerebro"); // leva ao passo que falta
  await expect(nina).toHaveURL(/\/cerebro\/nova-fonte$/);
  await nina.getByLabel("Colar um texto").check();
  await nina.getByLabel("Título", { exact: true }).fill("Sem relação");
  await nina.getByLabel("Texto", { exact: true }).fill("Receita de bolo. ".repeat(120));
  await nina.getByLabel(CONFIRMACAO).filter({ visible: true }).check();
  await nina.getByRole("button", { name: "Guardar o texto" }).click();
  const fonte = (titulo: string) => nina.getByRole("listitem").filter({ has: nina.getByRole("heading", { name: titulo }) });
  await expect(fonte("Sem relação")).toContainText(/no máximo, US\$ 0,\d\d/);
  await nina.getByRole("button", { name: "Comparar Sem relação com as páginas" }).click();
  await expect(nina).toHaveURL(/\/cerebro\/mudancas\/[\w-]+$/, { timeout: 15_000 });
  await expect(nina.getByText("Nenhuma página muda com esta fonte.")).toBeVisible();
  await semFalhasCriticas(nina);

  // o plano: contradição primeiro, com as duas fontes; recarregar no meio não perde nada
  await guardar("Estudo novo");
  await nina.goto("/cerebro/nova-fonte");
  await expect(fonte("Sem relação")).toHaveCount(0);
  await semFalhasCriticas(nina);
  await nina.screenshot({ path: "test-results/cerebro-nova-fonte.png", fullPage: true });
  await cabeNaTela(nina, "cerebro-nova-fonte-celular.png");
  await nina.getByRole("button", { name: "Comparar Estudo novo com as páginas" }).click();
  await expect(nina.getByText(/O Claude está comparando/)).toBeVisible();
  await nina.reload();
  await nina.getByRole("link", { name: "Ver a mudança" }).click({ timeout: 15_000 });
  const contradicao = nina.getByRole("region", { name: "Contradições" });
  await expect(contradicao.getByRole("listitem")).toHaveCount(1);
  await expect(contradicao).toContainText("Está escrito em Memória: “O sono consolida a memória”. Fonte: Artigo três.");
  await expect(contradicao).toContainText("A fonte nova diz: “O efeito só aparece com mais de 6 horas de sono.” Fonte: Estudo novo.");
  const marcas = nina.getByRole("region", { name: /^(O que mudaria|Ainda sem proposta)$/ }).getByRole("checkbox");
  await expect(marcas).toHaveCount(4);
  await expect(marcas.first()).toHaveAccessibleName("Memória"); // a da contradição
  await nina.getByRole("checkbox", { name: "O que fazer na aula" }).uncheck();
  await expect(nina.getByText(/Estas 3 propostas custam, juntas, no máximo, US\$ 0,\d\d/)).toBeVisible();
  await semFalhasCriticas(nina);
  await nina.screenshot({ path: "test-results/cerebro-plano.png", fullPage: true });
  await cabeNaTela(nina, "cerebro-plano-celular.png");

  // as propostas chegam uma a uma; recarregar no meio e continuar
  await nina.getByRole("button", { name: "Escrever 3 propostas" }).click();
  await expect(nina.getByText(/Escrevendo a proposta de Memória/)).toBeVisible();
  await nina.reload();
  const proposta = (titulo: string) => nina.getByRole("article", { name: titulo });
  await expect(proposta("Memória")).toBeVisible({ timeout: 15_000 });
  await expect(proposta("Fases do sono")).toHaveCount(0);
  await expect(marcas).toHaveCount(3);
  await nina.getByRole("checkbox", { name: "O que fazer na aula" }).uncheck();
  await nina.getByRole("button", { name: "Escrever 2 propostas" }).click();
  await expect(proposta("Sonecas (página nova)")).toBeVisible({ timeout: 20_000 });

  // antes e agora, por escrito; a citação abre o trecho; nada mudou ainda
  await expect(proposta("Memória").getByText("Antes dizia")).toHaveCount(1);
  await expect(proposta("Memória")).toContainText("Adultos dormem 7 horas.");
  await expect(proposta("Memória")).toContainText("Agora diz");
  await expect(proposta("Memória")).toContainText("Adultos dormem de 7 a 9 horas [3].");
  await proposta("Memória").getByRole("button", { name: "Fonte 3" }).first().click();
  await expect(nina.getByRole("dialog")).toContainText("Estudo novo");
  await nina.keyboard.press("Escape");
  const outra = await nina.context().newPage();
  await outra.goto("/cerebro/paginas/memoria");
  await expect(outra.locator("article")).toContainText("Adultos dormem 7 horas");
  await outra.goto("/cerebro"); // a mudança que espera aparece na entrada
  await expect(outra.getByRole("link", { name: "Ver a mudança" })).toBeVisible();
  await expect(outra.getByRole("button", { name: /^Comparar/ })).toHaveCount(0);
  await semFalhasCriticas(outra);
  await outra.screenshot({ path: "test-results/cerebro-mudanca-espera.png", fullPage: true });

  // aceitar uma, recusar outra; a que falta decidir é apontada
  const decidir = (titulo: string, o: "Aceitar" | "Recusar") => proposta(titulo).getByRole("radio", { name: o }).check();
  await decidir("Memória", "Aceitar");
  await decidir("Fases do sono", "Recusar");
  await expect(nina.getByRole("button", { name: "Concluir" })).toBeDisabled();
  await expect(nina.getByText("Falta decidir: Sonecas.")).toBeVisible();
  await decidir("Sonecas (página nova)", "Aceitar");
  await semFalhasCriticas(nina);
  await nina.screenshot({ path: "test-results/cerebro-mudancas.png", fullPage: true });
  await cabeNaTela(nina, "cerebro-mudancas-celular.png");

  // a página muda em outra aba: a proposta dela vence, e as outras valem
  await outra.goto("/cerebro/paginas/memoria");
  await outra.getByRole("button", { name: "Editar texto" }).click();
  await outra.getByLabel("Texto da página").fill("Texto meu. Adultos dormem 7 horas.");
  await outra.getByRole("button", { name: "Salvar texto" }).click();
  await expect(outra.locator("article")).toContainText("Texto meu");
  await nina.getByRole("button", { name: "Concluir" }).click(); // comentário vazio
  await expect(alerta(nina)).toContainText("Mudou depois da proposta, e por isso ficou como estava: Memória.");
  await expect(nina.getByText("A página mudou depois da proposta. Peça outra.")).toBeVisible();
  await nina.getByRole("checkbox", { name: "O que fazer na aula" }).uncheck();
  await nina.getByRole("button", { name: "Escrever 1 proposta" }).click();
  await expect(proposta("Memória")).toContainText("Agora diz", { timeout: 15_000 });
  await nina.getByRole("button", { name: "Aceitar todas" }).click();
  await nina.getByLabel(/O que isto muda para você/).fill("Vou refazer o slide 3.");
  await nina.getByRole("button", { name: "Concluir" }).click();
  await expect(nina.getByText("Mudança concluída.")).toBeVisible();
  await semFalhasCriticas(nina);
  await nina.screenshot({ path: "test-results/cerebro-mudanca-concluida.png", fullPage: true });

  // a wiki e o registro
  await nina.goto("/cerebro/paginas/memoria");
  await expect(nina.locator("article")).toContainText("Adultos dormem de 7 a 9 horas [1]");
  await expect(nina.getByText("Aceita", { exact: true })).toBeVisible();
  await nina.goto("/cerebro/paginas/fases-do-sono");
  await expect(nina.locator("article")).toContainText("Adultos dormem 7 horas");
  await nina.goto("/cerebro/paginas");
  await expect(nina.getByRole("link", { name: "Sonecas", exact: true })).toBeVisible();
  await expect(nina.locator("header nav li", { hasText: "Nova fonte" })).toContainText("(feito)");
  const pasta = unzipSync(new Uint8Array(await (await nina.request.get("/cerebro/levar/zip")).body()));
  const log = strFromU8(pasta["meu-cerebro/log.md"]);
  expect(log).toContain("Páginas aceitas: Sonecas (nova)");
  expect(log).toContain("Páginas recusadas: Fases do sono");
  expect(log).toContain("agora diz “");
  expect(log).toContain("Vou refazer o slide 3.");
  expect((await nina.request.get("/cerebro/mudancas/nao-existe")).status()).toBe(404);
});

test("revisar: contradição plantada, itens marcados, correção pela tela de mudanças", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("rui.cerebro@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "rui.cerebro@exemplo.com" })).toBeVisible();
  const rui = await (await browser.newContext()).newPage();
  await login(rui, "rui.cerebro@exemplo.com");
  await rui.goto("/cerebro/revisar"); // sem cérebro, volta ao primeiro passo
  await expect(rui).toHaveURL(/\/cerebro\/assunto$/);
  await rui.getByLabel("Outro assunto").check();
  await rui.getByLabel("2. Sobre o que é?").fill("Sono e memória");
  await rui.getByLabel("3. Para que você vai usar?").fill("Preparar uma aula");
  await rui.getByRole("button", { name: "Criar meu cérebro" }).click();
  await expect(rui).toHaveURL(/\/cerebro\/fontes$/);
  for (const titulo of ["Artigo um", "Artigo dois", "Artigo três"]) {
    const texto = Array.from({ length: 30 }, (_, i) => `Parágrafo ${i + 1} de ${titulo}. ${"Dormir ajuda a lembrar. ".repeat(12)}`).join("\n\n");
    expect((await (await rui.request.post("/cerebro/fontes/guardar", { data: { titulo, tipo: "artigo", texto, confirmou: true } })).json()).ok).toBe(true);
  }
  await rui.goto("/cerebro/revisar");
  await expect(rui.getByText("Sua wiki ainda não tem páginas escritas.")).toBeVisible();
  await semFalhasCriticas(rui);
  expect((await (await rui.request.post("/cerebro/estrutura/propor")).json()).ok).toBe(true);
  await rui.goto("/cerebro/estrutura");
  await rui.getByRole("button", { name: "Aprovar a estrutura" }).click();
  await expect(rui.getByText(/^Estrutura aprovada\./)).toBeVisible();
  await Promise.all(["visao-geral", "fases-do-sono", "memoria"].map(async (slug) => expect((await rui.request.post(`/cerebro/paginas/${slug}/gerar`, { data: { modo: "gerar" } })).ok()).toBe(true)));
  // a contradição plantada
  await rui.goto("/cerebro/paginas/memoria");
  await rui.getByRole("button", { name: "Editar texto" }).click();
  await rui.getByLabel("Texto da página").fill("O sono consolida a memória [1]. Adultos dormem 9 horas [1]. O efeito em crianças é [sem fonte].");
  await rui.getByRole("button", { name: "Salvar texto" }).click();
  await expect(rui.locator("article")).toContainText("9 horas");

  // da tela de perguntas à revisão; recarregar no meio não perde nada
  await rui.goto("/chat");
  await rui.getByRole("navigation", { name: "Perguntar e revisar" }).getByRole("link", { name: "Revisar" }).click();
  await expect(rui.getByText(/Revisar custa, no máximo, US\$ 0,\d\d/)).toBeVisible();
  await semFalhasCriticas(rui);
  await rui.screenshot({ path: "test-results/revisar-antes.png", fullPage: true });
  await rui.getByRole("button", { name: "Revisar meu cérebro" }).click();
  await expect(rui.getByText(/O Claude está lendo a sua wiki inteira/)).toBeVisible();
  await rui.reload();
  const grupo = (nome: string) => rui.getByRole("region", { name: nome });
  const contradicao = grupo("Contradição entre páginas");
  await expect(contradicao).toBeVisible({ timeout: 15_000 });
  await expect(contradicao.getByRole("checkbox")).toHaveCount(1); // a do trecho inventado foi descartada
  await expect(contradicao).toContainText("Memória: “Adultos dormem 9 horas” Fonte: Artigo três.");
  await expect(contradicao).toContainText("Visão geral: “Adultos dormem 7 horas”");
  await expect(grupo("Trecho que uma fonte mais nova desmente")).toContainText("Fonte mais nova: Artigo três");
  await expect(grupo("Assunto que ainda não tem página")).toContainText("Página que falta: Sonecas");
  await expect(grupo("Página sem link de outra página").getByRole("checkbox")).toHaveCount(2);
  const falta = grupo("Lacuna que uma fonte nova resolveria");
  await expect(falta.getByRole("checkbox")).toHaveCount(0);
  await expect(falta.getByRole("link", { name: /^Procurar uma fonte/ })).toHaveAttribute("href", /procurar=efeito/);
  await expect(rui.getByRole("button", { name: "Corrigir os marcados" })).toBeDisabled();

  // marcar um item e corrigir: passa pela tela de mudanças
  await contradicao.getByRole("checkbox").check();
  await semFalhasCriticas(rui);
  await rui.screenshot({ path: "test-results/revisar.png", fullPage: true });
  await cabeNaTela(rui, "revisar-celular.png");
  await rui.getByRole("button", { name: "Corrigir 1 item" }).click();
  await expect(rui).toHaveURL(/\/cerebro\/mudancas\/[\w-]+$/);
  await expect(rui.getByRole("heading", { name: "Correções da revisão" })).toBeVisible();
  await expect(rui.getByRole("checkbox")).toHaveCount(2);
  await semFalhasCriticas(rui);
  await rui.screenshot({ path: "test-results/revisar-plano.png", fullPage: true });
  await rui.goto("/cerebro"); // a mudança que espera aparece na entrada, e trava outra revisão
  await expect(rui).toHaveURL(/\/cerebro\/revisar$/);
  await expect(rui.getByRole("button", { name: /^Revisar/ })).toHaveCount(0);
  await expect(rui.getByRole("button", { name: /^Corrigir/ })).toHaveCount(0);
  await rui.getByRole("link", { name: "Ver a mudança" }).click();
  await rui.getByRole("button", { name: "Escrever 2 propostas" }).click();
  const proposta = (titulo: string) => rui.getByRole("article", { name: titulo });
  await expect(proposta("Visão geral")).toBeVisible({ timeout: 15_000 });
  await expect(proposta("Memória")).toContainText("Adultos dormem 9 horas");
  await expect(proposta("Memória")).toContainText("Adultos dormem de 7 a 9 horas");
  await proposta("Memória").getByRole("radio", { name: "Aceitar" }).check();
  await proposta("Visão geral").getByRole("radio", { name: "Recusar" }).check();
  await semFalhasCriticas(rui);
  await rui.screenshot({ path: "test-results/revisar-mudancas.png", fullPage: true });
  await rui.getByRole("button", { name: "Concluir" }).click();
  await expect(rui.getByText("Mudança concluída.")).toBeVisible();
  await rui.goto("/cerebro/paginas/memoria");
  await expect(rui.locator("article")).toContainText("Adultos dormem de 7 a 9 horas");
  await rui.goto("/cerebro/paginas/visao-geral");
  await expect(rui.locator("article")).toContainText("Adultos dormem 7 horas");

  // de volta à revisão, o item já não vale
  await rui.goto("/cerebro/revisar");
  await expect(contradicao).toContainText("A página mudou depois da revisão");
  await expect(contradicao.getByRole("checkbox")).toHaveCount(0);
  await expect(rui.getByRole("button", { name: "Revisar de novo" })).toBeVisible();
  await semFalhasCriticas(rui);
  const pasta = unzipSync(new Uint8Array(await (await rui.request.get("/cerebro/levar/zip")).body()));
  const log = strFromU8(pasta["meu-cerebro/log.md"]);
  expect(log).toMatch(/revisão \| Revisão\n- Contradição entre páginas: 1/);
  expect(log).toMatch(/revisão \| Correções da revisão\n- Páginas aceitas: Memória\n- Páginas recusadas: Visão geral/);
});

test("sem login, nada do cérebro responde", async ({ request }) => {
  for (const url of ["/cerebro/fontes/procurar", "/cerebro/fontes/guardar", "/cerebro/estrutura/propor", "/cerebro/paginas/x/gerar", "/cerebro/nova-fonte/planejar", "/cerebro/mudancas/x/propor", "/cerebro/revisar/pedir"]) expect((await request.post(url, { data: {} })).status(), url).toBe(401);
  for (const url of ["/cerebro", "/cerebro/assunto", "/cerebro/fontes", "/cerebro/estrutura", "/cerebro/paginas", "/cerebro/paginas/x", "/cerebro/nova-fonte", "/cerebro/mudancas/x", "/cerebro/revisar", "/cerebro/levar", "/cerebro/levar/zip", "/cerebro/levar/word"]) expect((await request.get(url, { maxRedirects: 0 })).status(), url).toBe(307);
});
