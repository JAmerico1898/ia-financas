import { beforeAll, beforeEach, expect, test } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { custoDe, encerrar, gastoTotal, lerLimite, mudarLimite, reservaPara, reservar, saldoDe, situacao } from "../src/lib/gasto.ts";
import { cadastrar, listarAlunos, remover } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";

let db: Banco;
let ana: string;
const uso = { entrada: 0, escrita: 0, leitura: 0, saida: 0, raciocinio: 0, buscas: 0 };
const pedido = (reserva: number) => ({ trilha: "cobertura" as const, etapa: "visao", reserva });
beforeAll(async () => { db = await bancoDeTeste(); });
beforeEach(async () => {
  await db("DELETE FROM chamadas");
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com");
  [{ id: ana }] = await listarAlunos(db);
});

test("o custo bate com uma chamada medida no protótipo", () => {
  expect(custoDe({ entrada: 6, escrita: 36405, leitura: 3911, saida: 3584, raciocinio: 1253, buscas: 4 })).toBeCloseTo(0.1672556, 7);
});

test("o raciocínio já está na saída e não é cobrado de novo", () => {
  expect(custoDe({ ...uso, saida: 1000, raciocinio: 900 })).toBeCloseTo(0.01, 9);
});

test("a reserva de uma página com 4 buscas fica perto de US$ 0,45, acima do pior caso medido", () => {
  const r = reservaPara({ system: "s".repeat(3000), messages: [{ role: "user", content: "p".repeat(3000) }], buscas: 4 });
  expect(r).toBeGreaterThan(0.44);
  expect(r).toBeLessThan(0.47);
});

test("a reserva cresce com o tamanho do pedido e é menor sem busca", () => {
  const curto = reservaPara({ system: "", messages: [{ role: "user", content: "oi" }] });
  const longo = reservaPara({ system: "", messages: [{ role: "user", content: "x".repeat(300_000) }] });
  expect(curto).toBeLessThan(0.09);
  expect(longo).toBeGreaterThan(curto + 0.2);
});

test("o Haiku custa 5 vezes mais quando o pedido passa de 100 mil tokens", () => {
  expect(custoDe({ ...uso, entrada: 100_000, saida: 1000 }, "claude-haiku-5-5")).toBeCloseTo(0.0105, 9);
  expect(custoDe({ ...uso, entrada: 90_000, leitura: 20_000, saida: 1000 }, "claude-haiku-5-5")).toBeCloseTo(0.0485, 9);
  const pedido = (n: number) => reservaPara({ system: "", messages: [{ role: "user", content: "x".repeat(n) }], modelo: "claude-haiku-5-5", maximoDeSaida: 1000 });
  expect(pedido(140_000)).toBeLessThan(0.013);
  expect(pedido(160_000)).toBeGreaterThan(0.06);
});

test("a reserva acompanha o teto de saída da chamada", () => {
  const com = (maximoDeSaida: number) => reservaPara({ system: "", messages: [], maximoDeSaida });
  expect(com(30_000) - com(8000)).toBeCloseTo(0.22, 9);
});

test("a reserva cobre o texto mais denso medido: 40 páginas de ITR com números", () => {
  // 112.021 letras do ITR 3T26 da Energisa deram 62.979 tokens na contagem da API.
  const r = reservaPara({ system: "", messages: [{ role: "user", content: "1".repeat(112_021) }], maximoDeSaida: 0 });
  expect(r).toBeGreaterThan(62_979 * 2.5e-6);
});

test("aluno novo tem US$ 10", async () => {
  expect(await saldoDe(db, ana)).toEqual({ limite: 10, gasto: 0, reservado: 0, disponivel: 10 });
});

test("a reserva sai do saldo e depois dá lugar ao custo real", async () => {
  const id = (await reservar(db, ana, pedido(0.45)))!;
  expect(await saldoDe(db, ana)).toEqual({ limite: 10, gasto: 0, reservado: 0.45, disponivel: 9.55 });
  await encerrar(db, id, "concluida", { ...uso, entrada: 5000, saida: 9000, raciocinio: 300, buscas: 2 }, 0.12);
  expect(await saldoDe(db, ana)).toEqual({ limite: 10, gasto: 0.12, reservado: 0, disponivel: 9.88 });
  const [c] = await db("SELECT trilha, etapa, estado, entrada, saida, raciocinio, buscas FROM chamadas");
  expect(c).toEqual({ trilha: "cobertura", etapa: "visao", estado: "concluida", entrada: 5000, saida: 9000, raciocinio: 300, buscas: 2 });
});

test("encerrar duas vezes não duplica o gasto nem devolve a reserva de novo", async () => {
  const id = (await reservar(db, ana, pedido(0.45)))!;
  await encerrar(db, id, "concluida", uso, 0.12);
  await encerrar(db, id, "falhou", uso, 0);
  expect(await saldoDe(db, ana)).toMatchObject({ gasto: 0.12, reservado: 0, disponivel: 9.88 });
});

test("critério 12: com saldo de US$ 0,01 a reserva é recusada e nada muda", async () => {
  await mudarLimite(db, ana, 0.01);
  expect(await reservar(db, ana, pedido(0.45))).toBeNull();
  expect(await saldoDe(db, ana)).toEqual({ limite: 0.01, gasto: 0, reservado: 0, disponivel: 0.01 });
  expect(await db("SELECT 1 FROM chamadas")).toHaveLength(0);
});

test("reserva igual ao saldo passa; um centavo a mais, não", async () => {
  await mudarLimite(db, ana, 0.45);
  expect(await reservar(db, ana, pedido(0.46))).toBeNull();
  expect(await reservar(db, ana, pedido(0.45))).not.toBeNull();
});

test("custo real acima da reserva é registrado inteiro, sem saldo negativo na tela", async () => {
  await mudarLimite(db, ana, 0.45);
  const id = (await reservar(db, ana, pedido(0.45)))!;
  await encerrar(db, id, "concluida", uso, 0.5);
  expect(await saldoDe(db, ana)).toEqual({ limite: 0.45, gasto: 0.5, reservado: 0, disponivel: 0 });
  expect(await reservar(db, ana, pedido(0.01))).toBeNull();
});

test("reserva esquecida por queda do servidor volta ao saldo depois de 10 minutos", async () => {
  await reservar(db, ana, pedido(0.45));
  await reservar(db, ana, pedido(0.3));
  await db("UPDATE chamadas SET criada_em = now() - interval '11 minutes' WHERE reserva = 0.45");
  expect(await saldoDe(db, ana)).toMatchObject({ gasto: 0, reservado: 0.3, disponivel: 9.7 });
  expect(await saldoDe(db, ana)).toMatchObject({ reservado: 0.3, disponivel: 9.7 });
  expect(await db("SELECT 1 FROM chamadas WHERE estado = 'perdida'")).toHaveLength(1);
});

test("reserva esquecida não impede uma nova chamada", async () => {
  await mudarLimite(db, ana, 0.45);
  await reservar(db, ana, pedido(0.45));
  await db("UPDATE chamadas SET criada_em = now() - interval '11 minutes'");
  expect(await reservar(db, ana, pedido(0.45))).not.toBeNull();
});

test("aviso a partir de 80% e bloqueio a partir de 100%", () => {
  const com = (gasto: number, limite = 10) => situacao({ limite, gasto });
  expect([com(7.99), com(8), com(9.99), com(10), com(10.2), com(0, 0)]).toEqual(["normal", "aviso", "aviso", "esgotado", "esgotado", "esgotado"]);
});

test("o professor lê e muda o limite; valores estranhos são recusados", async () => {
  expect([lerLimite("12,50"), lerLimite("12.5"), lerLimite("0")]).toEqual([12.5, 12.5, 0]);
  expect([lerLimite(""), lerLimite("-1"), lerLimite("abc"), lerLimite("201"), lerLimite("1e2"), lerLimite("NaN")]).toEqual([null, null, null, null, null, null]);
  await mudarLimite(db, ana, 12.5);
  expect((await saldoDe(db, ana)).limite).toBe(12.5);
});

test("a lista do professor traz gasto e limite; o total mantém o gasto de quem saiu, sem identificá-lo", async () => {
  await cadastrar(db, "bia@exemplo.com");
  await encerrar(db, (await reservar(db, ana, pedido(0.45)))!, "concluida", uso, 0.12);
  await encerrar(db, (await reservar(db, ana, pedido(0.45)))!, "concluida", uso, 0.2);
  expect((await listarAlunos(db)).map(({ email, gasto, limite }) => ({ email, gasto, limite }))).toEqual([
    { email: "ana@exemplo.com", gasto: 0.32, limite: 10 }, { email: "bia@exemplo.com", gasto: 0, limite: 10 },
  ]);
  await remover(db, ana);
  expect(await gastoTotal(db)).toEqual({ gasto: 0.32, perdidas: 0 });
  expect(await db("SELECT usuario_id FROM chamadas")).toEqual([{ usuario_id: null }, { usuario_id: null }]);
});
