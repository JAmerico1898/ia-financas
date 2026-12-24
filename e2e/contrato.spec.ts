import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { login, semFalhasCriticas } from "./auxiliares.ts";
import { PAGINAS, pdfDe } from "./respostas/contrato.ts";

const arquivo = (name: string, buffer: Buffer) => ({ name, mimeType: "application/pdf", buffer });
const escolher = (page: Page, name: string, buffer = pdfDe(PAGINAS)) => page.getByLabel("Contrato em PDF").setInputFiles(arquivo(name, buffer));
const alerta = (page: Page) => page.locator("main [role=alert]");

test("percurso do contrato: anexar, montar, conferir cinco linhas, corrigir, excluir e baixar", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("ciro.contrato@exemplo.com, cleo.contrato@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "ciro.contrato@exemplo.com" })).toBeVisible();

  const ciro = await (await browser.newContext()).newPage();
  await login(ciro, "ciro.contrato@exemplo.com");
  await ciro.goto("/contrato");
  await semFalhasCriticas(ciro);
  expect((await ciro.request.get("/contrato/word")).status()).toBe(404); // ainda sem quadro

  // recusados antes de qualquer gasto
  await escolher(ciro, "longo.pdf", pdfDe(Array.from({ length: 101 }, () => PAGINAS[1])));
  await expect(alerta(ciro)).toContainText("101 páginas, e o limite é 100");
  await escolher(ciro, "escaneado.pdf", pdfDe([[], [], []]));
  await expect(alerta(ciro)).toContainText("escaneado");
  await escolher(ciro, "falso.pdf", Buffer.from("não sou um PDF"));
  await expect(alerta(ciro)).toContainText("Não foi possível abrir");
  await expect(ciro.getByRole("button", { name: "Montar o quadro" })).toHaveCount(0);

  // custo à vista, e o botão só funciona com a confirmação
  await escolher(ciro, "Concessão Rio Claro.pdf", pdfDe([...PAGINAS, []]));
  await expect(ciro.getByText("Concessão Rio Claro: 7 páginas. Sem texto, o Claude não vai ler: página 7.")).toBeVisible();
  await expect(ciro.getByText(/pode custar, no máximo, US\$ 0,\d\d/)).toBeVisible();
  const montar = ciro.getByRole("button", { name: "Montar o quadro" });
  await expect(montar).toBeDisabled();
  await ciro.getByLabel("Confirmo que este documento é público").check();
  await semFalhasCriticas(ciro);
  await ciro.screenshot({ path: "test-results/contrato-anexo.png", fullPage: true });
  await montar.click();
  await expect(ciro.getByText("O Claude está lendo o contrato...")).toBeVisible();
  await expect(ciro.getByText("Quadro pronto. Agora confira as linhas sorteadas.")).toBeVisible();

  // linha sem cláusula ficou de fora; cláusula ausente da página tem aviso
  await expect(ciro.getByText("1 linha veio sem número de cláusula e ficou de fora.")).toBeVisible();
  await expect(ciro.getByText("Agir com boa-fé")).toHaveCount(0);
  const quadro = ciro.getByRole("region", { name: "Quadro de obrigações" });
  await expect(quadro.locator("tbody tr")).toHaveCount(6);
  await expect(quadro.locator("tr", { hasText: "Ceder os bens" })).toContainText("12.4 não aparece como cláusula na página 5");

  // critério 10: cinco linhas, com o trecho original ao lado
  const linhas = ciro.locator("main ol > li");
  await expect(linhas).toHaveCount(5);
  await expect(ciro.getByText("0 de 5 conferem.")).toBeVisible();
  for (const l of await linhas.all()) {
    const clausula = /Cláusula (\d+\.\d)/.exec(await l.locator("dl").innerText())![1];
    if (clausula !== "12.4") await expect(l.locator("blockquote")).toContainText(new RegExp(`^${clausula.replace(".", "\\.")}\\.`));
    await expect(l.getByText(/No original, página [2-5]/)).toBeVisible();
  }
  await semFalhasCriticas(ciro);
  await ciro.screenshot({ path: "test-results/contrato-quadro.png", fullPage: true });

  // não confere: corrigir devolve a linha para conferência
  await ciro.getByRole("button", { name: "Linha 1 confere" }).click();
  await expect(ciro.getByText("1 de 5 conferem.")).toBeVisible();
  await ciro.getByRole("button", { name: "Linha 1 não confere" }).click();
  await expect(ciro.getByText("0 de 5 conferem.")).toBeVisible();
  await ciro.getByRole("button", { name: "Corrigir a linha 1" }).click();
  await semFalhasCriticas(ciro);
  await ciro.getByLabel("Cláusula", { exact: true }).fill("sem número");
  await ciro.getByRole("button", { name: "Salvar correção" }).click();
  await expect(alerta(ciro)).toContainText("Escreva o número da cláusula");
  await ciro.getByLabel("Cláusula", { exact: true }).fill("Cláusula 5.2");
  await ciro.getByLabel("Página do PDF").fill("2");
  await ciro.getByLabel("Prazo ou periodicidade").fill("prazo corrigido");
  await ciro.getByRole("button", { name: "Salvar correção" }).click();
  await expect(linhas.first()).toContainText("Corrigida: confira de novo");
  await expect(linhas.first()).toContainText("prazo corrigido");

  // não confere: excluir traz a sexta linha para o sorteio
  await ciro.getByRole("button", { name: "Linha 2 não confere" }).click();
  ciro.once("dialog", (d) => d.accept());
  await linhas.nth(1).getByRole("button", { name: /^Excluir/ }).click();
  await expect(ciro.getByText("Linha excluída.")).toBeVisible();
  await expect(quadro.locator("tbody tr")).toHaveCount(5);
  await expect(linhas).toHaveCount(5);
  for (let i = 1; i <= 5; i++) {
    await ciro.getByRole("button", { name: `Linha ${i} confere` }).click();
    await expect(ciro.getByText(`${i} de 5 conferem.`)).toBeVisible();
  }

  // critério de avanço
  await expect(ciro.getByText("Baixe para terminar a etapa.")).toBeVisible();
  const baixar = async () => {
    const [word] = await Promise.all([ciro.waitForEvent("download"), ciro.getByRole("button", { name: "Baixar em Word" }).click()]);
    expect(word.suggestedFilename()).toBe("quadro-concessao-rio-claro.docx");
    await word.saveAs("test-results/contrato.docx");
    return strFromU8(unzipSync(readFileSync("test-results/contrato.docx"))["word/document.xml"]);
  };
  const xml = await baixar();
  expect(xml).toContain("prazo corrigido");
  expect(xml).toContain("5 de 5 linhas sorteadas conferem com o original.");
  await expect(ciro.getByText(/Etapa concluída/)).toBeVisible();
  await ciro.reload();
  await expect(ciro.getByText(/Etapa concluída/)).toBeVisible();
  await ciro.setViewportSize({ width: 390, height: 800 });
  await ciro.screenshot({ path: "test-results/contrato-celular.png", fullPage: true });
  expect(await ciro.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await ciro.setViewportSize({ width: 1280, height: 800 });

  // falha: avisa, e o quadro continua
  await ciro.getByText("Anexar outro contrato").click();
  await escolher(ciro, "falhe.pdf");
  await ciro.getByLabel("Confirmo que este documento é público").check();
  await montar.click();
  await expect(alerta(ciro)).toContainText("Nada foi descontado");
  await expect(ciro.getByText("prazo corrigido").first()).toBeVisible();

  // critério 14: outro aluno não vê nada do Ciro
  const cleo = await (await browser.newContext()).newPage();
  await login(cleo, "cleo.contrato@exemplo.com");
  await cleo.goto("/contrato");
  await expect(cleo.getByRole("heading", { name: "Anexe o contrato" })).toBeVisible();
  await expect(cleo.getByText("prazo corrigido")).toHaveCount(0);
  expect((await cleo.request.get("/contrato/word")).status()).toBe(404);

  // a confirmação é conferida no servidor, e não só no botão
  const semConfirmar = await cleo.request.post("/contrato/gerar", { data: { nome: "c.pdf", publico: false, paginas: PAGINAS.map((l, i) => ({ numero: i + 1, texto: l.join("\n") })) } });
  expect(semConfirmar.status()).toBe(400);
  expect((await semConfirmar.json()).aviso).toContain("Confirme que o documento é público");

  // sair no meio: o quadro é salvo mesmo assim
  await escolher(cleo, "outro.pdf");
  await cleo.getByLabel("Confirmo que este documento é público").check();
  await cleo.getByRole("button", { name: "Montar o quadro" }).click();
  await expect(cleo.getByText("O Claude está lendo o contrato...")).toBeVisible();
  await cleo.goto("/contrato");
  await expect(cleo.getByRole("heading", { name: "1. Confira cinco linhas sorteadas" })).toBeVisible({ timeout: 15_000 });

  // critério 12: sem saldo, recusa; baixar continua
  await page.reload();
  await page.getByLabel("Limite de ciro.contrato@exemplo.com, em US$").fill("0,01");
  await page.getByRole("button", { name: "Salvar limite de ciro.contrato@exemplo.com" }).click();
  await expect(page.locator("tr", { hasText: "ciro.contrato@exemplo.com" }).getByRole("status")).toContainText("Limite salvo");
  await montar.click();
  await expect(alerta(ciro)).toContainText("Ela não foi feita");
  await baixar();
});

test("sem login, nada é lido nem baixado", async ({ request }) => {
  expect((await request.post("/contrato/gerar", { data: { nome: "c.pdf", publico: true, paginas: [] } })).status()).toBe(401);
  expect((await request.get("/contrato/word", { maxRedirects: 0 })).status()).toBe(307);
});
