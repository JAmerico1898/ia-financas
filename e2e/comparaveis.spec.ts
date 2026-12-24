import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { login, semFalhasCriticas } from "./auxiliares.ts";

// PDF mínimo, com uma linha de texto por página.
function pdf(paginas: string[]) {
  const objetos = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"];
  paginas.forEach((t, i) => {
    const conteudo = `BT /F1 10 Tf 20 700 Td (${t}) Tj ET`;
    objetos.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 900 800] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`);
  });
  let texto = "%PDF-1.4\n";
  const inicios = objetos.map((o, i) => { const n = texto.length; texto += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; });
  const fim = texto.length;
  texto += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${inicios.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${fim}\n%%EOF`;
  return { name: "release-4t25.pdf", mimeType: "application/pdf", buffer: Buffer.from(texto, "latin1") };
}
const PAGINAS = Array.from({ length: 45 }, (_, i) => `Página ${i + 1} do release de resultados do quarto trimestre de 2025.`);
PAGINAS[1] = "Receita líquida 52.073.804 em R$ mil. EBITDA ajustado de R$ 12.190 milhões no exercício.";
PAGINAS[2] = "Dívida líquida de 41.926 em R$ milhões. Dívida líquida/EBITDA de 2,6x. Capex de 10.985.";

async function cobrir(page: Page, email: string) {
  await login(page, email);
  await page.goto("/comparaveis");
  await expect(page).toHaveURL(/\/cobertura$/); // sem cobertura, não há o que comparar
  await page.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
  await page.getByRole("button", { name: "Salvar cobertura" }).click();
  await expect(page.getByText(/Energia elétrica:/)).toBeVisible();
  await page.goto("/comparaveis");
}
const baixar = async (page: Page) => {
  const [arquivo] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Baixar Excel" }).click()]);
  expect(arquivo.suggestedFilename()).toBe("Comparaveis energia.xlsx");
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.load(new Uint8Array(readFileSync(await arquivo.path())).buffer);
  return livro;
};

test("percurso dos comparáveis: tabela, release, conferência um por um e Excel", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await page.request.get("/", { headers: { cookie: "sessao=nenhuma" } }); // abre o banco na memória, que demora na primeira vez
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("gabi.comparaveis@exemplo.com, hugo.comparaveis@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "gabi.comparaveis@exemplo.com" })).toBeVisible();

  const gabi = await (await browser.newContext()).newPage();
  await cobrir(gabi, "gabi.comparaveis@exemplo.com");
  const linha = gabi.locator("tbody tr", { hasText: "Equatorial" });
  await expect(linha).toContainText("52.073,8");
  await expect(linha).toContainText("10.891,7");
  await expect(gabi.getByText("Tudo conferido. Baixe o arquivo")).toBeVisible();
  await semFalhasCriticas(gabi);
  await gabi.screenshot({ path: "test-results/comparaveis-inicio.png", fullPage: true });

  // arquivo que não serve, e escolha de páginas
  const cartao = gabi.locator("section", { has: gabi.getByRole("heading", { name: "Equatorial", exact: true }) }).last();
  const anexo = cartao.getByLabel("Release de Equatorial, em PDF");
  await anexo.setInputFiles({ name: "nota.pdf", mimeType: "application/pdf", buffer: Buffer.from("não sou um PDF") });
  await expect(cartao.getByRole("alert")).toContainText("Não foi possível abrir");
  await anexo.setInputFiles(pdf(PAGINAS));
  const paginas = cartao.getByLabel("Páginas para ler");
  await expect(paginas).toHaveValue("1-40");
  await paginas.fill("1-41");
  await expect(cartao.getByRole("alert")).toContainText("até 40 páginas");
  await expect(cartao.getByRole("button", { name: "Ler release" })).toBeDisabled();
  await paginas.fill("2-3");
  await expect(cartao.getByText(/pode custar, no máximo, US\$ 0,05/)).toBeVisible();
  await cartao.getByLabel(/Endereço do release/).fill("https://ri.exemplo.com/4t25.pdf");
  await cartao.getByText("Ver o pedido que vai ao Claude").click();
  await semFalhasCriticas(gabi);
  await gabi.screenshot({ path: "test-results/comparaveis-anexo.png", fullPage: true });

  // sair no meio: os números são salvos mesmo assim
  await cartao.getByRole("button", { name: "Ler release" }).click();
  await expect(cartao.getByText("O Claude está lendo o release.")).toBeVisible();
  await gabi.waitForTimeout(500);
  await gabi.goto("/comparaveis");
  await expect(cartao.getByText("release-4t25.pdf, 2 páginas lidas")).toBeVisible({ timeout: 15_000 });
  await expect(cartao.getByText("A conferir")).toHaveCount(5);
  await expect(gabi.getByText("Faltam conferir 5 números.")).toBeVisible();
  await expect(linha).not.toContainText("12.190,0"); // não confirmado não entra na tabela
  await expect(cartao.getByText("EBITDA ajustado de R$ 12.190 milhões")).toBeVisible();
  await expect(cartao.getByText("Confira se a unidade é mil, milhões ou bilhões")).toHaveCount(1);
  await semFalhasCriticas(gabi);
  await gabi.screenshot({ path: "test-results/comparaveis-conferir.png", fullPage: true });

  // com pendência, o Excel sai com o número em branco e marcado
  let livro = await baixar(gabi);
  expect(livro.getWorksheet("Leia-me")!.getCell("A2").text).toContain("NÃO ESTÁ PRONTA: 5 números");
  expect(livro.getWorksheet("Comparáveis")!.getCell("F2").result ?? "").toBe("");

  // um por um
  await cartao.getByRole("button", { name: "Confirmar Receita líquida informada de Equatorial" }).click();
  await cartao.getByRole("button", { name: "Confirmar EBITDA informado de Equatorial" }).click();
  await expect(linha).toContainText("12.190,0");
  await expect(linha).toContainText("-1.298,3"); // calculado − informado
  await cartao.getByRole("button", { name: "Corrigir Dívida líquida informada de Equatorial" }).click();
  await cartao.getByLabel("Valor").fill("41.926");
  await cartao.getByLabel("Unidade").selectOption("R$ milhões");
  await expect(cartao.getByText("Vai para a planilha: R$ 41.926 milhões.")).toBeVisible();
  await semFalhasCriticas(gabi);
  await cartao.getByRole("button", { name: "Salvar correção" }).click();
  await expect(cartao.getByText("Corrigido por você")).toBeVisible();
  await cartao.getByRole("button", { name: /^Confirmar Dívida líquida ÷ EBITDA/ }).click();
  await expect(gabi.getByText("Falta conferir 1 número.")).toBeVisible();
  await expect(cartao.getByRole("button", { name: /^Confirmar Investimentos/ })).toHaveCount(0); // o número não está no texto
  await expect(cartao.getByText("O app não achou este número")).toBeVisible();
  await cartao.getByRole("button", { name: "Descartar Investimentos de Equatorial" }).click();
  await expect(gabi.getByText("Tudo conferido. Baixe o arquivo")).toBeVisible();
  await semFalhasCriticas(gabi);
  await gabi.screenshot({ path: "test-results/comparaveis-pronto.png", fullPage: true });

  livro = await baixar(gabi);
  const folha = livro.getWorksheet("Comparáveis")!;
  expect(folha.getCell("F2").formula).toMatch(/^IF\('Dados brutos'!C\d+=/);
  expect([folha.getCell("E2").result, folha.getCell("F2").result, folha.getCell("J2").result]).toEqual([10891.708, 12190, 41926]);
  expect(livro.getWorksheet("Leia-me")!.getCell("A2").text).toContain("Todo número lido pelo Claude foi confirmado");
  await gabi.reload();
  await expect(gabi.getByText("Etapa pronta: o Excel que você baixou está em dia.")).toBeVisible();
  await gabi.setViewportSize({ width: 390, height: 800 });
  await gabi.screenshot({ path: "test-results/comparaveis-celular.png", fullPage: true });
  expect(await gabi.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // critério 14: outro aluno não vê nada da Gabi
  const hugo = await (await browser.newContext()).newPage();
  await cobrir(hugo, "hugo.comparaveis@exemplo.com");
  await expect(hugo.getByText("release-4t25.pdf")).toHaveCount(0);
  await expect(hugo.locator("tbody tr", { hasText: "Equatorial" })).not.toContainText("12.190,0");
});

test("sem login, ler release é recusado e o Excel leva à entrada", async ({ request, page }) => {
  expect((await request.post("/comparaveis/ler", { data: { empresa: "020010" } })).status()).toBe(401);
  await page.goto("/comparaveis/excel");
  await expect(page).toHaveURL(/\/entrar$/);
});
