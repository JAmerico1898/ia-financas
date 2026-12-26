import { expect, test, type Page } from "@playwright/test";
import { aprovarCobertura, login, semFalhasCriticas } from "./auxiliares.ts";
import { PAGINAS as DO_CONTRATO, pdfDe } from "./respostas/contrato.ts";
import { PAGINAS as DO_RELEASE, pdf } from "./respostas/release.ts";

const foto = async (page: Page, nome: string) => {
  await semFalhasCriticas(page);
  await page.screenshot({ path: `test-results/${nome}.png`, fullPage: true });
};
const celular = async (page: Page, nome: string) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await foto(page, nome);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
};

test("cobertura de setor: nasce com a CVM, recebe comparáveis e contrato pela tela de mudanças e chega ao dossiê", async ({ page, browser }) => {
  test.setTimeout(150_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("bia.cobertura@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "bia.cobertura@exemplo.com" })).toBeVisible();
  const bia = await (await browser.newContext()).newPage();
  await login(bia, "bia.cobertura@exemplo.com");
  await foto(bia, "cobertura-inicio");

  // o assunto deste modelo é o setor e as empresas
  await bia.goto("/cerebro/assunto");
  await bia.getByLabel("Cobertura de setor").check();
  await expect(bia.getByLabel("2. Sobre o que é?")).toHaveCount(0);
  await foto(bia, "cobertura-assunto");
  await bia.getByRole("link", { name: "Escolher setor e empresas" }).click();
  await bia.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
  await expect(bia.getByText("4 empresas marcadas")).toBeVisible();
  const criar = bia.getByRole("button", { name: "Criar meu cérebro" });
  await criar.click();
  await expect(bia.locator("form [role=alert]")).toHaveText("Escreva para que você vai usar.");
  await bia.getByLabel("3. Para que você vai usar?").fill("Entrevista para analista de crédito");
  await foto(bia, "cobertura-criar");
  await criar.click();

  // a CVM já é fonte, mas não conta para o limite, e Números já está pronta
  await expect(bia).toHaveURL(/\/cerebro\/fontes$/);
  await expect(bia.getByText("0 de 10 fontes. Faltam 3 para seguir.")).toBeVisible();
  await expect(bia.getByRole("heading", { name: "CVM 2025" })).toBeVisible();
  await foto(bia, "cobertura-fontes");
  await expect(bia.locator("header").getByRole("link", { name: "Dossiê" })).toBeVisible();
  await bia.goto("/cerebro/estrutura");
  await expect(bia.getByRole("button", { name: "Propor a estrutura" })).toBeVisible(); // Números já existe, mas nada foi proposto
  await aprovarCobertura(bia);
  const titulos = await bia.locator("main ol h3").allInnerTexts();
  expect(titulos.slice(0, 2)).toEqual(["Números", "Visão do setor"]);
  for (const t of ["Regulação e contratos", "Equatorial", "Energisa", "CPFL Energia"]) expect(titulos).toContain(t);
  await foto(bia, "cobertura-estrutura");
  await bia.goto("/cerebro/paginas/numeros");
  await expect(bia.locator("article tr", { hasText: "Receita líquida" })).toContainText("52.073,8");
  await bia.locator("article").getByRole("button", { name: "Fonte 1" }).first().click();
  await expect(bia.getByRole("dialog")).toContainText("CVM 2025");
  await bia.keyboard.press("Escape");
  await foto(bia, "cobertura-numeros");
  await celular(bia, "cobertura-numeros-celular");

  // comparáveis: nada confirmado, nada guardado; depois, a decisão é na tela de mudanças
  await bia.goto("/comparaveis");
  const guardar = bia.getByRole("button", { name: "Guardar na wiki" });
  await guardar.click();
  await expect(bia.locator("main [role=alert]")).toHaveText("Confirme antes pelo menos um número de um release.");
  const cartao = bia.locator("section", { has: bia.getByRole("heading", { name: "Equatorial", exact: true }) }).last();
  await cartao.getByLabel("Release de Equatorial, em PDF").setInputFiles(pdf(DO_RELEASE));
  await cartao.getByLabel("Páginas para ler").fill("2-3");
  await cartao.getByRole("button", { name: "Ler release" }).click();
  await expect(cartao.getByText("A conferir")).toHaveCount(5, { timeout: 15_000 });
  await cartao.getByRole("button", { name: "Confirmar EBITDA informado de Equatorial" }).click();
  await expect(bia.locator("tbody tr", { hasText: "Equatorial" })).toContainText("12.190,0");
  await foto(bia, "cobertura-comparaveis");
  await guardar.click();
  await expect(bia).toHaveURL(/\/cerebro\/mudancas\/[\w-]+$/);
  await expect(bia.getByRole("heading", { name: "Comparáveis (página nova)" })).toBeVisible();
  await expect(bia.locator("article tr", { hasText: "EBITDA informado" })).toContainText("12.190,0");
  await expect(bia.locator("article mark")).toHaveCount(0); // nada do que o app monta sai como "sem fonte"
  await foto(bia, "cobertura-mudancas-comparaveis");
  await bia.getByRole("radio", { name: "Aceitar" }).check();
  await bia.getByLabel(/O que isto muda para você/).fill("O EBITDA da empresa é maior que o contábil: perguntar o motivo.");
  await bia.getByRole("button", { name: "Concluir" }).click();
  await expect(bia.getByText("Mudança concluída.")).toBeVisible();
  await bia.goto("/cerebro/paginas/comparaveis");
  await expect(bia.locator("article tr", { hasText: "EBITDA informado" })).toContainText("12.190,0");
  await foto(bia, "cobertura-pagina-comparaveis");
  await celular(bia, "cobertura-pagina-comparaveis-celular");
  await bia.goto("/comparaveis");
  await guardar.click();
  await expect(bia.locator("main [role=alert]")).toContainText("já está em dia");

  // contrato: só com as cinco linhas conferidas
  await bia.goto("/contrato");
  await expect(guardar).toHaveCount(0);
  await bia.getByLabel("Contrato em PDF").setInputFiles({ name: "Concessão Rio Claro.pdf", mimeType: "application/pdf", buffer: pdfDe(DO_CONTRATO) });
  await bia.getByLabel("Confirmo que este documento é público").check();
  await bia.getByRole("button", { name: "Montar o quadro" }).click();
  await expect(bia.getByText("Quadro pronto. Agora confira as linhas sorteadas.")).toBeVisible();
  await guardar.click();
  await expect(bia.locator("main [role=alert]")).toHaveText("Confira antes as linhas sorteadas. Faltam 5.");
  for (let i = 1; i <= 5; i++) {
    await bia.getByRole("button", { name: `Linha ${i} confere` }).click();
    await expect(bia.getByText(`${i} de 5 conferem.`)).toBeVisible();
  }
  await foto(bia, "cobertura-contrato");
  await guardar.click();
  await expect(bia).toHaveURL(/\/cerebro\/mudancas\/[\w-]+$/);
  await expect(bia.getByRole("heading", { name: "Obrigações do contrato (página nova)" })).toBeVisible();
  await expect(bia.locator("article mark")).toHaveCount(0);
  await foto(bia, "cobertura-mudancas-contrato");
  await bia.getByRole("radio", { name: "Aceitar" }).check();
  await bia.getByRole("button", { name: "Concluir" }).click();
  await expect(bia.getByText("Mudança concluída.")).toBeVisible();

  // dossiê: parte das páginas aceitas e traz o comentário
  await bia.goto("/dossie");
  await foto(bia, "cobertura-dossie");
  await bia.getByRole("link", { name: "Equatorial" }).click();
  await expect(bia.getByText(/O Claude parte de 3 páginas aceitas do seu cérebro/)).toBeVisible();
  await expect(bia.getByRole("heading", { name: "Comentários do aluno" })).toBeVisible();
  await expect(bia.getByText("O EBITDA da empresa é maior que o contábil")).toBeVisible();
  await bia.getByRole("button", { name: "Gerar dossiê" }).click();
  await expect(bia.getByText("Texto pronto. Agora revise.")).toBeVisible();
  await foto(bia, "cobertura-dossie-empresa");

  // trocar as empresas: fonte nova da CVM, setor travado
  await bia.goto("/cobertura");
  await expect(bia.getByLabel("1. Setor")).toBeDisabled();
  await bia.getByRole("button", { name: "Desmarcar Copel" }).click();
  await foto(bia, "cobertura-trocar");
  await bia.getByRole("button", { name: "Salvar cobertura" }).click();
  await expect(bia).toHaveURL(/\/cerebro\/paginas$/);
  await bia.goto("/cerebro/paginas/numeros");
  await expect(bia.locator("article thead")).not.toContainText("Copel");

  // o professor vê o ponto de partida e o andamento, nunca o assunto
  await page.goto("/professor");
  const linha = page.locator("tr", { hasText: "bia.cobertura@exemplo.com" });
  await expect(linha).toContainText("Cobertura de setor");
  await expect(page.getByText(/Cobertura de setor: \d/)).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/Energia elétrica|Equatorial|analista de crédito/);
  await foto(page, "cobertura-painel");
});
