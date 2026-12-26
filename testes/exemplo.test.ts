import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { converter, coletar, montarExemplo, paginasQueVao, registroDaWiki, type FonteDoRoteiro, type Lida, type Roteiro } from "../scripts/exemplo.ts";
import type { Banco } from "../src/lib/banco.ts";
import { apagarCerebro, cerebroDe, criarCerebro, registroDe, salvarRegras } from "../src/lib/cerebro.ts";
import { guardarResposta, perguntar } from "../src/lib/chat.ts";
import { aceitarPaginas, editarPagina, escreverPagina, paginasDoCerebro, versoesDaPagina, voltarPagina } from "../src/lib/escrita.ts";
import { exemploDe, exemploVisivel, gravarExemplo, type Exemplo } from "../src/lib/exemplo.ts";
import { fontesDe, guardarFonte, retirarFonte } from "../src/lib/fontes.ts";
import { zipDoCerebro } from "../src/lib/levar.ts";
import { decidir, mudancaDe, mudancaDoCerebro, planejar, proporMudancas } from "../src/lib/nova-fonte.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";
import { claudeSimulado, type Leitura } from "./claude-simulado.ts";
import { comPagina } from "./cerebro-de-teste.ts";
import amostra from "./amostras/exemplo.json" with { type: "json" };

const EXEMPLO = amostra as unknown as Exemplo;
let db: Banco, ana: string;
let sim: Awaited<ReturnType<typeof claudeSimulado>>;

beforeAll(async () => { db = await bancoDeTeste(); sim = await claudeSimulado(); });
afterAll(() => sim.fechar());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  sim.fila.length = sim.pedidos.length = 0;
  await db("DELETE FROM cerebros");
  await db("DELETE FROM chamadas");
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com");
  [{ id: ana }] = await listarAlunos(db);
});
afterEach(() => vi.unstubAllEnvs());

// ---- No banco ----

test("gravar guarda fontes, páginas, a mudança decidida e o registro; repetir substitui", async () => {
  await gravarExemplo(db, EXEMPLO);
  await gravarExemplo(db, EXEMPLO);
  expect(await db("SELECT exemplo, usuario_id, estrutura_aprovada FROM cerebros")).toEqual([{ exemplo: true, usuario_id: null, estrutura_aprovada: true }]);
  const c = (await exemploDe(db))!;
  const fontes = await fontesDe(db, c.id), paginas = await paginasDoCerebro(db, c.id);
  expect(fontes.map((f) => f.slug)).toEqual(EXEMPLO.fontes.map((f) => f.slug));
  expect(fontes.map((f) => f.blocos)).toEqual(EXEMPLO.fontes.map((f) => f.blocos));
  expect(paginas.map((p) => [p.slug, p.versao, p.estado])).toEqual([["setor", 1, "aceita"], ["alfa", 2, "aceita"]]);
  expect(paginas[1].texto).toBe(EXEMPLO.paginas[1].versoes[1].texto);
  expect(paginas[1].fontes).toEqual(["relatorio-alfa", "noticia-alfa", "resultado-alfa"]);
  expect(await versoesDaPagina(db, paginas[1].id)).toMatchObject([{ numero: 2, origem: "mudanca" }, { numero: 1, origem: "gerar" }]);
  expect((await registroDe(db, c.id)).map((e) => [e.tipo, e.titulo, e.criadaEm.toISOString().slice(0, 10)])).toEqual(EXEMPLO.registro.map((e) => [e.tipo, e.titulo, e.data]));
});

test("a mudança do exemplo abre decidida, com o antes e o depois de cada página", async () => {
  await gravarExemplo(db, EXEMPLO);
  const c = (await exemploDe(db))!;
  const [{ id }] = await db<{ id: string }>("SELECT id FROM cerebro_mudancas");
  const m = (await mudancaDoCerebro(db, c, id))!;
  expect(m).toMatchObject({ situacao: "decidida", fonte: { slug: "resultado-alfa" }, contradicoes: [{ slug: "alfa", trecho: "A concessão vence em 2027" }] });
  expect(m.itens).toMatchObject([{ slug: "alfa", proposta: { situacao: "aceita", antes: EXEMPLO.paginas[1].versoes[0].texto, texto: EXEMPLO.paginas[1].versoes[1].texto } }]);
  expect(await mudancaDe(db, ana, id)).toBeNull(); // pelo caminho do aluno, não existe
});

test("link, citação ou fonte que não existe: nada é gravado, e o exemplo anterior fica", async () => {
  await gravarExemplo(db, EXEMPLO);
  const com = (muda: (e: Exemplo) => void) => { const e = structuredClone(EXEMPLO); muda(e); return gravarExemplo(db, e); };
  await expect(com((e) => { e.paginas[0].versoes[0].texto += "\n\nVeja [Beta](beta.md)."; })).rejects.toThrow(/beta\.md/);
  await expect(com((e) => { e.paginas[0].versoes[0].texto += " Mais um fato [9]."; })).rejects.toThrow(/\[9\]/);
  await expect(com((e) => { e.paginas[0].versoes[0].citacoes[0].bloco = 50; })).rejects.toThrow(/lei-do-setor/);
  await expect(com((e) => { e.mudanca.fonte = "outra"; })).rejects.toThrow(/outra/);
  expect((await paginasDoCerebro(db, (await exemploDe(db))!.id)).length).toBe(2);
});

// ---- Quem vê ----

test("o aluno só vê o exemplo com EXEMPLO_LIBERADO=1; o professor vê antes, para conferir", async () => {
  const aluno = { papel: "aluno" as const }, professor = { papel: "professor" as const };
  expect(await exemploVisivel(db, professor)).toBeNull(); // ainda não foi gravado
  await gravarExemplo(db, EXEMPLO);
  for (const valor of ["", "0", "true"]) {
    vi.stubEnv("EXEMPLO_LIBERADO", valor);
    expect(await exemploVisivel(db, aluno)).toBeNull();
    expect(await exemploVisivel(db, professor)).toMatchObject({ exemplo: true });
  }
  vi.stubEnv("EXEMPLO_LIBERADO", "1");
  expect(await exemploVisivel(db, aluno)).toMatchObject({ exemplo: true, assunto: EXEMPLO.assunto });
});

// ---- Ninguém altera ----

const TABELAS = ["cerebro_fontes", "cerebro_paginas", "cerebro_mudancas", "cerebro_registro"];
async function retrato(id: string) {
  const linhas = await Promise.all([
    db("SELECT * FROM cerebros WHERE id = $1", [id]),
    ...TABELAS.map((t) => db(`SELECT * FROM ${t} WHERE cerebro_id = $1 ORDER BY id`, [id])),
    db("SELECT v.* FROM cerebro_versoes v JOIN cerebro_paginas p ON p.id = v.pagina_id WHERE p.cerebro_id = $1 ORDER BY v.pagina_id, v.numero", [id]),
    db("SELECT e.* FROM cerebro_propostas e JOIN cerebro_mudancas m ON m.id = e.mudanca_id WHERE m.cerebro_id = $1 ORDER BY e.id", [id]),
  ]);
  return JSON.stringify(linhas);
}

test.each(["sem cérebro", "com cérebro"])("aluno %s: nenhuma ação direta altera o exemplo", async (caso) => {
  await gravarExemplo(db, EXEMPLO);
  if (caso === "com cérebro") await comPagina(db, ana, "Setor", "A tarifa define a receita [1].", { modelo: "outro" });
  const c = (await exemploDe(db))!;
  const [fonte] = await fontesDe(db, c.id), [{ id: mudanca }] = await db<{ id: string }>("SELECT id FROM cerebro_mudancas WHERE cerebro_id = $1", [c.id]);
  const [{ id: proposta }] = await db<{ id: string }>("SELECT id FROM cerebro_propostas");
  const antes = await retrato(c.id);

  await editarPagina(db, ana, "alfa", 2, "Outro texto");
  await editarPagina(db, ana, "setor", 1, "Outro texto");
  await voltarPagina(db, ana, "alfa", 1);
  await aceitarPaginas(db, ana, ["setor", "alfa"]);
  await escreverPagina(db, sim.cliente, ana, "alfa", "gerar");
  await planejar(db, sim.cliente, ana, fonte.id);
  await proporMudancas(db, sim.cliente, ana, mudanca, [c.id]);
  await decidir(db, ana, mudanca, [{ propostaId: proposta, aceitar: false }], "comentário");
  await retirarFonte(db, ana, fonte.id);
  await guardarFonte(db, ana, { titulo: "Nova", tipo: "artigo", blocos: [{ rotulo: "trecho 1", texto: "texto" }] }, true);
  const meu = await cerebroDe(db, ana);
  if (meu) await perguntar(db, sim.cliente, ana, meu, "Quando vence a concessão?");
  await guardarResposta(db, ana, fonte.id, "Título");
  await salvarRegras(db, ana, "Outras regras");
  await zipDoCerebro(db, ana);
  await apagarCerebro(db, ana);
  await criarCerebro(db, ana, { modelo: "outro", assunto: "Meu", objetivo: "Meu" });

  expect(await retrato(c.id)).toBe(antes);
  expect((await cerebroDe(db, ana))!.id).not.toBe(c.id);
});

// ---- Da wiki para o exemplo ----

const FONTES: Record<string, Lida> = {
  relatorio: { slug: "relatorio", titulo: "Relatório", url: "https://a.com/r.pdf", tipo: "empresa", acesso: "2026-12-26", resumo: "r", cortada: false, blocos: [{ rotulo: "página 3", texto: "Receita de 42.751,3" }, { rotulo: "página 9", texto: "Dívida de\n16.804,0" }] },
};
const WIKI = `# Alfa

> Situação: redigido em 23/12/2026. Ainda não conferido pelo professor.

## Números

| Indicador | Valor | Tipo de fonte |
| --- | --- | --- |
| Receita | R$ 42,8 bi | Relatório, p. 3 |

Fontes, acesso em 23/12/2026:

- https://a.com/r.pdf

- A dívida é de R$ 16,8 bilhões. Fonte: https://a.com/r.pdf, acesso em 23/12/2026.
- O prazo vai até 2045 (apresentação, p. 5: https://b.com/x.pdf). Ver [Beta](../empresas/beta.md) e [Setor](../setor.md).

Prazo: DFP 2025, p. 71 (https://a.com/r.pdf), contrato 046/1999.

## Histórico

Ver [Registro de atualizações](../registro-de-atualizacoes.md).
`;

test("converter tira o cabeçalho e os endereços, acerta os links e põe a citação no trecho", () => {
  const r = converter(WIKI, {
    trocas: [["Tipo de fonte", "Fonte"]],
    citacoes: [["Relatório, p. 3", ["relatorio p3"]], ["R$ 16,8 bilhões.", ["relatorio ~dívida de 16.804,0", "relatorio p3"]], ["até 2045 (apresentação, p. 5)", ["outra p5"]]],
  }, FONTES);
  expect(r.texto).toBe(`## Números

| Indicador | Valor | Fonte |
| --- | --- | --- |
| Receita | R$ 42,8 bi | Relatório, p. 3 [1] |

- A dívida é de R$ 16,8 bilhões. [2] [1]
- O prazo vai até 2045 (apresentação, p. 5) [sem fonte]. Ver [Beta](beta.md) e [Setor](setor.md).`);
  expect(r.citacoes).toEqual([{ fonte: "relatorio", bloco: 0 }, { fonte: "relatorio", bloco: 1 }]);
  expect(r.pendencias).toEqual([{ trecho: "até 2045 (apresentação, p. 5)", ref: "outra p5", motivo: "a fonte não foi guardada" }]);
});

test("converter avisa quando a página ou o texto não está na fonte, e recusa trecho que não está na wiki", () => {
  const r = converter(WIKI, { trocas: [], citacoes: [["R$ 42,8 bi", ["relatorio p4", "relatorio ~99.999,9"]]] }, FONTES);
  expect(r.pendencias.map((p) => p.motivo)).toEqual(["a fonte não tem essa página", "o texto não está na fonte"]);
  expect(r.texto).toContain("R$ 42,8 bi [sem fonte] |");
  expect(() => converter(WIKI, { trocas: [], citacoes: [["não existe", ["relatorio p3"]]] }, FONTES)).toThrow(/não existe/);
  expect(() => converter(WIKI, { trocas: [["não existe", "x"]], citacoes: [] }, FONTES)).toThrow(/não existe/);
  expect(() => converter(WIKI, { trocas: [], citacoes: [["R$", ["relatorio p3"]]] }, FONTES)).toThrow(/mais de uma vez/);
});

test("de um PDF longo vão até 100 páginas: as citadas, as vizinhas delas e o começo", () => {
  const todas = Array.from({ length: 163 }, (_, i) => ({ numero: i + 1, texto: `texto ${i + 1}` }));
  const vao = paginasQueVao(todas, [60, 150]);
  expect(vao).toHaveLength(100);
  for (const n of [1, 59, 60, 61, 149, 150, 151]) expect(vao.map((p) => p.numero)).toContain(n);
  expect(vao.map((p) => p.numero)).toEqual(vao.map((p) => p.numero).toSorted((a, b) => a - b));
  expect(paginasQueVao(todas.slice(0, 50), [2])).toHaveLength(50);
});

test("o registro da wiki vira entradas, sem a linha-modelo", () => {
  expect(registroDaWiki(`| Data | Empresa | Informe | Páginas alteradas | O que mudou |
| --- | --- | --- | --- | --- |
| 23/12/2026 | Todas | Carga inicial | Todas | Criação da wiki |
| 24/12/2026 | Alfa | DFP 2025 | alfa, numeros | Receita: antes dizia 1, agora diz 2 |
| [data] | [empresa] | [fato] | [páginas] | [antes] |`)).toEqual([
    { tipo: "criacao", titulo: "Carga inicial", linhas: ["Páginas: Todas", "Criação da wiki"], comentario: "", data: "2026-12-23" },
    { tipo: "fonte", titulo: "Alfa: DFP 2025", linhas: ["Páginas: alfa, numeros", "Receita: antes dizia 1, agora diz 2"], comentario: "", data: "2026-12-24" },
  ]);
});

test("montar: a página que muda ganha duas versões, e só a segunda cita a fonte nova", async () => {
  const roteiro: Roteiro = {
    assunto: "Setor", objetivo: "Aula", regras: "Regras",
    fontes: [
      { id: "relatorio", titulo: "Relatório", url: "https://a.com/r.pdf", tipo: "empresa" },
      { id: "nova", titulo: "Resultado do 3T26", url: "https://a.com/n.pdf", tipo: "empresa" },
      { id: "recusada", titulo: "Recusada", url: "https://a.com/x", tipo: "oficial" },
    ],
    paginas: [{ arquivo: "alfa.md", titulo: "Alfa", pergunta: "Como vai a Alfa?", trocas: [["Ver [Beta](../empresas/beta.md) e [Setor](../setor.md).", ""]], citacoes: [["Relatório, p. 3", ["relatorio p3"]], ["R$ 16,8 bilhões", ["relatorio p9"]]] }],
    mudanca: { fonte: "nova", acesso: "2026-12-26", comentario: "Olhar a dívida.", contradicoes: [], paginas: [{ slug: "alfa", porque: "Dívida nova.", trocas: [["R$ 16,8 bilhões", "R$ 17,0 bilhões em setembro de 2026"]], citacoes: [["R$ 17,0 bilhões em setembro de 2026", ["nova p1"]]] }] },
  };
  const fontes = { ...FONTES, nova: { ...FONTES.relatorio, slug: "nova", titulo: "Resultado do 3T26", url: "https://a.com/n.pdf", blocos: [{ rotulo: "página 1", texto: "17,0" }] } };
  const { exemplo, pendencias } = montarExemplo(roteiro, { "alfa.md": WIKI }, fontes);
  expect(pendencias).toEqual([]);
  expect(exemplo.fontes.map((f) => f.slug)).toEqual(["relatorio", "nova"]); // a recusada não entra
  const [v1, v2] = exemplo.paginas[0].versoes;
  expect(v1.texto).toContain("R$ 16,8 bilhões [2]");
  expect(v1.citacoes.map((c) => c.fonte)).toEqual(["relatorio", "relatorio"]);
  expect(v2.texto).toContain("R$ 17,0 bilhões em setembro de 2026 [2]");
  expect(v2.citacoes.map((c) => c.fonte)).toEqual(["relatorio", "nova"]);
  expect(exemplo.registro.at(-1)).toMatchObject({ tipo: "fonte", titulo: "Resultado do 3T26", comentario: "Olhar a dívida.", linhas: ["Páginas aceitas: Alfa", "Mudança em Alfa: antes dizia “- A dívida é de R$ 16,8 bilhões.”, agora diz “- A dívida é de R$ 17,0 bilhões em setembro de 2026.”"] });
  await gravarExemplo(db, exemplo);
  expect(await exemploDe(db)).not.toBeNull();
});

// ---- Guardar pela API, com teto ----

const lida = (l: Partial<Leitura> & object, tokens = 20_000) => sim.fila.push({ tipo: "completa", texto: "", blocos: [{ leitura: { url: "x", ...l } as Leitura }, { texto: "Resumo." }], uso: { input_tokens: tokens, output_tokens: 100 } });
const alvo = (id: string, resto: Partial<FonteDoRoteiro> = {}): FonteDoRoteiro => ({ id, titulo: `Fonte ${id}`, url: `https://a.gov.br/${id}`, tipo: "oficial", ...resto });

test("coletar guarda o que o site deixa e lista o que recusou, com o gasto", async () => {
  lida({ texto: "A lei define a tarifa. ".repeat(100) });
  lida({ erro: "url_not_accessible" });
  lida({ texto: "Download de Documento" });
  const salvas: string[] = [];
  const r = await coletar(sim.cliente, [alvo("um"), alvo("dois"), alvo("tres")], { gasto: 0, teto: 2 }, (id, f) => { salvas.push(`${id} ${f.blocos.length > 0} ${f.resumo}`); });
  expect(salvas).toEqual(["um true Resumo."]);
  expect(r.recusadas).toEqual([{ id: "dois", aviso: expect.stringContaining("O site não deixou") }, { id: "tres", aviso: expect.stringContaining("quase sem texto") }]);
  expect(r.gasto).toBeCloseTo(3 * (20_000 * 0.1e-6 + 100 * 0.5e-6), 6);
});

test("coletar nunca passa do teto, contando o que já foi gasto antes", async () => {
  lida({ texto: "Texto. ".repeat(300) }, 900_000); // US$ 0,45
  const r = await coletar(sim.cliente, [alvo("um"), alvo("dois")], { gasto: 1.2, teto: 2 }, () => {});
  expect(sim.pedidos).toHaveLength(1); // a segunda reservaria 0,51 sobre 1,65
  expect(r.recusadas).toEqual([{ id: "dois", aviso: expect.stringMatching(/saldo/) }]);
  expect(r.gasto).toBeLessThanOrEqual(2);
});
