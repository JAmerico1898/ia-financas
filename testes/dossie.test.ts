import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { coberturaDe, salvarCobertura, type Cobertura } from "../src/lib/cobertura.ts";
import { compactar, conclusoesDe, dossieEmPartes, juntar, marcarNaoRevisado, materialDo, wikiEmPartes } from "../src/lib/dossie.ts";
import { mudarLimite } from "../src/lib/gasto.ts";
import { acharPagina, paginasDe, promptPadrao } from "../src/lib/paginas.ts";
import type { Fonte } from "../src/lib/texto.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { concluir, custoMaximo, gerar, paginaDe } from "../src/lib/wiki.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";
import { claudeSimulado, type Bloco } from "./claude-simulado.ts";

const f = (url: string): Fonte => ({ url, titulo: url, trechos: ["t"], acesso: "01/01/2027" });
const uso = { input_tokens: 1000, output_tokens: 1000 };
const cita = (url: string) => ({ url, title: "Título", cited_text: "trecho" });
const CONCLUSAO = "O contrato vem antes do balanço para quem analisa este setor.";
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
const aprovada = async (chave: string, texto: string, url: string) => {
  responder({ texto: `# ${chave}\n\n` }, { texto, citacoes: [cita(url)] });
  await pedir(chave);
  expect(await concluir(db, ana, "energia", chave, 1, CONCLUSAO, true)).toBeNull();
};

test("há um dossiê por empresa da cobertura, fora da contagem da wiki", () => {
  expect(acharPagina(cob, DOSSIE)?.titulo).toBe("Dossiê: Equatorial");
  expect(acharPagina(cob, "dossie-010456")).toBeUndefined();
  expect(paginasDe(cob).some((p) => p.chave.startsWith("dossie"))).toBe(false);
});

test("o prompt pede as seções da spec e não pede as conclusões do aluno", () => {
  const p = promptPadrao(cob, DOSSIE);
  for (const s of ["Como a empresa ganha dinheiro", "Números e pares", "Regulação", "Riscos", "Cinco perguntas prováveis", "duas páginas"]) expect(p).toContain(s);
  expect(p).not.toMatch(/conclus/i);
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
  responder({ texto: "# Visão\n\nRascunho" }); await pedir("visao"); // em revisão: não conta
  responder({ busca: true }, { texto: "# Equatorial: dossiê\n\n## Como a empresa ganha dinheiro\n\nTarifa.\n\n## Riscos\n\n" }, { texto: "Juros", citacoes: [cita("https://n.com")] });
  expect(await pedir(DOSSIE)).toEqual({ ok: true });
  expect(enviado()).toContain("Não há páginas aprovadas");
  expect(enviado()).not.toContain("Rascunho");
  expect((await paginaDe(db, ana, "energia", DOSSIE))!.texto).toBe("# Equatorial: dossiê\n\n## Como a empresa ganha dinheiro (não revisado)\n\nTarifa.\n\n## Riscos (não revisado)\n\nJuros [1]");
});

test("com páginas aprovadas, elas vão no pedido com as fontes delas, sem a conclusão nem a ficha de outra empresa", async () => {
  await aprovada("visao", "Regula a ANEEL", "https://a.com");
  await aprovada("empresa-020010", "Atua no Norte", "https://b.com");
  await aprovada("empresa-015253", "Atua em MT", "https://c.com");
  responder({ texto: "# E\n\n## Negócio\n\nNorte [2].\n\n## Riscos\n\n" }, { texto: "Novo", citacoes: [cita("https://n.com")] });
  expect(await pedir(DOSSIE)).toEqual({ ok: true });
  for (const t of ["Regula a ANEEL [1]", "Atua no Norte [2]"]) expect(enviado()).toContain(t);
  expect(enviado()).not.toContain("Atua em MT");
  expect(enviado()).not.toContain(CONCLUSAO);
  const p = (await paginaDe(db, ana, "energia", DOSSIE))!;
  expect(p.texto).toBe("# E\n\n## Negócio\n\nNorte [1].\n\n## Riscos (não revisado)\n\nNovo [2]");
  expect(p.fontes.map((x) => x.url)).toEqual(["https://b.com", "https://n.com"]);
});

test("o custo máximo do dossiê conta as páginas aprovadas", async () => {
  const antes = custoMaximo(cob, null, "gerar", await materialDo(db, ana, cob, DOSSIE));
  await aprovada("visao", "x".repeat(30_000), "https://a.com");
  expect(custoMaximo(cob, null, "gerar", await materialDo(db, ana, cob, DOSSIE))).toBeGreaterThan(antes + 0.02);
});

test("as conclusões do dossiê são as das páginas do setor e da ficha da empresa", async () => {
  expect(await conclusoesDe(db, ana, cob, DOSSIE)).toEqual([]);
  await aprovada("visao", "A", "https://a.com");
  await aprovada("empresa-015253", "B", "https://b.com");
  expect(await conclusoesDe(db, ana, cob, DOSSIE)).toEqual([{ titulo: "Visão do setor", conclusao: CONCLUSAO }]);
});

test("dossiê para exportar: título, conclusões e o resto; sem conclusão, o aviso", () => {
  const p = { texto: "# E\n\n## Negócio\n\nA [1].", fontes: [f("a")] };
  expect(dossieEmPartes(p, [{ titulo: "Visão do setor", conclusao: "Minha ideia." }]).partes.map((x) => x.texto)).toEqual(["# E", "## Conclusões do aluno\n\n**Visão do setor:** Minha ideia.", "## Negócio\n\nA [1]."]);
  expect(dossieEmPartes(p, []).partes[1].texto).toContain("Você ainda não escreveu suas conclusões.");
});

test("wiki para exportar: páginas na ordem, estado, conclusão, números e fontes únicas, mesmo sem saldo", async () => {
  await aprovada("visao", "Um", "https://a.com");
  responder({ texto: "# Drivers\n\n" }, { texto: "Dois", citacoes: [cita("https://b.com")] }); await pedir("drivers");
  await mudarLimite(db, ana, 0);
  const w = (await wikiEmPartes(db, ana, cob))!;
  const tudo = w.partes.map((p) => p.texto).join("\n\n");
  expect(tudo).toMatch(/# Visão do setor\n[^]*Um \[1\][^]*## Minha conclusão[^]*O contrato vem antes[^]*# Drivers e macro \(em revisão\)[^]*Dois \[2\][^]*# Números[^]*52\.073,8/);
  expect(w.fontes.map((x) => x.url)).toEqual(["https://a.com", "https://b.com"]);
});

test("wiki sem nenhuma página não é exportada", async () => {
  expect(await wikiEmPartes(db, ana, cob)).toBeNull();
});
