import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { cerebroDe, criarCerebro, passosDoCerebro, registroDe } from "../src/lib/cerebro.ts";
import { aceitarPaginas, editarPagina, escreverPagina, paginasDoCerebro } from "../src/lib/escrita.ts";
import { aprovarEstrutura, listaDePaginas, proporEstrutura, retirarPagina, salvarPagina } from "../src/lib/estrutura.ts";
import { fontesDe, guardarFonte, retirarFonte, type FonteBruta } from "../src/lib/fontes.ts";
import { mudarLimite, saldoDe } from "../src/lib/gasto.ts";
import { decidir, fontesParaIncluir, mudancaAberta, mudancaDe, planejar, proporMudancas } from "../src/lib/nova-fonte.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";
import { claudeSimulado, type Bloco } from "./claude-simulado.ts";

let db: Banco;
let ana: string, bia: string, cerebro: string, fontes: FonteBruta[], nova: FonteBruta;
let sim: Awaited<ReturnType<typeof claudeSimulado>>;
const USO = { input_tokens: 9000, output_tokens: 1000 };
const cita = (bloco: number, documento = 0) => ({ documento, bloco, cited_text: "x" });
const responder = (blocos: Bloco[], extra: { parada?: string; demora?: number } = {}) => sim.fila.push({ tipo: "completa", texto: "", blocos, uso: USO, ...extra });
type Plano = { paginas?: { slug: string; porque: string }[]; novas?: { titulo: string; pergunta: string; porque: string }[]; contradicoes?: { slug: string; trecho: string; novo: string }[] };
const plano = (p: Plano) => responder([{ texto: JSON.stringify({ paginas: [], novas: [], contradicoes: [], ...p }) }]);
const muda = (...slugs: string[]) => slugs.map((slug) => ({ slug, porque: `Muda ${slug}` }));
const paginas = () => paginasDoCerebro(db, cerebro);
const pagina = async (slug: string) => (await paginas()).find((p) => p.slug === slug)!;
const ver = async (id: string) => (await mudancaDe(db, ana, id))!;
const registros = async () => (await registroDe(db, cerebro)).slice(antes);
let antes = 0; // entradas do registro feitas na preparação

// Planeja e devolve a mudança, com as chaves das páginas na ordem do plano.
async function planejada(p: Plano) {
  plano(p);
  const r = await planejar(db, sim.cliente, ana, nova.id);
  if (!r.ok) throw new Error(r.aviso);
  return { id: r.mudancaId, chaves: (await ver(r.mudancaId)).itens.map((i) => i.chave) };
}
const propor = (id: string, chaves: string[]) => proporMudancas(db, sim.cliente, ana, id, chaves);
const propostas = async (id: string) => (await ver(id)).itens.flatMap((i) => (i.proposta ? [i.proposta] : []));

beforeAll(async () => { db = await bancoDeTeste(); sim = await claudeSimulado(); });
afterAll(() => sim.fechar());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  sim.fila.length = sim.pedidos.length = 0;
  await db("DELETE FROM chamadas");
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com bia@exemplo.com");
  [ana, bia] = (await listarAlunos(db)).map((a) => a.id);
  await criarCerebro(db, ana, { modelo: "outro", assunto: "Sono e memória", objetivo: "Preparar uma aula" });
  cerebro = (await cerebroDe(db, ana))!.id;
  const guardar = (titulo: string) => guardarFonte(db, ana, { titulo, tipo: "artigo", blocos: [1, 2, 3].map((n) => ({ rotulo: `trecho ${n}`, texto: `${titulo}, parte ${n}. ${"Dormir ajuda. ".repeat(40)}` })) }, true);
  for (const t of ["Lei do sono", "Jornal", "Estudo"]) await guardar(t);
  fontes = await fontesDe(db, cerebro);
  for (const t of ["Visão geral", "Fases", "Riscos"]) await salvarPagina(db, ana, { titulo: t, pergunta: `O que é ${t}?`, fontes: [fontes[0].slug, fontes[1].slug] });
  await aprovarEstrutura(db, ana);
  for (const slug of ["visao-geral", "fases", "riscos"]) {
    responder([{ texto: `A página ${slug} diz que são 7 horas`, citacoes: [cita(0)] }, { texto: ".\n\nO resto não muda" }, { texto: " aqui", citacoes: [cita(1, 1)] }, { texto: "." }]);
    await escreverPagina(db, sim.cliente, ana, slug, "gerar");
  }
  await aceitarPaginas(db, ana, ["visao-geral", "fases", "riscos"]);
  await guardar("Estudo novo");
  nova = (await fontesDe(db, cerebro)).find((f) => f.titulo === "Estudo novo")!;
  sim.pedidos.length = 0;
  antes = (await registroDe(db, cerebro)).length;
});

// O Claude mantém o segundo parágrafo e troca o primeiro, citando a fonte nova, que é o documento 1 do pedido.
const novaVersao = (slug: string) => responder([{ texto: `A página ${slug} diz que são 8 horas`, citacoes: [cita(2)] }, { texto: ".\n\nO resto não muda aqui [2]." }]);

test("a fonte em comparação não sai enquanto a mudança espera: as propostas já foram pagas", async () => {
  const { id, chaves } = await planejada({ paginas: muda("fases") });
  novaVersao("fases");
  await propor(id, chaves);
  expect(await retirarFonte(db, ana, nova.id)).toBe("Termine antes a mudança desta fonte, na tela de mudanças.");
  expect(await propostas(id)).toHaveLength(1);
  expect(await decidir(db, ana, id, (await propostas(id)).map((p) => ({ propostaId: p.id, aceitar: false })))).toBeNull();
  expect(await retirarFonte(db, ana, nova.id)).toBeNull();
});

test("nada muda na wiki antes da decisão", async () => {
  const como = await paginas();
  const { id, chaves } = await planejada({ paginas: muda("fases", "riscos") });
  novaVersao("fases"); novaVersao("riscos");
  expect(await propor(id, chaves)).toEqual({ ok: true });
  expect(await paginas()).toEqual(como);
  expect(await registros()).toEqual([]);
  expect(await ver(id)).toMatchObject({ situacao: "aberta", gerando: false, fonte: { titulo: "Estudo novo" }, itens: [{ slug: "fases", porque: "Muda fases", proposta: { situacao: "espera" } }, { slug: "riscos" }] });
  expect(await mudancaAberta(db, cerebro)).toMatchObject({ id, titulo: "Estudo novo" });
  expect((await passosDoCerebro(db, ana))[4]).toBe(false);
});

test("o plano e a proposta não levam ferramenta, e a fonte vai em documento, nunca no system", async () => {
  const { id, chaves } = await planejada({ paginas: muda("fases") });
  novaVersao("fases");
  await propor(id, chaves);
  const [p, m] = sim.pedidos as { tools?: unknown; system: string; output_config: { format?: unknown }; messages: { content: { type: string; title?: string; citations?: unknown; text?: string }[] }[] }[];
  expect([p.tools, m.tools]).toEqual([undefined, undefined]);
  expect(p).toMatchObject({ max_tokens: 16_000 }); // lê a wiki inteira antes de responder
  expect(p.output_config.format).toBeTruthy();
  for (const x of [p, m]) expect(x.system).not.toContain("Dormir ajuda. Dormir");
  expect(p.messages[0].content.filter((b) => b.type === "document").map((b) => b.title)).toEqual(["Páginas da base", "Fonte nova: Estudo novo"]);
  expect(JSON.stringify(p.messages)).toContain("A página riscos diz que são 7 horas [1]");
  expect(m.messages[0].content.filter((b) => b.type === "document").map((b) => [b.title, b.citations])).toEqual([["Estudo novo", { enabled: true }]]);
  expect(m.messages[0].content.at(-1)!.text).toContain("A página fases diz que são 7 horas [1]");
});

test("aceitar uma e recusar outra: só a aceita muda, e o registro mostra as duas", async () => {
  const { id, chaves } = await planejada({ paginas: muda("fases", "riscos") });
  novaVersao("fases"); novaVersao("riscos");
  await propor(id, chaves);
  const riscos = await pagina("riscos"), [a, b] = await propostas(id);
  expect(await decidir(db, ana, id, [{ propostaId: a.id, aceitar: true }, { propostaId: b.id, aceitar: false }], " Muda a minha aula. ")).toBeNull();
  expect(await pagina("fases")).toMatchObject({
    versao: 2, estado: "aceita", fontes: [fontes[0].slug, fontes[1].slug, nova.slug],
    texto: "A página fases diz que são 8 horas [2].\n\nO resto não muda aqui [1].",
    citacoes: [{ fonteId: fontes[1].id, bloco: 1 }, { fonteId: nova.id, bloco: 2 }],
  });
  expect(await pagina("riscos")).toEqual(riscos);
  expect(await registros()).toMatchObject([{ tipo: "fonte", titulo: "Estudo novo", comentario: "Muda a minha aula.", linhas: [
    "Páginas aceitas: Fases", "Páginas recusadas: Riscos", "Mudança em Fases: antes dizia “A página fases diz que são 7 horas.”, agora diz “A página fases diz que são 8 horas.”",
  ] }]);
  expect(await ver(id)).toMatchObject({ situacao: "decidida", comentario: "Muda a minha aula.", itens: [{ proposta: { situacao: "aceita", antes: expect.stringContaining("7 horas") } }, { proposta: { situacao: "recusada" } }] });
  expect((await passosDoCerebro(db, ana))[4]).toBe(true);
  expect(await mudancaAberta(db, cerebro)).toBeNull();
});

test("o registro traz até cinco mudanças, com 200 letras de cada lado", async () => {
  const texto = (n: string) => Array.from({ length: 8 }, (_, i) => `Parágrafo ${i}: ${"palavra ".repeat(60)}${n} horas.`).join("\n\n");
  await editarPagina(db, ana, "fases", 1, texto("7"));
  antes++;
  const { id, chaves } = await planejada({ paginas: muda("fases") });
  responder([{ texto: texto("8") }]);
  await propor(id, chaves);
  await decidir(db, ana, id, [{ propostaId: (await propostas(id))[0].id, aceitar: true }]);
  const linhas = (await registros())[0].linhas.filter((l) => l.startsWith("Mudança"));
  expect(linhas).toHaveLength(5);
  expect(linhas[0]).toMatch(/palavra 7 horas\.”, agora diz “….*palavra 8 horas\.”$/); // o trecho mostra o que mudou, e não o começo igual
  for (const l of linhas) for (const [, lado] of l.matchAll(/“([^”]*)”/g)) expect(lado.length).toBeLessThanOrEqual(200);
});

test("fonte sem relação: 'nenhuma página muda', com registro e sem segunda chamada", async () => {
  plano({});
  const r = await planejar(db, sim.cliente, ana, nova.id);
  expect(r).toMatchObject({ ok: true, paginas: 0 });
  expect(sim.pedidos).toHaveLength(1);
  expect(await registros()).toMatchObject([{ tipo: "fonte", titulo: "Estudo novo", linhas: ["Nenhuma página muda"] }]);
  expect(await ver((r as { mudancaId: string }).mudancaId)).toMatchObject({ situacao: "decidida", itens: [] });
  expect(await mudancaAberta(db, cerebro)).toBeNull();
  expect((await fontesParaIncluir(db, cerebro)).map((f) => f.titulo)).toEqual(["Estudo"]); // guardada antes, e nenhuma página usa
});

test("mais de 10 páginas no plano: ficam as 10 primeiras, e a tela diz quais saíram", async () => {
  const novas = Array.from({ length: 10 }, (_, i) => ({ titulo: `Nova ${i}`, pergunta: "Qual?", porque: "Falta" }));
  const { id } = await planejada({ paginas: [...muda("fases", "riscos"), ...muda("fases", "nao-existe")], novas: [...novas, { titulo: "FASES", pergunta: "Já existe?", porque: "x" }] });
  const m = await ver(id);
  expect(m.itens.map((i) => i.titulo)).toEqual(["Fases", "Riscos", ...novas.slice(0, 8).map((n) => n.titulo)]);
  expect(m.fora).toEqual(["Nova 8", "Nova 9"]);
});

test("página editada enquanto a proposta espera: a proposta vence", async () => {
  const { id, chaves } = await planejada({ paginas: muda("fases", "riscos") });
  novaVersao("fases"); novaVersao("riscos");
  await propor(id, chaves);
  const [a, b] = await propostas(id);
  await editarPagina(db, ana, "fases", 1, "Texto meu.");
  expect((await propostas(id)).map((p) => p.situacao)).toEqual(["vencida", "espera"]);
  const aviso = await decidir(db, ana, id, [a, b].map((p) => ({ propostaId: p.id, aceitar: true })));
  expect(aviso).toMatch(/Fases/);
  expect(aviso).not.toMatch(/Riscos/);
  expect((await pagina("fases")).texto).toBe("Texto meu.");
  expect((await pagina("riscos")).versao).toBe(2);
  expect((await registros()).at(-1)!.linhas).toEqual(expect.arrayContaining(["Páginas aceitas: Riscos", "Propostas que perderam a validade: Fases"]));
  // Continua aberta: dá para refazer só a que venceu.
  expect((await ver(id)).situacao).toBe("aberta");
  responder([{ texto: "Texto meu, com 8 horas", citacoes: [cita(0)] }]);
  expect(await propor(id, chaves)).toEqual({ ok: true });
  expect(sim.pedidos).toHaveLength(4);
  const refeita = (await propostas(id))[0];
  expect(refeita).toMatchObject({ situacao: "espera", antes: "Texto meu." });
  expect(await decidir(db, ana, id, [{ propostaId: refeita.id, aceitar: true }])).toBeNull();
  expect(await pagina("fases")).toMatchObject({ versao: 3, texto: "Texto meu, com 8 horas [1]" });
  expect((await ver(id)).situacao).toBe("decidida");
});

test("a mudança pode terminar sem refazer a proposta que venceu", async () => {
  const { id, chaves } = await planejada({ paginas: muda("fases") });
  novaVersao("fases");
  await propor(id, chaves);
  await editarPagina(db, ana, "fases", 1, "Texto meu.");
  expect(await decidir(db, ana, id, [])).toBeNull();
  expect(await ver(id)).toMatchObject({ situacao: "decidida", itens: [{ proposta: { situacao: "vencida" } }] });
  expect((await registros()).at(-1)!.linhas).toEqual(["Nenhuma página mudou"]);
  expect((await pagina("fases")).texto).toBe("Texto meu.");
});

test("proposta em espera sem decisão: pede a decisão de todas", async () => {
  const { id, chaves } = await planejada({ paginas: muda("fases", "riscos") });
  novaVersao("fases"); novaVersao("riscos");
  await propor(id, chaves);
  const [a] = await propostas(id);
  expect(await decidir(db, ana, id, [{ propostaId: a.id, aceitar: true }])).toMatch(/Riscos/);
  expect((await pagina("fases")).versao).toBe(1);
});

test("decidir de novo não aplica nem registra outra vez", async () => {
  const { id, chaves } = await planejada({ paginas: muda("fases") });
  novaVersao("fases");
  await propor(id, chaves);
  const d = [{ propostaId: (await propostas(id))[0].id, aceitar: true }];
  expect(await decidir(db, ana, id, d)).toBeNull();
  expect(await decidir(db, ana, id, d)).toMatch(/já foi decidida/);
  expect((await pagina("fases")).versao).toBe(2);
  expect(await registros()).toHaveLength(1);
});

test("contradição com trecho que não existe na página é descartada; a que existe vem com as duas fontes", async () => {
  const { id } = await planejada({
    paginas: muda("fases"),
    contradicoes: [
      { slug: "fases", trecho: "são 9 horas", novo: "são 8 horas" },
      { slug: "riscos", trecho: "diz que  são **7 horas**", novo: "São 8 horas" },
      { slug: "riscos", trecho: " ", novo: "x" },
      { slug: "nada", trecho: "são 7 horas", novo: "x" },
    ],
  });
  const m = await ver(id);
  expect(m.contradicoes).toEqual([{ slug: "riscos", titulo: "Riscos", trecho: "diz que são 7 horas", novo: "São 8 horas", fontes: ["Lei do sono"] }]);
  expect(m.itens.map((i) => i.titulo)).toEqual(["Riscos", "Fases"]); // a contradição traz a página para o plano, e vem primeiro
});

test("saldo acaba na segunda proposta: a primeira fica em espera, e a tela continua dali", async () => {
  const { id, chaves } = await planejada({ paginas: muda("fases", "riscos") });
  const { gasto } = await saldoDe(db, ana), { custo } = (await ver(id)).itens[0];
  await mudarLimite(db, ana, Math.ceil((gasto + custo) * 100) / 100 + 0.01);
  novaVersao("fases");
  expect(await propor(id, chaves)).toMatchObject({ ok: false, aviso: expect.stringMatching(/Riscos: .*seu saldo é de/) });
  expect((await ver(id)).itens.map((i) => i.proposta?.situacao)).toEqual(["espera", undefined]);
  await mudarLimite(db, ana, 10);
  novaVersao("riscos");
  expect(await propor(id, chaves)).toEqual({ ok: true });
  expect(sim.pedidos).toHaveLength(3); // plano, Fases e Riscos: a primeira não foi paga de novo
  expect((await propostas(id)).map((p) => p.situacao)).toEqual(["espera", "espera"]);
});

test("página nova aceita entra no índice; recusada não deixa vestígio", async () => {
  const novas = ["Sonecas", "Cafeína"].map((titulo) => ({ titulo, pergunta: `O que se sabe de ${titulo}?`, porque: "Falta" }));
  const { id, chaves } = await planejada({ novas });
  for (const t of ["Sonecas", "Cafeína"]) responder([{ texto: `${t} ajuda. Veja [Fases](fases.md)`, citacoes: [cita(1)] }, { texto: "." }]);
  expect(await propor(id, chaves)).toEqual({ ok: true });
  expect(await paginas()).toHaveLength(3);
  const [a, b] = await propostas(id);
  expect(a.antes).toBe("");
  expect(await decidir(db, ana, id, [{ propostaId: a.id, aceitar: true }, { propostaId: b.id, aceitar: false }])).toBeNull();
  expect((await listaDePaginas(db, cerebro)).map((p) => p.slug)).toEqual(["visao-geral", "fases", "riscos", "sonecas"]);
  expect(await pagina("sonecas")).toMatchObject({ titulo: "Sonecas", pergunta: "O que se sabe de Sonecas?", ordem: 4, versao: 1, estado: "aceita", fontes: [nova.slug], texto: "Sonecas ajuda. Veja [Fases](fases.md) [1].", citacoes: [{ fonteId: nova.id, bloco: 1 }] });
  expect(await db("SELECT inicial FROM cerebro_paginas WHERE slug = 'sonecas'")).toEqual([{ inicial: false }]);
  expect((await registros())[0].linhas.slice(0, 2)).toEqual(["Páginas aceitas: Sonecas (nova)", "Páginas recusadas: Cafeína (nova)"]);
});

test("só uma fonte por vez em processamento", async () => {
  const { id } = await planejada({ paginas: muda("fases") });
  expect(await planejar(db, sim.cliente, ana, fontes[2].id)).toMatchObject({ ok: false, aviso: expect.stringMatching(/Estudo novo/) });
  expect(sim.pedidos).toHaveLength(1);
  await decidir(db, ana, id, []);
  plano({});
  expect(await planejar(db, sim.cliente, ana, fontes[2].id)).toMatchObject({ ok: true });
});

test("plano que falha ou não serve não deixa a fonte presa", async () => {
  sim.fila.push({ tipo: "erro", status: 500 });
  expect(await planejar(db, sim.cliente, ana, nova.id)).toMatchObject({ ok: false });
  responder([{ texto: "não é JSON" }]);
  expect(await planejar(db, sim.cliente, ana, nova.id)).toMatchObject({ ok: false, aviso: expect.stringMatching(/descontada/) });
  expect(await mudancaAberta(db, cerebro)).toBeNull();
  // O servidor caiu no meio de um plano: quando a trava vence, dá para começar de novo.
  await db("INSERT INTO cerebro_mudancas (cerebro_id, fonte_id, tipo, gerando_ate) VALUES ($1, $2, 'fonte', now() + interval '1 minute')", [cerebro, nova.id]);
  expect(await planejar(db, sim.cliente, ana, nova.id)).toMatchObject({ ok: false });
  await db("UPDATE cerebro_mudancas SET gerando_ate = now() - interval '1 minute'");
  expect(await mudancaAberta(db, cerebro)).toBeNull();
  plano({ paginas: muda("fases") });
  expect(await planejar(db, sim.cliente, ana, nova.id)).toMatchObject({ ok: true, paginas: 1 });
});

test("proposta vazia, recusada pelo Claude ou de chave desconhecida não entra", async () => {
  const { id, chaves } = await planejada({ paginas: muda("fases") });
  responder([{ texto: " " }]);
  expect(await propor(id, chaves)).toMatchObject({ ok: false, aviso: expect.stringMatching(/descontada/) });
  responder([{ texto: "Não posso" }], { parada: "refusal" });
  expect(await propor(id, chaves)).toMatchObject({ ok: false });
  const pedidos = sim.pedidos.length;
  expect(await propor(id, ["outra"])).toMatchObject({ ok: false });
  expect(await propor(id, [])).toMatchObject({ ok: false });
  expect(sim.pedidos).toHaveLength(pedidos);
  expect(await propostas(id)).toEqual([]);
  responder([{ texto: "Cortada" }], { parada: "max_tokens" });
  expect(await propor(id, chaves)).toMatchObject({ ok: true, aviso: expect.stringMatching(/Fases.*cortad/) });
});

test("dois cliques em 'Escrever': só uma chamada por página; e nada muda de nome nem é decidido no meio", async () => {
  const { id, chaves } = await planejada({ paginas: muda("fases") });
  responder([{ texto: "A" }], { demora: 400 });
  const primeira = propor(id, chaves);
  await vi.waitFor(() => expect(sim.pedidos).toHaveLength(2));
  expect(await propor(id, chaves)).toMatchObject({ ok: false });
  expect((await ver(id)).gerando).toBe(true);
  expect(await retirarPagina(db, ana, (await pagina("riscos")).id)).toMatch(/Espere/);
  expect(await proporEstrutura(db, sim.cliente, ana)).toMatchObject({ ok: false });
  expect(await decidir(db, ana, id, [])).toMatch(/Espere/);
  expect(await primeira).toEqual({ ok: true });
  expect(sim.pedidos).toHaveLength(2);
});

test("sem página escrita, sem fonte ou em cérebro de outro aluno: nada é chamado", async () => {
  const { id, chaves } = await planejada({ paginas: muda("fases") });
  novaVersao("fases");
  await propor(id, chaves);
  const p = (await propostas(id))[0], pedidos = sim.pedidos.length;
  await criarCerebro(db, bia, { modelo: "outro", assunto: "a", objetivo: "b" });
  expect(await mudancaDe(db, bia, id)).toBeNull();
  expect(await mudancaDe(db, ana, "x")).toBeNull();
  expect(await planejar(db, sim.cliente, bia, nova.id)).toMatchObject({ ok: false });
  expect(await proporMudancas(db, sim.cliente, bia, id, chaves)).toMatchObject({ ok: false });
  expect(await decidir(db, bia, id, [{ propostaId: p.id, aceitar: true }])).toBeTruthy();
  await decidir(db, ana, id, [{ propostaId: p.id, aceitar: false }]);
  await db("UPDATE cerebro_paginas SET versao = NULL WHERE slug = 'riscos'");
  expect(await planejar(db, sim.cliente, ana, nova.id)).toMatchObject({ ok: false, aviso: expect.stringMatching(/Riscos/) });
  expect(await planejar(db, sim.cliente, ana, "x")).toMatchObject({ ok: false });
  expect(sim.pedidos).toHaveLength(pedidos);
});

test("retirar uma página no meio: a proposta some junto", async () => {
  const { id, chaves } = await planejada({ paginas: muda("fases", "riscos") });
  novaVersao("fases"); novaVersao("riscos");
  await propor(id, chaves);
  await retirarPagina(db, ana, (await pagina("fases")).id);
  expect((await ver(id)).itens.map((i) => i.titulo)).toEqual(["Riscos"]);
});

test("fonte com mais de 120 mil tokens é recusada antes de pagar", async () => {
  await db("UPDATE cerebro_fontes SET blocos = $2::jsonb WHERE id = $1", [nova.id, JSON.stringify([{ rotulo: "trecho 1", texto: "a".repeat(210_000) }])]);
  expect(await planejar(db, sim.cliente, ana, nova.id)).toMatchObject({ ok: false, aviso: expect.stringMatching(/120 mil/) });
  expect(sim.pedidos).toHaveLength(0);
});
