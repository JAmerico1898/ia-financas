import { beforeAll, beforeEach, expect, test } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { salvarCobertura } from "../src/lib/cobertura.ts";
import { guardarSaldo, progressoDe, quemPublicou, resumoDaTurma } from "../src/lib/progresso.ts";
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
const aprovar = (id: string, setor: string, chave: string) => db("INSERT INTO paginas (usuario_id, setor, chave, versao, estado) VALUES ($1, $2, $3, 1, 'aprovada')", [id, setor, chave]);

test("sem cobertura, a wiki aparece sem total e nada está feito", async () => {
  expect(await etapa(ana, "wiki")).toMatchObject({ feitos: 0, total: 0 });
  expect((await progressoDe(db, ana)).every((e) => e.feitos === 0)).toBe(true);
});

test("a wiki conta só páginas aprovadas do setor atual, sem os dossiês, e só do próprio aluno", async () => {
  await salvarCobertura(db, ana, "energia", ["020010", "015253", "018660"]);
  await aprovar(ana, "energia", "visao");
  await aprovar(ana, "energia", "dossie-020010");
  await aprovar(ana, "varejo", "receita");
  expect(await etapa(ana, "wiki")).toMatchObject({ feitos: 1, total: 8, trilha: "cobertura" });
  expect(await etapa(bia, "wiki")).toMatchObject({ feitos: 0 });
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
