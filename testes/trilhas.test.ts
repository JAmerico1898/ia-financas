import { beforeAll, beforeEach, expect, test } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { salvarCobertura } from "../src/lib/cobertura.ts";
import { criarCerebro } from "../src/lib/cerebro.ts";
import { pendente, trilhaDe, trilhaDoCerebro, vizinhas } from "../src/lib/trilhas.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";

let db: Banco, ana: string;
beforeAll(async () => { db = await bancoDeTeste(); });
beforeEach(async () => {
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com");
  [ana] = (await listarAlunos(db)).map((a) => a.id);
});
const cobrir = () => salvarCobertura(db, ana, "energia", ["020010", "015253", "018660"]);
const aprovar = (chave: string) => db("INSERT INTO paginas (usuario_id, setor, chave, versao, estado) VALUES ($1, 'energia', $2, 1, 'aprovada')", [ana, chave]);

test("sem cobertura, o segundo cérebro começa pela escolha do setor", async () => {
  const t = await trilhaDe(db, ana, "cobertura");
  expect(t.feitos).toBe(0);
  expect(pendente(t)?.endereco).toBe("/cobertura");
});

test("de uma página da wiki se vai direto à seguinte, e da última aos comparáveis", async () => {
  await cobrir();
  const t = await trilhaDe(db, ana, "cobertura");
  expect(vizinhas(t, "/wiki/visao")).toMatchObject({ anterior: { endereco: "/cobertura" }, proxima: { nome: "Como o negócio ganha dinheiro", endereco: "/wiki/receita" } });
  expect(vizinhas(t, t.telas.at(-3)!.endereco).proxima?.endereco).toBe("/comparaveis");
  expect(vizinhas(t, "/comparaveis").proxima?.endereco).toBe("/contrato");
  expect(vizinhas(t, "/contrato").proxima).toBeUndefined(); // o chat agora lê o cérebro
  expect(vizinhas(t, "/numeros")).toEqual({});
});

test("continuar abre a primeira tela que falta", async () => {
  await cobrir();
  await aprovar("visao");
  const t = await trilhaDe(db, ana, "cobertura");
  expect(t).toMatchObject({ feitos: 2, total: 11 });
  expect(pendente(t)?.endereco).toBe("/wiki/receita");
});

test("cada trilha só traz os próprios passos", async () => {
  for (const [id, endereco] of [["skill", "/skill"], ["app", "/meu-app"]] as const) {
    const t = await trilhaDe(db, ana, id);
    expect(t).toMatchObject({ feitos: 0, total: 6 });
    expect(t.passos).toHaveLength(6);
    expect(new Set(t.telas.map((x) => x.endereco))).toEqual(new Set([endereco]));
  }
});

test("a barra do cérebro tem os sete passos, e continuar leva ao primeiro que falta", async () => {
  const antes = await trilhaDoCerebro(db, ana);
  expect(antes.passos.map((p) => p.nome)).toEqual(["Assunto", "Fontes", "Estrutura", "Páginas", "Nova fonte", "Perguntar e revisar", "Levar"]);
  expect(antes).toMatchObject({ nome: "Meu Segundo Cérebro", feitos: 0, total: 7 });
  expect(pendente(antes)?.endereco).toBe("/cerebro/assunto");
  await criarCerebro(db, ana, { modelo: "outro", assunto: "Sono", objetivo: "Aula" });
  const depois = await trilhaDoCerebro(db, ana);
  expect(depois.feitos).toBe(1);
  expect(pendente(depois)?.endereco).toBe("/cerebro/fontes");
  expect(vizinhas(depois, "/cerebro/fontes").anterior?.endereco).toBe("/cerebro/assunto");
  expect(vizinhas(depois, "/cerebro/estrutura").proxima?.endereco).toBe("/cerebro/paginas");
  expect(vizinhas(depois, "/cerebro/paginas").proxima?.endereco).toBe("/cerebro/nova-fonte");
  expect(vizinhas(depois, "/cerebro/nova-fonte").proxima?.endereco).toBe("/chat");
  expect(vizinhas(depois, "/chat").proxima?.endereco).toBe("/cerebro/levar");
});
