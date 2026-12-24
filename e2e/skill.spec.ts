import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { login, semFalhasCriticas } from "./auxiliares.ts";

async function aluno(professor: Page, browser: Browser, email: string) {
  await professor.goto("/professor");
  await professor.getByLabel(/E-mails dos alunos/).fill(email);
  await professor.getByRole("button", { name: "Cadastrar" }).click();
  await expect(professor.locator("tr", { hasText: email })).toBeVisible();
  const page = await (await browser.newContext()).newPage();
  await login(page, email);
  return page;
}
const limite = async (professor: Page, email: string, valor: string) => {
  await professor.getByLabel(`Limite de ${email}, em US$`).fill(valor);
  await professor.getByRole("button", { name: `Salvar limite de ${email}` }).click();
  await expect(professor.locator("tr", { hasText: email }).getByRole("status")).toContainText("Limite salvo");
};

// Uma entrada só: o app aceita 5 códigos por hora para cada e-mail, e o professor é o mesmo em todos os testes.
let page: Page;
test.beforeAll(async ({ browser }) => { page = await browser.newPage(); await login(page, "professor@exemplo.com"); });
test.afterAll(() => page.close());

test("percurso da skill: tarefa, correção, SKILL.md, teste, mudança, aprovação, ZIP e recomeço", async ({ browser }) => {
  test.setTimeout(120_000);
  const gil = await aluno(page, browser, "gil.skill@exemplo.com");
  const alerta = gil.locator("main [role=alert]");

  // passo 1
  await gil.goto("/skill");
  await expect(gil.getByText("0 de 6 passos feitos")).toBeVisible();
  await semFalhasCriticas(gil);
  await gil.getByLabel("Qual é a tarefa?").fill("Montar a ficha de uma empresa");
  await gil.getByLabel("O que entra?").fill("O nome da empresa");
  await gil.getByLabel("O que sai?").fill("Uma tabela com receita e EBITDA");
  await gil.getByLabel("Como se confere?").fill("Todo número tem fonte");
  await gil.getByRole("button", { name: "Salvar tarefa" }).click();
  await expect(gil.getByText("1 de 6 passos feitos")).toBeVisible();

  // passo 2, com o custo à vista; a falha avisa e não muda nada
  await expect(gil.getByText(/Até US\$ 0,4\d/)).toBeVisible();
  await gil.getByLabel("Caso real").fill("FALHE");
  await gil.getByRole("button", { name: "Fazer a tarefa" }).click();
  await expect(alerta).toContainText("Nada foi descontado");
  await gil.getByLabel("Caso real").fill("Alpargatas, exercício de 2025");
  await semFalhasCriticas(gil);
  await gil.getByRole("button", { name: "Fazer a tarefa" }).click();
  await expect(gil.getByText("Fazendo a tarefa... Pesquisando na web.")).toBeVisible();
  await expect(gil.getByText("Tarefa feita. Agora revise.")).toBeVisible();
  await gil.getByLabel("O que corrigir").fill("Mostre também o EBITDA contábil");
  await gil.getByRole("button", { name: "Corrigir", exact: true }).click();
  await expect(gil.getByRole("heading", { name: "Ficha corrigida" })).toBeVisible();
  await expect(gil.getByRole("listitem").filter({ hasText: "Mostre também o EBITDA contábil" })).toBeVisible();
  await semFalhasCriticas(gil);
  await gil.screenshot({ path: "test-results/skill-2.png", fullPage: true });

  // passo 3
  await expect(gil.getByRole("textbox", { name: "Pedido" })).toHaveValue(/^Transforme o que acabamos de fazer em uma skill/);
  await gil.getByRole("button", { name: "Escrever a skill" }).click();
  await expect(gil.getByText("SKILL.md escrito. Leia antes de testar.")).toBeVisible();
  await expect(gil.getByLabel("Conteúdo do SKILL.md")).toContainText('description: "Monta a ficha de uma companhia aberta: receita');
  await expect(gil.getByRole("button", { name: "Aprovar a skill" })).toBeDisabled();
  expect((await gil.request.get("/skill/zip")).status()).toBe(404);

  // critério 15: o mesmo caso, com outra grafia, é recusado
  const testar = gil.getByRole("button", { name: "Testar com e sem a skill" });
  await gil.getByLabel("Outro caso").fill("  ALPARGATAS,   Exercício de 2025 ");
  await testar.click();
  await expect(alerta).toContainText("precisa de outro caso");

  // passo 4, lado a lado
  await gil.getByLabel("Outro caso").fill("Equatorial, exercício de 2025");
  await testar.click();
  await expect(gil.getByText("Teste pronto.")).toBeVisible();
  await expect(gil.getByRole("region", { name: "Com a skill" }).getByRole("heading", { name: "Ficha com EBITDA contábil" })).toBeVisible();
  const sem = gil.getByRole("region", { name: "Sem a skill" });
  await expect(sem.getByRole("heading", { name: "Ficha simples" })).toBeVisible();
  await sem.getByRole("link", { name: "Fonte 1" }).click(); // vai para a fonte do próprio lado
  await expect(sem.locator("[data-fonte='1']")).toBeFocused();
  const item = (nome: string) => gil.getByRole("group", { name: nome });
  await item("Todo número tem fonte.").getByLabel("Passou").check();
  await gil.getByLabel("Quando eu não confiaria nesta skill?").fill("Eu não confiaria nela para bancos, porque EBITDA não serve para eles.");
  await expect(gil.getByRole("button", { name: "Aprovar a skill" })).toBeDisabled(); // falta um item
  await item("O EBITDA contábil aparece.").getByLabel("Falhou").check();
  await expect(gil.getByText("1 item falhou.")).toBeVisible();
  await gil.getByLabel("Ficaram iguais").check();
  await expect(gil.getByText("Talvez esta skill não seja necessária")).toBeVisible();
  await expect(gil.getByRole("button", { name: "Aprovar a skill" })).toBeEnabled();
  await semFalhasCriticas(gil);
  await gil.screenshot({ path: "test-results/skill-4.png", fullPage: true });

  // passo 5: mudar exige testar de novo
  await gil.getByLabel("O que mudar na skill").fill("Refaça a conta da dívida");
  await gil.getByRole("button", { name: "Mudar a skill" }).click();
  await expect(gil.getByText("SKILL.md mudado. Teste de novo.")).toBeVisible();
  await expect(gil.getByText("O SKILL.md mudou depois do último teste.")).toBeVisible();
  await expect(gil.getByRole("button", { name: "Aprovar a skill" })).toBeDisabled();

  // editar à mão: formato inválido é recusado, e o texto não se perde
  await gil.getByRole("button", { name: "Editar o SKILL.md" }).click();
  const campo = gil.getByRole("textbox", { name: "Conteúdo do SKILL.md" });
  const bom = await campo.inputValue();
  await campo.fill(bom.replace("name: ficha-de-empresa", "name: Ficha de Empresa"));
  await gil.getByRole("button", { name: "Salvar o SKILL.md" }).click();
  await expect(alerta).toContainText("letras minúsculas");
  await campo.fill(bom.replace("Não estima números.", "Não estima nem projeta números."));
  await semFalhasCriticas(gil);
  await gil.getByRole("button", { name: "Salvar o SKILL.md" }).click();
  await expect(gil.getByText("SKILL.md salvo.")).toBeVisible();

  // testar de novo, saindo da tela no meio: o trabalho pago é salvo
  await testar.click();
  await expect(gil.getByText("Testando com a skill e sem ela")).toBeVisible();
  await gil.goto("/skill");
  await expect(gil.getByRole("heading", { name: "Confira o resultado com a skill" })).toBeVisible({ timeout: 15_000 });
  for (const i of ["Todo número tem fonte.", "O EBITDA contábil aparece."]) await item(i).getByLabel("Passou").check();
  await gil.getByRole("radio", { name: "Com a skill ficou melhor" }).check();

  // passo 6, sem saldo: aprovar e baixar continuam
  await limite(page, "gil.skill@exemplo.com", "0,01");
  await gil.getByLabel("Quando eu não confiaria nesta skill?").fill("Eu não confiaria nela para bancos, porque EBITDA não serve para eles.");
  await gil.getByRole("button", { name: "Aprovar a skill" }).click();
  await expect(gil.getByText("Skill aprovada.")).toBeVisible();
  await expect(gil.getByText("6 de 6 passos feitos")).toBeVisible();
  await expect(gil.getByText("No Claude, abra Customize > Skills.")).toBeVisible();
  const [arquivo] = await Promise.all([gil.waitForEvent("download"), gil.getByRole("link", { name: "Baixar a skill em ZIP" }).click()]);
  expect(arquivo.suggestedFilename()).toBe("ficha-de-empresa.zip");
  await arquivo.saveAs("test-results/ficha-de-empresa.zip");
  const dentro = unzipSync(readFileSync("test-results/ficha-de-empresa.zip"));
  expect(strFromU8(dentro["ficha-de-empresa/SKILL.md"]).split("## O que esta skill não faz")[1]).toContain("Eu não confiaria nela para bancos");
  await gil.getByLabel("O que mudar na skill").fill("Mude algo");
  await gil.getByRole("button", { name: "Mudar a skill" }).click();
  await expect(alerta).toContainText("Ela não foi feita");
  await semFalhasCriticas(gil);
  await gil.screenshot({ path: "test-results/skill-6.png", fullPage: true });
  await gil.setViewportSize({ width: 390, height: 800 });
  expect(await gil.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await gil.screenshot({ path: "test-results/skill-celular.png", fullPage: true });

  // apagar pede confirmação
  await gil.getByRole("button", { name: "Apagar e recomeçar" }).click();
  await expect(gil.getByText("o gasto não volta ao saldo")).toBeVisible();
  await semFalhasCriticas(gil);
  await gil.getByRole("button", { name: "Cancelar" }).click();
  await expect(gil.getByText("6 de 6 passos feitos")).toBeVisible();
  await gil.getByRole("button", { name: "Apagar e recomeçar" }).click();
  await gil.getByRole("button", { name: "Apagar tudo" }).click();
  await expect(gil.getByText("0 de 6 passos feitos")).toBeVisible();
  await expect(gil.getByLabel("Qual é a tarefa?")).toHaveValue("");
});

test("partir da ficha da wiki: ela entra como o trabalho feito; outro aluno não a vê", async ({ browser }) => {
  test.setTimeout(60_000);
  const [hugo, iris] = [await aluno(page, browser, "hugo.skill@exemplo.com"), await aluno(page, browser, "iris.skill@exemplo.com")];
  await hugo.goto("/cobertura");
  await hugo.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
  await hugo.getByRole("button", { name: "Salvar cobertura" }).click();
  await expect(hugo.getByRole("heading", { name: "Wiki do setor" })).toBeVisible();
  await hugo.goto("/wiki/empresa-020010");
  await hugo.getByRole("button", { name: "Gerar página" }).click();
  await expect(hugo.getByText("Texto pronto. Agora revise.")).toBeVisible();
  await hugo.goto("/skill");
  await hugo.getByLabel("Partir de").selectOption({ label: "Ficha da Equatorial, da sua wiki" });
  await expect(hugo.getByLabel("Qual é a tarefa?")).toHaveValue(/Montar a ficha financeira/);
  await semFalhasCriticas(hugo);
  await hugo.getByRole("button", { name: "Salvar tarefa" }).click();
  await expect(hugo.getByText("2 de 6 passos feitos")).toBeVisible();
  await expect(hugo.getByText("Equatorial, exercício de 2025")).toBeVisible();
  await iris.goto("/skill");
  await expect(iris.getByText("0 de 6 passos feitos")).toBeVisible();
  await expect(iris.getByLabel("Partir de")).toHaveCount(0);
});

test("sem login, nada é feito nem baixado", async ({ request }) => {
  expect((await request.post("/skill/gerar", { data: { acao: "fazer", texto: "x" } })).status()).toBe(401);
  for (const url of ["/skill", "/skill/zip"]) expect((await request.get(url, { maxRedirects: 0 })).status()).toBe(307);
});
