import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { chamar } from "../src/lib/claude.ts";
import { mudarLimite, saldoDe } from "../src/lib/gasto.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";
import { claudeSimulado } from "./claude-simulado.ts";

let db: Banco;
let ana: string;
let sim: Awaited<ReturnType<typeof claudeSimulado>>;
const pagina = () => ({ usuarioId: ana, trilha: "cobertura" as const, etapa: "visao", system: "regras", messages: [{ role: "user" as const, content: "Escreva a página" }], buscas: 4 });
const estados = async () => (await db<{ estado: string }>("SELECT estado FROM chamadas ORDER BY criada_em")).map((c) => c.estado);
beforeAll(async () => { db = await bancoDeTeste(); sim = await claudeSimulado(); });
afterAll(() => sim.fechar());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  sim.fila.length = sim.pedidos.length = 0;
  await db("DELETE FROM chamadas");
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com");
  [{ id: ana }] = await listarAlunos(db);
});

test("chamada completa: devolve o texto e registra o custo real", async () => {
  sim.fila.push({ tipo: "completa", texto: "Página pronta", uso: { input_tokens: 6, cache_creation_input_tokens: 36405, cache_read_input_tokens: 3911, output_tokens: 3584, buscas: 4, raciocinio: 1253 } });
  const r = await chamar(db, sim.cliente, pagina());
  expect(r).toMatchObject({ ok: true, parada: "end_turn", content: [{ type: "text", text: "Página pronta" }] });
  expect(r.ok && r.custo).toBeCloseTo(0.1672556, 7);
  expect(await saldoDe(db, ana)).toMatchObject({ gasto: 0.167256, reservado: 0 });
  expect(await db("SELECT entrada, escrita, leitura, saida, raciocinio, buscas FROM chamadas")).toEqual([{ entrada: 6, escrita: 36405, leitura: 3911, saida: 3584, raciocinio: 1253, buscas: 4 }]);
});

test("o pedido leva os tetos de saída e de buscas, com busca direta", async () => {
  sim.fila.push({ tipo: "completa", texto: "ok", uso: { input_tokens: 10, output_tokens: 5 } });
  await chamar(db, sim.cliente, pagina());
  expect(sim.pedidos[0]).toMatchObject({ model: "claude-sonnet-5-6", max_tokens: 8000, tools: [{ name: "web_search", max_uses: 4, allowed_callers: ["direct"] }] });
});

test("modelo e teto de saída próprios da chamada, com o preço do modelo", async () => {
  sim.fila.push({ tipo: "completa", texto: "ok", uso: { input_tokens: 10_000, output_tokens: 1000 } });
  const r = await chamar(db, sim.cliente, { ...pagina(), buscas: 0, modelo: "claude-haiku-5-5", maximoDeSaida: 2000 });
  expect(sim.pedidos[0]).toMatchObject({ model: "claude-haiku-5-5", max_tokens: 2000 });
  expect(r.ok && r.custo).toBeCloseTo(0.0015, 9);
});

test("critério 12: com US$ 0,01 a chamada não sai e o app diz por quê", async () => {
  await mudarLimite(db, ana, 0.01);
  const r = await chamar(db, sim.cliente, pagina());
  expect(r).toMatchObject({ ok: false, motivo: "sem-saldo" });
  expect(!r.ok && r.aviso).toMatch(/pode custar até US\$ 0,4\d.*US\$ 0,01/);
  expect(sim.pedidos).toHaveLength(0);
});

test("recusada pela API antes de começar: custo zero e a reserva volta", async () => {
  sim.fila.push({ tipo: "erro", status: 400 });
  expect(await chamar(db, sim.cliente, pagina())).toMatchObject({ ok: false, motivo: "falha" });
  expect(await saldoDe(db, ana)).toEqual({ limite: 10, gasto: 0, reservado: 0, disponivel: 10 });
  expect(await estados()).toEqual(["falhou"]);
});

test("conexão cai no meio: cobra só o que foi consumido e devolve o resto", async () => {
  sim.fila.push({ tipo: "cai-no-meio", texto: "a".repeat(3000), entrada: 2000, buscas: 2 });
  expect(await chamar(db, sim.cliente, pagina())).toMatchObject({ ok: false, motivo: "falha" });
  const s = await saldoDe(db, ana);
  // 2.000 de entrada + 2 buscas com os resultados + cerca de 1.000 de saída
  expect(s.gasto).toBeGreaterThan(0.034);
  expect(s.gasto).toBeLessThan(0.12);
  expect(s.reservado).toBe(0);
  expect(s.disponivel).toBeCloseTo(10 - s.gasto, 6);
  expect(await estados()).toEqual(["interrompida"]);
  expect(sim.pedidos).toHaveLength(1);
});

test("resposta que trava é encerrada no prazo e a reserva não fica presa", async () => {
  sim.fila.push({ tipo: "trava-no-meio", texto: "começo", entrada: 1000 });
  expect(await chamar(db, sim.cliente, pagina(), 500)).toMatchObject({ ok: false, motivo: "falha" });
  expect((await saldoDe(db, ana)).reservado).toBe(0);
  expect(await estados()).toEqual(["interrompida"]);
});

test("resposta pausada continua na mesma reserva e soma as duas voltas", async () => {
  sim.fila.push(
    { tipo: "completa", texto: "Parte 1. ", parada: "pause_turn", uso: { input_tokens: 1000, output_tokens: 1000 } },
    { tipo: "completa", texto: "Parte 2.", uso: { input_tokens: 2000, output_tokens: 1000 } },
  );
  const r = await chamar(db, sim.cliente, pagina());
  expect(r.ok && r.content).toHaveLength(2);
  expect(await saldoDe(db, ana)).toMatchObject({ gasto: 0.026, reservado: 0 });
  expect(await estados()).toEqual(["concluida"]);
  expect((sim.pedidos[1].messages as unknown[]).length).toBe(2);
});

test("queda na segunda volta soma o custo exato da primeira", async () => {
  sim.fila.push(
    { tipo: "completa", texto: "Parte 1. ", parada: "pause_turn", uso: { input_tokens: 50_000, output_tokens: 1000 } },
    { tipo: "erro", status: 400 },
  );
  await chamar(db, sim.cliente, pagina());
  expect(await saldoDe(db, ana)).toMatchObject({ gasto: 0.11, reservado: 0 });
  expect(await estados()).toEqual(["interrompida"]);
});

test("a chave não aparece no aviso nem no registro de erro", async () => {
  sim.fila.push({ tipo: "erro", status: 401 });
  const r = await chamar(db, sim.cliente, pagina());
  expect(JSON.stringify([r, vi.mocked(console.error).mock.calls])).not.toContain("chave-de-teste");
});

test("resposta em JSON: o formato vai junto do esforço", async () => {
  const schema = { type: "object", properties: {}, additionalProperties: false };
  sim.fila.push({ tipo: "completa", texto: "{}", uso: { input_tokens: 10, output_tokens: 5 } });
  await chamar(db, sim.cliente, { ...pagina(), buscas: 0, formato: schema });
  expect(sim.pedidos[0]).toMatchObject({ output_config: { effort: "medium", format: { type: "json_schema", schema } } });
  expect(sim.pedidos[0].tools).toBeUndefined();
});

test("queda depois de ler uma página da web cobra o texto que já entrou", async () => {
  sim.fila.push({ tipo: "cai-no-meio", texto: "Resumo", entrada: 2000, buscas: 0, leitura: { url: "https://exemplo.com", texto: "a".repeat(60_000) } });
  await chamar(db, sim.cliente, { ...pagina(), buscas: 0, modelo: "claude-haiku-5-5", ler: { url: "https://exemplo.com" } });
  const { gasto } = await saldoDe(db, ana);
  expect(gasto).toBeGreaterThan(0.002); // só o pedido custaria 0,0002
  expect(gasto).toBeLessThan(0.006);
});
