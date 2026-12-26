import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { cerebroDe, criarCerebro, passosDoCerebro, registroDe, type Cerebro } from "../src/lib/cerebro.ts";
import type { CitacaoDaFonte } from "../src/lib/cerebro-texto.ts";
import { aceitarPaginas, editarPagina, paginaDoCerebro, paginasDoCerebro } from "../src/lib/escrita.ts";
import { aprovarEstrutura, retirarPagina, salvarPagina } from "../src/lib/estrutura.ts";
import { fontesDe, guardarFonte, type FonteBruta } from "../src/lib/fontes.ts";
import { mudarLimite } from "../src/lib/gasto.ts";
import { decidir, mudancaAberta, mudancaDe, planejar, proporMudancas } from "../src/lib/nova-fonte.ts";
import { conferirPeloApp, corrigir, custoDaRevisao, revisaoDe, revisar } from "../src/lib/revisar.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";
import { claudeSimulado, type Bloco } from "./claude-simulado.ts";

let db: Banco, ana: string, cer: Cerebro, fontes: FonteBruta[], antes: number;
let sim: Awaited<ReturnType<typeof claudeSimulado>>;
const uso = { input_tokens: 9000, output_tokens: 1000 };
const responder = (...blocos: Bloco[]) => sim.fila.push({ tipo: "completa", texto: "", blocos, uso });
type Bruto = { tipo: string; trechos?: { slug: string; trecho: string }[]; problema?: string; fontes?: string[]; busca?: string; titulo?: string; pergunta?: string };
const achar = (...achados: Bruto[]) => responder({ texto: JSON.stringify({ achados: achados.map((a) => ({ trechos: [], problema: "Confira.", fontes: [], busca: "", titulo: "", pergunta: "", ...a })) }) });
const rodar = () => revisar(db, sim.cliente, ana);
const paginas = () => paginasDoCerebro(db, cer.id);
const idDe = async (slug: string) => (await paginaDoCerebro(db, cer.id, slug))!.id;
const tipos = async () => (await revisaoDe(db, cer))!.achados.map((a) => a.tipo);
const registros = async () => (await registroDe(db, cer.id)).slice(antes);

async function escrever(slug: string, texto: string, citacoes: CitacaoDaFonte[] = [{ fonteId: fontes[0].id, bloco: 0 }]) {
  const [{ numero }] = await db<{ numero: number }>("SELECT coalesce(versao, 0) + 1 AS numero FROM cerebro_paginas WHERE cerebro_id = $1 AND slug = $2", [cer.id, slug]);
  await db("INSERT INTO cerebro_versoes (pagina_id, numero, origem, texto, citacoes) SELECT id, $3, 'gerar', $4, $5::jsonb FROM cerebro_paginas WHERE cerebro_id = $1 AND slug = $2", [cer.id, slug, numero, texto, JSON.stringify(citacoes)]);
  await db("UPDATE cerebro_paginas SET versao = $3 WHERE cerebro_id = $1 AND slug = $2", [cer.id, slug, numero]);
}

beforeAll(async () => { db = await bancoDeTeste(); sim = await claudeSimulado(); });
afterAll(() => sim.fechar());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  sim.fila.length = sim.pedidos.length = 0;
  await db("DELETE FROM chamadas");
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com");
  [ana] = (await listarAlunos(db)).map((a) => a.id);
  await criarCerebro(db, ana, { modelo: "outro", assunto: "Sono", objetivo: "Aula" });
  cer = (await cerebroDe(db, ana))!;
  for (const titulo of ["Guia de 2019", "Jornal", "Guia de 2026"]) await guardarFonte(db, ana, { titulo, tipo: "oficial", blocos: [1, 2].map((n) => ({ rotulo: `trecho ${n}`, texto: `${titulo}, parte ${n}. ${"Texto que só está na fonte. ".repeat(40)}` })) }, true);
  fontes = await fontesDe(db, cer.id);
  for (const [i, titulo] of ["Visão", "Fases", "Riscos"].entries()) await salvarPagina(db, ana, { titulo, pergunta: `O que é ${titulo}?`, fontes: [fontes[i % 2].slug] });
  await aprovarEstrutura(db, ana);
  // wiki limpa: cada página é citada por outra, e todo número tem fonte
  await escrever("visao", "Adultos dormem 7 horas [1]. Veja [Fases](fases.md) e [Riscos](riscos.md).");
  await escrever("fases", "Há 4 fases [1]. Volte à [Visão](visao.md).", [{ fonteId: fontes[1].id, bloco: 0 }]);
  await escrever("riscos", "Dormir pouco faz mal [1].");
  await aceitarPaginas(db, ana, ["visao", "fases", "riscos"]);
  antes = (await registroDe(db, cer.id)).length;
});

test("o app acha número sem citação, [sem fonte] e página solta, sem o Claude", async () => {
  expect(conferirPeloApp(await paginas())).toEqual([]);
  await escrever("visao", "Adultos dormem **7 horas**. Em idosos, o efeito é [sem fonte]. Veja [Fases](fases.md). Em 2019 [1], nada.\n\n| Fase | Tempo |\n|---|---|\n| Leve | 20 min |");
  const achados = conferirPeloApp(await paginas());
  expect(achados.map((a) => [a.id, a.tipo, a.slugs, a.trechos])).toEqual([
    [1, "sem-fonte", ["visao"], ["Adultos dormem 7 horas."]],
    [2, "sem-fonte", ["visao"], ["20 min"]],
    [3, "sem-fonte", ["visao"], ["Em idosos, o efeito é"]],
    [4, "solta", ["riscos"], []],
  ]);
  expect(achados[2].busca).toBe("Visão: Em idosos, o efeito é");
});

test("wiki limpa devolve lista vazia e conta como revisão feita, com registro", async () => {
  expect(await revisaoDe(db, cer)).toBeNull();
  achar();
  expect(await rodar()).toEqual({ ok: true, achados: [] });
  expect(await revisaoDe(db, cer)).toMatchObject({ achados: [], fora: [] });
  expect(await registros()).toMatchObject([{ tipo: "revisao", titulo: "Revisão", linhas: ["Nada encontrado"] }]);
  for (let i = 0; i < 3; i++) await db("INSERT INTO chat_perguntas (usuario_id, setor, pergunta, tipo) VALUES ($1, $2, '?', 'wiki')", [ana, cer.id]);
  expect((await passosDoCerebro(db, ana))[5]).toBe(true);
  expect(await mudancaAberta(db, cer.id)).toBeNull();
});

test("contradição plantada aparece com os dois trechos e as fontes de cada um; revisar não altera página", async () => {
  await escrever("fases", "Adultos dormem 9 horas [1]. Volte à [Visão](visao.md).", [{ fonteId: fontes[1].id, bloco: 0 }]);
  const como = await paginas();
  achar({ tipo: "contradicao", trechos: [{ slug: "visao", trecho: "Adultos dormem 7 horas" }, { slug: "fases.md", trecho: "Adultos dormem **9 horas** [1]" }], problema: "As horas não batem." });
  expect(await rodar()).toMatchObject({ ok: true, achados: [{ id: 1, tipo: "contradicao", slugs: ["visao", "fases"], trechos: ["Adultos dormem 7 horas", "Adultos dormem 9 horas"], sugestao: "As horas não batem." }] });
  expect(await paginas()).toEqual(como);
  expect((await revisaoDe(db, cer))!.achados[0]).toMatchObject({ corrigivel: true, trechos: [{ slug: "visao", titulo: "Visão", trecho: "Adultos dormem 7 horas", fontes: ["Guia de 2019"] }, { slug: "fases", fontes: ["Jornal"] }] });
  expect(await registros()).toMatchObject([{ tipo: "revisao", linhas: ["Contradição entre páginas: 1"] }]);
});

test("achado com trecho, página, tipo ou fonte que não existe é descartado", async () => {
  const bom = { slug: "visao", trecho: "Adultos dormem 7 horas" };
  achar(
    { tipo: "contradicao", trechos: [bom, { slug: "fases", trecho: "Adultos dormem 9 horas" }] }, // o segundo não existe
    { tipo: "contradicao", trechos: [bom] }, // falta o outro lado
    { tipo: "contradicao", trechos: [bom, bom] }, // o mesmo trecho
    { tipo: "vencido", trechos: [bom], fontes: ["inventada"] },
    { tipo: "sem-fonte", trechos: [{ slug: "inventada", trecho: "Adultos" }] },
    { tipo: "lacuna", trechos: [], busca: "sono em crianças" },
    { tipo: "lacuna", trechos: [bom], busca: "" },
    { tipo: "falta-pagina", trechos: [bom], titulo: "Visão", pergunta: "?" }, // já existe
    { tipo: "elogio", trechos: [bom] },
    { tipo: "lacuna", trechos: [bom], busca: "sono em crianças" },
  );
  expect(await rodar()).toMatchObject({ ok: true, achados: [{ tipo: "lacuna", busca: "sono em crianças" }] });
  expect(await tipos()).toEqual(["lacuna"]);
  expect((await revisaoDe(db, cer))!.achados[0].corrigivel).toBe(false); // é caso de procurar uma fonte
});

test("o pedido leva a wiki e a lista de fontes, sem o texto delas, sem ferramenta, e nada disso no system", async () => {
  achar();
  await rodar();
  const [p] = sim.pedidos as { model: string; tools?: unknown; system: string; output_config: { format?: unknown }; messages: unknown }[];
  expect(p.model).toBe("claude-sonnet-5-6");
  expect(p.tools).toBeUndefined();
  expect(p.output_config.format).toBeTruthy();
  expect(p.system).not.toContain("Adultos dormem");
  const corpo = JSON.stringify(p.messages);
  for (const x of ["Adultos dormem 7 horas [1]", fontes[2].slug, "Guia de 2026"]) expect(corpo).toContain(x);
  expect(corpo.split("Texto que só está na fonte.").length).toBeLessThan(80); // só o resumo de cada uma
  const [{ reserva }] = await db<{ reserva: number }>("SELECT reserva::float8 AS reserva FROM chamadas");
  expect(reserva).toBeLessThanOrEqual(await custoDaRevisao(db, cer));
});

test("a revisão tem espaço para raciocinar sobre a wiki inteira e ainda devolver a lista", async () => {
  sim.fila.push({ tipo: "completa", texto: JSON.stringify({ achados: [] }), uso: { input_tokens: 30_000, output_tokens: 12_000 } });
  expect((await revisar(db, sim.cliente, ana)).ok).toBe(true);
  // No site, dez páginas usaram 5,9 mil tokens só de raciocínio, e a lista chegou cortada no teto de 8 mil.
  expect(sim.pedidos.at(-1)).toMatchObject({ max_tokens: 16_000 });
});

test("falha, resposta que não serve e falta de saldo não deixam revisão nem trava", async () => {
  sim.fila.push({ tipo: "erro", status: 400 });
  expect(await rodar()).toMatchObject({ ok: false, aviso: expect.stringContaining("Nada foi descontado") });
  responder({ texto: "não é JSON" });
  expect(await rodar()).toMatchObject({ ok: false });
  await mudarLimite(db, ana, 0.001);
  expect(await rodar()).toMatchObject({ ok: false, aviso: expect.stringContaining("Ela não foi feita") });
  expect(await revisaoDe(db, cer)).toBeNull();
  expect(await mudancaAberta(db, cer.id)).toBeNull();
  expect(await registros()).toEqual([]);
});

test("uma revisão por vez, e não junto com uma fonte nova", async () => {
  sim.fila.push({ tipo: "completa", texto: JSON.stringify({ achados: [] }), uso, demora: 300 });
  const primeira = rodar();
  await vi.waitFor(() => expect(sim.pedidos).toHaveLength(1));
  expect(await mudancaAberta(db, cer.id)).toMatchObject({ tipo: "revisao", planejando: true });
  expect(await rodar()).toMatchObject({ ok: false });
  expect(await planejar(db, sim.cliente, ana, fontes[2].id)).toMatchObject({ ok: false });
  expect(await primeira).toEqual({ ok: true, achados: [] });
  expect(sim.pedidos).toHaveLength(1);
  // revisão que o servidor abandonou não trava para sempre
  await db("INSERT INTO cerebro_mudancas (cerebro_id, tipo, gerando_ate) VALUES ($1, 'revisao', now() - interval '1 minute')", [cer.id]);
  expect(await mudancaAberta(db, cer.id)).toBeNull();
  achar();
  expect(await rodar()).toMatchObject({ ok: true });
});

test("sem página escrita, a revisão não é feita", async () => {
  await db("UPDATE cerebro_paginas SET versao = NULL WHERE cerebro_id = $1", [cer.id]);
  expect(await rodar()).toMatchObject({ ok: false, aviso: expect.stringContaining("não tem páginas escritas") });
  expect(sim.pedidos).toHaveLength(0);
});

test("corrigir passa pela tela de mudanças: só muda o que foi marcado e aceito, com registro", async () => {
  await escrever("fases", "Adultos dormem 9 horas [1]. Volte à [Visão](visao.md).", [{ fonteId: fontes[1].id, bloco: 0 }]);
  await aceitarPaginas(db, ana, ["fases"]);
  antes = (await registroDe(db, cer.id)).length;
  achar(
    { tipo: "contradicao", trechos: [{ slug: "visao", trecho: "Adultos dormem 7 horas" }, { slug: "fases", trecho: "Adultos dormem 9 horas" }], problema: "As horas não batem." },
    { tipo: "vencido", trechos: [{ slug: "riscos", trecho: "Dormir pouco faz mal" }], fontes: [fontes[2].slug], problema: "O guia novo diz outra coisa." },
  );
  await rodar();
  sim.pedidos.length = 0;
  const como = await paginas();
  const r = await corrigir(db, ana, [1]);
  if (!r.ok) throw new Error(r.aviso);
  expect(sim.pedidos).toHaveLength(0); // o custo aparece antes, na tela de mudanças
  expect(await mudancaAberta(db, cer.id)).toMatchObject({ id: r.mudancaId, tipo: "revisao", planejando: false });
  const m = (await mudancaDe(db, ana, r.mudancaId))!;
  expect(m).toMatchObject({ tipo: "revisao", fonte: null, itens: [{ slug: "visao" }, { slug: "fases" }] });
  expect(m.itens[0].porque).toContain("Adultos dormem 9 horas");

  responder({ texto: "Adultos dormem 7 horas [1] ou 9, segundo outra fonte. Veja [Fases](fases.md) e [Riscos](riscos.md)." });
  responder({ texto: "Adultos dormem 7 horas", citacoes: [{ documento: 0, bloco: 1, cited_text: "x" }] }, { texto: ". Volte à [Visão](visao.md)." });
  expect(await proporMudancas(db, sim.cliente, ana, r.mudancaId, m.itens.map((i) => i.chave))).toEqual({ ok: true });
  const docs = (i: number) => (sim.pedidos[i] as { messages: { content: { type: string; title?: string }[] }[] }).messages[0].content.filter((b) => b.type === "document").map((b) => b.title);
  expect([docs(0), docs(1)]).toEqual([["Guia de 2019", "Jornal"], ["Guia de 2019", "Jornal"]]); // as fontes das duas páginas
  expect(await paginas()).toEqual(como);

  const [visao, fases] = (await mudancaDe(db, ana, r.mudancaId))!.itens.map((i) => i.proposta!.id);
  expect(await decidir(db, ana, r.mudancaId, [{ propostaId: visao, aceitar: false }, { propostaId: fases, aceitar: true }])).toBeNull();
  expect((await paginaDoCerebro(db, cer.id, "visao"))!.texto).toBe(como[0].texto);
  expect(await paginaDoCerebro(db, cer.id, "fases")).toMatchObject({ texto: "Adultos dormem 7 horas [1]. Volte à [Visão](visao.md).", citacoes: [{ fonteId: fontes[0].id, bloco: 1 }], estado: "aceita" });
  expect((await registros()).slice(1)).toMatchObject([{ tipo: "revisao", titulo: "Correções da revisão", linhas: ["Páginas aceitas: Fases", "Páginas recusadas: Visão", expect.stringContaining("Mudança em Fases")] }]);
  expect((await passosDoCerebro(db, ana))[4]).toBe(false); // não conta como fonte nova
  // o que já mudou não pode ser corrigido de novo
  expect((await revisaoDe(db, cer))!.achados.map((a) => [a.tipo, a.corrigivel])).toEqual([["contradicao", false], ["vencido", true]]);
  expect(await corrigir(db, ana, [1])).toMatchObject({ ok: false });
});

test("a correção de trecho vencido leva a fonte mais nova; a de página solta muda outra página", async () => {
  await escrever("visao", "Adultos dormem 7 horas [1]. Os riscos são muitos. Veja [Fases](fases.md).");
  achar({ tipo: "vencido", trechos: [{ slug: "fases", trecho: "Há 4 fases" }], fontes: [fontes[2].slug], problema: "O guia de 2026 traz 3 fases." });
  await rodar();
  expect(await tipos()).toEqual(["vencido", "solta"]); // o mais grave primeiro
  expect((await revisaoDe(db, cer))!.achados[0]).toMatchObject({ fontes: ["Guia de 2026"], trechos: [{ fontes: ["Jornal"] }] });
  const r = await corrigir(db, ana, [1, 2]);
  if (!r.ok) throw new Error(r.aviso);
  const { itens } = (await mudancaDe(db, ana, r.mudancaId))!;
  expect(itens.map((i) => i.slug)).toEqual(["fases", "visao"]); // Visão fala de riscos e ganha o link
  expect(itens[1].porque).toContain("[Riscos](riscos.md)");
  sim.pedidos.length = 0;
  responder({ texto: "Há 3 fases", citacoes: [{ documento: 0, bloco: 0, cited_text: "x" }] });
  await proporMudancas(db, sim.cliente, ana, r.mudancaId, [itens[0].chave]);
  expect((await mudancaDe(db, ana, r.mudancaId))!.itens[0].proposta!.citacoes).toEqual([{ fonteId: fontes[2].id, bloco: 0 }]); // a mais nova vem primeiro
});

test("assunto sem página vira página nova, com as fontes das páginas que falam dele", async () => {
  achar({ tipo: "falta-pagina", trechos: [{ slug: "fases", trecho: "Há 4 fases" }], titulo: "Sonecas", pergunta: "Soneca ajuda?", problema: "Três páginas falam disso." });
  await rodar();
  const r = await corrigir(db, ana, [1]);
  if (!r.ok) throw new Error(r.aviso);
  const [item] = (await mudancaDe(db, ana, r.mudancaId))!.itens;
  expect(item).toMatchObject({ slug: null, titulo: "Sonecas", pergunta: "Soneca ajuda?" });
  responder({ texto: "Ajuda", citacoes: [{ documento: 0, bloco: 1, cited_text: "x" }] });
  await proporMudancas(db, sim.cliente, ana, r.mudancaId, [item.chave]);
  const proposta = (await mudancaDe(db, ana, r.mudancaId))!.itens[0].proposta!;
  expect(await decidir(db, ana, r.mudancaId, [{ propostaId: proposta.id, aceitar: true }])).toBeNull();
  expect(await paginaDoCerebro(db, cer.id, "sonecas")).toMatchObject({ texto: "Ajuda [1]", fontes: [fontes[1].slug], citacoes: [{ fonteId: fontes[1].id, bloco: 1 }] });
});

test("a página muda ou sai depois da revisão: o achado diz isso e não entra na correção", async () => {
  await escrever("riscos", "Dormir 3 horas faz mal.");
  achar({ tipo: "sem-fonte", trechos: [{ slug: "fases", trecho: "Há 4 fases" }], problema: "Falta o critério." });
  await rodar();
  expect(await tipos()).toEqual(["sem-fonte", "sem-fonte"]);
  const v = (await paginaDoCerebro(db, cer.id, "riscos"))!.versao!;
  expect(await editarPagina(db, ana, "riscos", v, "Dormir pouco faz mal.")).toBeNull();
  expect((await revisaoDe(db, cer))!.achados.map((a) => a.mudou)).toEqual([true, false]);
  await retirarPagina(db, ana, await idDe("fases"));
  expect((await revisaoDe(db, cer))!.achados.map((a) => a.mudou)).toEqual([true, true]);
  expect(await corrigir(db, ana, [1, 2])).toMatchObject({ ok: false });
  expect(await corrigir(db, ana, [])).toMatchObject({ ok: false });
  expect(await corrigir(db, ana, [99])).toMatchObject({ ok: false });
});
