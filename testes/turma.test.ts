import { beforeAll, beforeEach, expect, test } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { entrar, gerarCodigo, usuarioDaSessao } from "../src/lib/acesso.ts";
import { cadastrar, listarAlunos, remover } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";

let db: Banco;
beforeAll(async () => { db = await bancoDeTeste(); });
beforeEach(async () => {
  await db("DELETE FROM usuarios");
  await db("INSERT INTO usuarios (email, papel) VALUES ('prof@exemplo.com', 'professor')");
});

test("cadastra uma lista colada, sem repetir e apontando os inválidos", async () => {
  const r = await cadastrar(db, "Ana@Exemplo.com, bia@exemplo.com\nana@exemplo.com; sem-arroba");
  expect(r).toEqual({ novos: 2, repetidos: 0, invalidos: ["sem-arroba"] });
  expect((await listarAlunos(db)).map((a) => a.email)).toEqual(["ana@exemplo.com", "bia@exemplo.com"]);
});

test("e-mail já cadastrado conta como repetido", async () => {
  await cadastrar(db, "ana@exemplo.com");
  expect(await cadastrar(db, "ana@exemplo.com")).toEqual({ novos: 0, repetidos: 1, invalidos: [] });
});

test("remover um aluno encerra a sessão dele", async () => {
  await cadastrar(db, "ana@exemplo.com");
  const [{ id }] = await listarAlunos(db);
  const token = (await entrar(db, "ana@exemplo.com", await gerarCodigo(db, id, "professor"), undefined))!;
  await remover(db, id);
  expect(await listarAlunos(db)).toEqual([]);
  expect(await usuarioDaSessao(db, token)).toBeNull();
});

test("o professor não é removido", async () => {
  const [{ id }] = await db<{ id: string }>("SELECT id FROM usuarios WHERE papel = 'professor'");
  await remover(db, id);
  expect(await db("SELECT 1 FROM usuarios WHERE papel = 'professor'")).toHaveLength(1);
});
