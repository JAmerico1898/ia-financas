import { beforeAll, beforeEach, expect, test } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { salvarCobertura } from "../src/lib/cobertura.ts";
import { apagarCerebro, criarCerebro } from "../src/lib/cerebro.ts";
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
const nomes = async () => (await trilhaDe(db, ana, "cobertura")).consultas!.map((x) => x.nome);

test("a trilha 1 começa pelo assunto do cérebro", async () => {
  const t = await trilhaDe(db, ana, "cobertura");
  expect(t).toMatchObject({ feitos: 0, total: 7, consultas: [] });
  expect(pendente(t)?.endereco).toBe("/cerebro/assunto");
});

test("comparáveis e dossiê só aparecem na cobertura; contrato, também em contratos", async () => {
  await criarCerebro(db, ana, { modelo: "outro", assunto: "Sono", objetivo: "Aula" });
  expect(await nomes()).toEqual([]);
  await apagarCerebro(db, ana);
  await criarCerebro(db, ana, { modelo: "contratos", assunto: "Franquias", objetivo: "Aula" });
  expect(await nomes()).toEqual(["Contrato"]);
  await apagarCerebro(db, ana);
  await salvarCobertura(db, ana, "energia", ["020010", "015253", "018660"]); // só para um dossiê, sem cérebro
  expect(await nomes()).toEqual(["Números", "Comparáveis", "Contrato", "Dossiê"]);
  await criarCerebro(db, ana, { modelo: "cobertura", assunto: "Energia", objetivo: "Entrevista" });
  expect(await nomes()).toEqual(["Números", "Comparáveis", "Contrato", "Dossiê"]);
  expect(vizinhas(await trilhaDe(db, ana, "cobertura"), "/comparaveis")).toEqual({});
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
