import { beforeAll, beforeEach, expect, test } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { criarCerebro } from "../src/lib/cerebro.ts";
import { guardarSaldo, modelosDosAlunos, progressoDe, quemPublicou, resumoDaTurma, resumoDosModelos } from "../src/lib/progresso.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";

let db: Banco, ana: string, bia: string;
beforeAll(async () => { db = await bancoDeTeste(); });
beforeEach(async () => {
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com, bia@exemplo.com");
  [ana, bia] = (await listarAlunos(db)).map((a) => a.id);
});

const etapa = async (id: string, chave: string) => (await progressoDe(db, id)).find((e) => e.id === chave);

test("a trilha 1 conta os sete passos do cérebro, e só do próprio aluno", async () => {
  await criarCerebro(db, ana, { modelo: "contratos", assunto: "Fusão sigilosa", objetivo: "Trabalho" });
  expect(await etapa(ana, "cerebro")).toMatchObject({ feitos: 1, total: 7, trilha: "cobertura" });
  expect(await etapa(bia, "cerebro")).toMatchObject({ feitos: 0, total: 7 });
  expect((await progressoDe(db, ana)).map((e) => e.trilha)).toEqual(["cobertura", "skill", "app"]);
});

test("o painel recebe o modelo de cada aluno, nunca o assunto", async () => {
  await criarCerebro(db, ana, { modelo: "contratos", assunto: "Fusão sigilosa", objetivo: "Trabalho" });
  await db("INSERT INTO cerebros (modelo, assunto, objetivo, regras, exemplo) VALUES ('cobertura', 'Exemplo', 'x', '', true)"); // o exemplo não é de ninguém
  const modelos = await modelosDosAlunos(db);
  expect(modelos).toEqual(new Map([[ana, "Contratos e regulação"]]));
  expect(JSON.stringify([await progressoDe(db, ana), [...modelos], resumoDosModelos(modelos)])).not.toContain("sigilosa");
  expect(resumoDosModelos(modelos)).toEqual([{ nome: "Contratos e regulação", alunos: 1 }]);
});

test("o resumo da turma conta quem concluiu cada etapa", () => {
  const e = (feitos: number, total: number) => [{ id: "wiki", nome: "Wiki", trilha: "cobertura" as const, endereco: "/wiki", feitos, total }];
  expect(resumoDaTurma([e(0, 0), e(0, 8), e(3, 8), e(8, 8)])).toEqual([{ id: "wiki", nome: "Wiki", trilha: "cobertura", concluiram: 1 }]);
  expect(resumoDaTurma([])).toEqual([]);
});

test("avisa para guardar saldo só abaixo de US$ 3, com saldo, e enquanto faltam as trilhas 2 e 3", () => {
  const e = (trilha: "cobertura" | "skill" | "app", feitos: number) => ({ trilha, feitos, total: 6 });
  expect(guardarSaldo(2.99, [e("cobertura", 1), e("skill", 0), e("app", 6)])).toBe(true);
  expect(guardarSaldo(3, [e("skill", 0)])).toBe(false);
  expect(guardarSaldo(0, [e("skill", 0)])).toBe(false);
  expect(guardarSaldo(1, [e("cobertura", 1), e("skill", 6), e("app", 6)])).toBe(false);
});

test("quem publicou aparece só como sim ou não, sem o endereço", async () => {
  await db("INSERT INTO apps (usuario_id, site, publicado_em) VALUES ($1, 'https://x.vercel.app', now())", [ana]);
  await db("INSERT INTO apps (usuario_id) VALUES ($1)", [bia]);
  expect(await quemPublicou(db)).toEqual(new Set([ana]));
});
