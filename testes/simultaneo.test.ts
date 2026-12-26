// Postgres de verdade, com várias conexões: o banco na memória tem uma só e não mostraria a disputa.
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { cerebroDe, criarCerebro, registroDe } from "../src/lib/cerebro.ts";
import { chamar } from "../src/lib/claude.ts";
import { editarPagina, escreverPagina, paginasDoCerebro } from "../src/lib/escrita.ts";
import { ESQUEMA } from "../src/lib/esquema.ts";
import { aprovarEstrutura, salvarPagina } from "../src/lib/estrutura.ts";
import { fontesDe, guardarFonte } from "../src/lib/fontes.ts";
import { encerrar, mudarLimite, reservar, saldoDe } from "../src/lib/gasto.ts";
import { decidir, mudancaDe, planejar, proporMudancas } from "../src/lib/nova-fonte.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { claudeSimulado } from "./claude-simulado.ts";

const portaLivre = () => new Promise<number>((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address() as AddressInfo; s.close(() => ok(port)); }); });
let pg: EmbeddedPostgres;
let pasta: string;
let pool: Pool;
let db: Banco;
beforeAll(async () => {
  const port = await portaLivre();
  pasta = await mkdtemp(join(tmpdir(), "oficina-pg-"));
  pg = new EmbeddedPostgres({ databaseDir: pasta, port, user: "teste", password: "teste", persistent: true, initdbFlags: ["--no-sync"], postgresFlags: ["-c", "fsync=off"], onLog: () => {}, onError: () => {} });
  await pg.initialise();
  await pg.start();
  pool = new Pool({ host: "127.0.0.1", port, user: "teste", password: "teste", database: "postgres", max: 20 });
  await pool.query(ESQUEMA);
  db = async <T>(sql: string, valores: unknown[] = []) => (await pool.query(sql, valores)).rows as T[];
  await Promise.all(Array.from({ length: 20 }, () => db("SELECT pg_sleep(0.2)"))); // conexões já abertas: a disputa começa junto
}, 120_000);
// No Windows, um arquivo pode ficar preso por um instante depois de o Postgres parar: não é falha do teste.
afterAll(async () => { await pool?.end(); await pg?.stop(); await rm(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {}); }, 30_000);

const novo = async (email: string, limite: number) => {
  await cadastrar(db, email);
  const { id } = (await listarAlunos(db)).find((a) => a.email === email)!;
  await mudarLimite(db, id, limite);
  return id;
};
const pedido = { trilha: "cobertura" as const, etapa: "visao", reserva: 0.45 };
const uso = { entrada: 0, escrita: 0, leitura: 0, saida: 0, raciocinio: 0, buscas: 0 };

test("duas chamadas simultâneas com saldo para uma: só uma chega ao Claude", async () => {
  const sim = await claudeSimulado();
  const id = await novo("duas@exemplo.com", 0.6);
  const resposta = { tipo: "completa" as const, texto: "ok", uso: { input_tokens: 1000, output_tokens: 1000 }, demora: 1000 };
  sim.fila.push(resposta, resposta);
  const p = { usuarioId: id, trilha: "cobertura" as const, etapa: "visao", system: "", messages: [{ role: "user" as const, content: "oi" }], buscas: 4 };
  const r = await Promise.all([chamar(db, sim.cliente, p), chamar(db, sim.cliente, p)]);
  sim.fechar();
  expect(r.map((x) => x.ok).sort()).toEqual([false, true]);
  expect(sim.pedidos).toHaveLength(1);
  expect(await saldoDe(db, id)).toMatchObject({ gasto: 0.012, reservado: 0 });
});

test("vinte reservas ao mesmo tempo com saldo para três: passam três, em 10 rodadas", async () => {
  for (let i = 0; i < 10; i++) {
    const id = await novo(`rodada${i}@exemplo.com`, 1.4);
    const r = await Promise.all(Array.from({ length: 20 }, () => reservar(db, id, pedido)));
    expect(r.filter(Boolean)).toHaveLength(3);
  }
});

test("a mesma chamada encerrada dez vezes ao mesmo tempo conta uma vez", async () => {
  const id = await novo("encerrar@exemplo.com", 10);
  const chamada = (await reservar(db, id, pedido))!;
  await Promise.all(Array.from({ length: 10 }, () => encerrar(db, chamada, "concluida", uso, 0.1)));
  expect(await saldoDe(db, id)).toEqual({ limite: 10, gasto: 0.1, reservado: 0, disponivel: 9.9 });
});

test("reserva vencida lida por várias telas ao mesmo tempo é devolvida uma vez", async () => {
  const id = await novo("vencida@exemplo.com", 10);
  await reservar(db, id, pedido);
  await db("UPDATE chamadas SET criada_em = now() - interval '11 minutes' WHERE usuario_id = $1", [id]);
  await Promise.all(Array.from({ length: 10 }, () => saldoDe(db, id)));
  expect(await saldoDe(db, id)).toEqual({ limite: 10, gasto: 0, reservado: 0, disponivel: 10 });
  const [u] = await db<{ comprometido: number }>("SELECT comprometido::float8 AS comprometido FROM usuarios WHERE id = $1", [id]);
  expect(u.comprometido).toBe(0);
});

test("dez fontes guardadas ao mesmo tempo com lugar para duas: entram duas", async () => {
  const id = await novo("fontes@exemplo.com", 10);
  await criarCerebro(db, id, { modelo: "outro", assunto: "a", objetivo: "b" });
  const guardar = (n: number) => guardarFonte(db, id, { titulo: "Release", url: `https://x.com/${n}`, tipo: "artigo", blocos: [{ rotulo: "trecho 1", texto: "a".repeat(2000) }] }, true);
  for (let n = 0; n < 38; n++) await guardar(n);
  const r = await Promise.all(Array.from({ length: 10 }, (_, i) => guardar(100 + i)));
  expect(r.filter((x) => x.ok)).toHaveLength(2);
  const { id: cerebro } = (await cerebroDe(db, id))!;
  expect(new Set((await fontesDe(db, cerebro)).map((f) => f.slug)).size).toBe(40);
});

// Um cérebro com duas páginas escritas e uma fonte nova que muda as duas e cria uma terceira.
async function comMudanca(email: string) {
  const sim = await claudeSimulado(), id = await novo(email, 10);
  const responder = (texto: string) => sim.fila.push({ tipo: "completa", texto, uso: { input_tokens: 1000, output_tokens: 100 } });
  await criarCerebro(db, id, { modelo: "outro", assunto: "a", objetivo: "b" });
  const cerebro = (await cerebroDe(db, id))!.id;
  for (const titulo of ["Um", "Dois", "Três", "Nova"]) await guardarFonte(db, id, { titulo, tipo: "artigo", blocos: [{ rotulo: "trecho 1", texto: "a".repeat(2000) }] }, true);
  const fontes = await fontesDe(db, cerebro);
  for (const titulo of ["A", "B"]) await salvarPagina(db, id, { titulo, pergunta: "Qual?", fontes: [fontes[0].slug] });
  await aprovarEstrutura(db, id);
  for (const slug of ["a", "b"]) { responder(`Página ${slug}.`); await escreverPagina(db, sim.cliente, id, slug, "gerar"); }
  const plano = () => responder(JSON.stringify({ paginas: ["a", "b"].map((slug) => ({ slug, porque: "x" })), novas: [{ titulo: "C", pergunta: "Qual?", porque: "x" }], contradicoes: [] }));
  return { sim, id, cerebro, responder, plano, fonte: fontes.find((f) => f.titulo === "Nova")!.id };
}

test("a mesma fonte enviada cinco vezes ao mesmo tempo: um plano só", async () => {
  const { sim, id, plano, fonte } = await comMudanca("planos@exemplo.com");
  const antes = sim.pedidos.length;
  for (let i = 0; i < 5; i++) plano();
  const r = await Promise.all(Array.from({ length: 5 }, () => planejar(db, sim.cliente, id, fonte)));
  sim.fechar();
  expect(r.filter((x) => x.ok)).toHaveLength(1);
  expect(sim.pedidos).toHaveLength(antes + 1);
});

test("a mesma decisão enviada dez vezes ao mesmo tempo aplica uma vez; página editada no mesmo instante não perde texto", async () => {
  for (let rodada = 0; rodada < 5; rodada++) {
    const { sim, id, cerebro, responder, plano, fonte } = await comMudanca(`decisao${rodada}@exemplo.com`);
    plano();
    const p = await planejar(db, sim.cliente, id, fonte);
    if (!p.ok) throw new Error(p.aviso);
    const m = (await mudancaDe(db, id, p.mudancaId))!;
    for (const t of ["A nova.", "B nova.", "C nova."]) responder(t);
    expect(await proporMudancas(db, sim.cliente, id, m.id, m.itens.map((i) => i.chave))).toEqual({ ok: true });
    sim.fechar();
    const decisoes = (await mudancaDe(db, id, m.id))!.itens.map((i) => ({ propostaId: i.proposta!.id, aceitar: true }));
    const [edicao, ...r] = await Promise.all([editarPagina(db, id, "b", 1, "Texto do aluno."), ...Array.from({ length: 10 }, () => decidir(db, id, m.id, decisoes))]);
    const paginas = await paginasDoCerebro(db, cerebro);
    expect(paginas.map((x) => x.slug)).toEqual(["a", "b", "c"]);
    expect(paginas.map((x) => x.versao)).toEqual([2, 2, 1]);
    expect(paginas[1].texto).toBe(edicao === null ? "Texto do aluno." : "B nova.");
    expect(r.filter((x) => x === null || /O resto foi aplicado/.test(x))).toHaveLength(1);
    expect((await registroDe(db, cerebro)).filter((x) => x.titulo === "Nova" && !x.linhas[0].startsWith("Fonte guardada"))).toHaveLength(1);
  }
});

test("vinte alunos escrevendo ao mesmo tempo, com cada página pedida duas vezes: nenhuma perdida, trocada ou cobrada duas vezes", async () => {
  // O Claude simulado devolve o assunto e o título que recebeu: página trocada entre alunos apareceria no texto.
  const sim = await claudeSimulado(0, (p) => {
    const { system, messages } = p as { system: string; messages: { content: { text?: string }[] }[] };
    const assunto = /ASSUNTO E OBJETIVO\n(.*)/.exec(system)![1], titulo = /Título da página: (.*)/.exec(messages[0].content.at(-1)!.text!)![1];
    return { tipo: "completa", texto: `${titulo} de ${assunto}.`, uso: { input_tokens: 1000, output_tokens: 1000 }, demora: 2000 };
  });
  const titulos = ["Um", "Dois", "Três"];
  const alunos = await Promise.all(Array.from({ length: 20 }, async (_, n) => {
    const id = await novo(`turma${n}@exemplo.com`, 10), assunto = `assunto ${n}`;
    await criarCerebro(db, id, { modelo: "outro", assunto, objetivo: "b" });
    for (const titulo of ["F1", "F2", "F3"]) await guardarFonte(db, id, { titulo, tipo: "artigo", blocos: [{ rotulo: "trecho 1", texto: "a".repeat(2000) }] }, true);
    const cerebro = (await cerebroDe(db, id))!.id, [fonte] = await fontesDe(db, cerebro);
    for (const titulo of titulos) await salvarPagina(db, id, { titulo, pergunta: "Qual?", fontes: [fonte.slug] });
    await aprovarEstrutura(db, id);
    return { id, assunto, cerebro };
  }));
  const r = await Promise.all(alunos.flatMap((a) => ["um", "dois", "tres"].flatMap((slug) => [0, 1].map(() => escreverPagina(db, sim.cliente, a.id, slug, "gerar")))));
  sim.fechar();
  expect(r.filter((x) => x.ok)).toHaveLength(60);
  expect(sim.pedidos).toHaveLength(60);
  for (const a of alunos) {
    const paginas = await paginasDoCerebro(db, a.cerebro);
    expect(paginas.map((p) => [p.versao, p.texto])).toEqual(titulos.map((t) => [1, `${t} de ${a.assunto}.`]));
    expect(await saldoDe(db, a.id)).toMatchObject({ gasto: 0.036, reservado: 0 });
  }
}, 60_000);
