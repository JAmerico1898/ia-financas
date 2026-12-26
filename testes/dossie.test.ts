import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { coberturaDe, salvarCobertura, type Cobertura } from "../src/lib/cobertura.ts";
import { cerebroDe, registrar } from "../src/lib/cerebro.ts";
import { comentariosDe, compactar, dossieEmPartes, juntar, marcarNaoRevisado, materialDo } from "../src/lib/dossie.ts";
import { acharPagina, paginasDe, promptPadrao } from "../src/lib/paginas.ts";
import type { Fonte } from "../src/lib/texto.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { custoMaximo, gerar, paginaDe } from "../src/lib/wiki.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";
import { comPagina } from "./cerebro-de-teste.ts";
import { claudeSimulado, type Bloco } from "./claude-simulado.ts";

const f = (url: string): Fonte => ({ url, titulo: url, trechos: ["t"], acesso: "01/01/2027" });
const uso = { input_tokens: 1000, output_tokens: 1000 };
const cita = (url: string) => ({ url, title: "Título", cited_text: "trecho" });
let db: Banco, ana: string, cob: Cobertura, sim: Awaited<ReturnType<typeof claudeSimulado>>;
const responder = (...blocos: Bloco[]) => sim.fila.push({ tipo: "completa", texto: "", blocos, uso });
const pedir = (chave: string, modo: "gerar" | "revisar" | "pesquisar" = "gerar") => gerar(db, sim.cliente, ana, cob, chave, { modo, pedido: "Escreva" });
const enviado = () => (sim.pedidos.at(-1)!.messages as { content: string }[])[0].content;
const DOSSIE = "dossie-020010";

beforeAll(async () => { db = await bancoDeTeste(); sim = await claudeSimulado(); });
afterAll(() => sim.fechar());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  sim.fila.length = sim.pedidos.length = 0;
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com");
  [{ id: ana }] = await listarAlunos(db);
  await salvarCobertura(db, ana, "energia", ["020010", "015253", "018660"]);
  cob = (await coberturaDe(db, ana))!;
});
test("há um dossiê por empresa da cobertura, fora da contagem da wiki", () => {
  expect(acharPagina(cob, DOSSIE)?.titulo).toBe("Dossiê: Equatorial");
  expect(acharPagina(cob, "dossie-010456")).toBeUndefined();
  expect(paginasDe(cob).some((p) => p.chave.startsWith("dossie"))).toBe(false);
});

test("o prompt pede as seções da spec e não pede os comentários do aluno", () => {
  const p = promptPadrao(cob, DOSSIE);
  for (const s of ["Como a empresa ganha dinheiro", "Números e pares", "Regulação", "Riscos", "Cinco perguntas prováveis", "duas páginas"]) expect(p).toContain(s);
  expect(p).not.toMatch(/conclus|coment/i);
  expect(p).toContain("sem numerar os títulos");
});

test("juntar renumera as fontes, sem repetir endereço, e retira marcador sem fonte", () => {
  const r = juntar([{ texto: "A [1]. B [2].", fontes: [f("a"), f("b")] }, { texto: "C [1]. D [2]. E [3].", fontes: [f("b"), f("c")] }]);
  expect(r.textos).toEqual(["A [1]. B [2].", "C [2]. D [3]. E."]);
  expect(r.fontes.map((x) => x.url)).toEqual(["a", "b", "c"]);
});

test("compactar numera pela ordem de uso e descarta fonte não citada", () => {
  expect(compactar("X [3]. Y [1] [3]. [CVM]", [f("a"), f("b"), f("c")])).toEqual({ texto: "X [1]. Y [2] [1]. [CVM]", fontes: [f("c"), f("a")] });
});

test("seção com fonte ou trecho novo é marcada como não revisada; a apoiada na wiki, não", () => {
  const t = "# T\n\n## Negócio\n\nA [1].\n\n## Riscos\n\nB [2].\n\n## Regulação (não revisado)\n\nC [1].";
  const marcado = "# T\n\n## Negócio\n\nA [1].\n\n## Riscos (não revisado)\n\nB [2].\n\n## Regulação (não revisado)\n\nC [1].";
  const aprovado = (...fontes: Fonte[]) => ({ textos: ["x"], fontes });
  expect(marcarNaoRevisado(t, [f("a"), f("b")], aprovado(f("a")))).toBe(marcado);
  expect(marcarNaoRevisado(t, [f("a"), { ...f("b"), trechos: ["t", "novo"] }], aprovado(f("b"), f("a")))).toBe(marcado); // mesmo endereço, trecho novo
  expect(marcarNaoRevisado(t, [f("a"), f("b")], { textos: [], fontes: [] }).match(/\(não revisado\)/g)).toHaveLength(3);
});

test("número com fonte que não está nas páginas aprovadas também marca a seção", () => {
  const m = { textos: ["Lucro de R$ 10,5 milhões [1]."], fontes: [f("a")] };
  const secao = (t: string) => marcarNaoRevisado(`## S\n\n${t}`, [f("a")], m).includes("(não revisado)");
  expect(secao("Lucro de R$ 10,5 milhões [1].")).toBe(false);
  expect(secao("Lucro de R$ 572,9 milhões [1].")).toBe(true);
  expect(secao("Receita de R$ 99,9 milhões [CVM].")).toBe(false);
  expect(secao("| Receita | 99,9 [CVM] |\n| Dívida | 88,8 [CVM]; empresa: 77,7 [1] |")).toBe(true);
});

test("pedir uma mudança não tira a marca, mesmo que o Claude a apague", async () => {
  responder({ texto: "# E\n\n## Riscos\n\nJuros." }); await pedir(DOSSIE);
  responder({ texto: "# E\n\n## Riscos\n\nJuros altos." });
  expect(await pedir(DOSSIE, "revisar")).toEqual({ ok: true });
  expect((await paginaDe(db, ana, "energia", DOSSIE))!.texto).toBe("# E\n\n## Riscos (não revisado)\n\nJuros altos.");
});

test("critério 8: sem página aprovada, todas as seções saem marcadas, mesmo que o Claude esqueça", async () => {
  await comPagina(db, ana, "Visão do setor", "Rascunho", { estado: "revisao" }); // não aceita: não conta
  responder({ busca: true }, { texto: "# Equatorial: dossiê\n\n## Como a empresa ganha dinheiro\n\nTarifa.\n\n## Riscos\n\n" }, { texto: "Juros", citacoes: [cita("https://n.com")] });
  expect(await pedir(DOSSIE)).toEqual({ ok: true });
  expect(enviado()).toContain("Não há páginas aprovadas");
  expect(enviado()).not.toContain("Rascunho");
  expect((await paginaDe(db, ana, "energia", DOSSIE))!.texto).toBe("# Equatorial: dossiê\n\n## Como a empresa ganha dinheiro (não revisado)\n\nTarifa.\n\n## Riscos (não revisado)\n\nJuros [1]");
});

test("critério 8: sem nenhum cérebro, o dossiê sai só com o setor e as empresas", async () => {
  expect(await cerebroDe(db, ana)).toBeNull();
  responder({ texto: "# E\n\n## Riscos\n\n" }, { texto: "Juros", citacoes: [cita("https://n.com")] });
  expect(await pedir(DOSSIE)).toEqual({ ok: true });
  expect((await paginaDe(db, ana, "energia", DOSSIE))!.texto).toContain("## Riscos (não revisado)");
  expect(await comentariosDe(db, ana)).toEqual([]);
});

test("com páginas aceitas, elas vão no pedido com as fontes delas, sem os comentários nem a ficha de outra empresa", async () => {
  await comPagina(db, ana, "Visão do setor", "Regula a ANEEL [1]. Veja [Números](numeros.md).", { url: "https://a.com" });
  await comPagina(db, ana, "Equatorial", "Atua no Norte [1]", { url: "https://b.com" });
  await comPagina(db, ana, "Energisa", "Atua em MT [1]", { url: "https://c.com" });
  await registrar(db, (await cerebroDe(db, ana))!.id, { tipo: "fonte", titulo: "ITR", linhas: [], comentario: "Minha leitura." });
  responder({ texto: "# E\n\n## Negócio\n\nNorte [2].\n\n## Riscos\n\n" }, { texto: "Novo", citacoes: [cita("https://n.com")] });
  expect(await pedir(DOSSIE)).toEqual({ ok: true });
  for (const t of ["Regula a ANEEL [1]. Veja Números.", "Atua no Norte [2]"]) expect(enviado()).toContain(t);
  expect(enviado()).not.toContain("Atua em MT");
  expect(enviado()).not.toContain("Minha leitura.");
  const p = (await paginaDe(db, ana, "energia", DOSSIE))!;
  expect(p.texto).toBe("# E\n\n## Negócio\n\nNorte [1].\n\n## Riscos (não revisado)\n\nNovo [2]");
  expect(p.fontes.map((x) => x.url)).toEqual(["https://b.com/", "https://n.com"]);
});

test("fontes sem endereço não se confundem, e a tabela da CVM continua como [CVM]", async () => {
  await comPagina(db, ana, "Visão do setor", "Um [1].");
  await comPagina(db, ana, "Drivers e macro", "Dois [1].");
  await comPagina(db, ana, "Números", "Receita de 52.073,8 [1].", { tipo: "cvm" });
  const m = (await materialDo(db, ana, cob, DOSSIE))!;
  expect(m.textos).toEqual(["Um [1].", "Dois [2].", "Receita de 52.073,8 [CVM]."]);
  expect(m.fontes).toMatchObject([{ url: "", titulo: expect.stringContaining("Fonte de Visão do setor") }, { url: "", titulo: expect.stringContaining("Fonte de Drivers e macro") }]);
  const doDossie = "# E\n\n## Negócio\n\nDois [2].";
  expect(marcarNaoRevisado(doDossie, m.fontes, m)).toBe(doDossie);
});

test("páginas de um cérebro de outro assunto não entram", async () => {
  await comPagina(db, ana, "Sono", "Dormir bem [1].", { modelo: "outro" });
  expect((await materialDo(db, ana, cob, DOSSIE))!.textos).toEqual([]);
});

test("o custo máximo do dossiê conta as páginas aceitas", async () => {
  const antes = custoMaximo(cob, null, "gerar", await materialDo(db, ana, cob, DOSSIE));
  await comPagina(db, ana, "Visão do setor", "x".repeat(30_000));
  expect(custoMaximo(cob, null, "gerar", await materialDo(db, ana, cob, DOSSIE))).toBeGreaterThan(antes + 0.02);
});

test("os comentários do dossiê são os que o aluno escreveu nas mudanças; entrada sem comentário não aparece", async () => {
  await comPagina(db, ana, "Visão do setor", "A [1]");
  const id = (await cerebroDe(db, ana))!.id;
  await registrar(db, id, { tipo: "fonte", titulo: "ITR do 3T26", linhas: ["x"], comentario: "A dívida subiu." });
  await registrar(db, id, { tipo: "revisao", titulo: "Correções da revisão", linhas: ["y"] });
  expect(await comentariosDe(db, ana)).toEqual([{ titulo: "ITR do 3T26", comentario: "A dívida subiu." }]);
});

test("dossiê para exportar: título, comentários e o resto; sem comentário, a seção some", () => {
  const p = { texto: "# E\n\n## Negócio\n\nA [1].", fontes: [f("a")] };
  expect(dossieEmPartes(p, [{ titulo: "ITR", comentario: "Minha ideia." }]).partes.map((x) => x.texto)).toEqual(["# E", "## Comentários do aluno\n\n**ITR:** Minha ideia.", "## Negócio\n\nA [1]."]);
  expect(dossieEmPartes(p, []).partes.map((x) => x.texto)).toEqual(["# E", "## Negócio\n\nA [1]."]);
});
