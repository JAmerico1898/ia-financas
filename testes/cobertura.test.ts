import { beforeAll, beforeEach, expect, test } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { coberturaDe, salvarCobertura } from "../src/lib/cobertura.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";

const SETE = ["020010", "015253", "015539", "018660", "014311", "002453", "002437"];
let db: Banco, ana: string, bia: string;
beforeAll(async () => { db = await bancoDeTeste(); });
beforeEach(async () => {
  await db("DELETE FROM usuarios");
  [ana, bia] = (await db<{ id: string }>("INSERT INTO usuarios (email) VALUES ('ana@exemplo.com'), ('bia@exemplo.com') RETURNING id")).map((u) => u.id);
});

test("critério 2: 2 e 7 empresas são recusadas; 3 e 6, aceitas", async () => {
  expect(await salvarCobertura(db, ana, "energia", SETE.slice(0, 2))).toMatch(/3 a 6/);
  expect(await salvarCobertura(db, ana, "energia", SETE)).toMatch(/3 a 6/);
  expect(await coberturaDe(db, ana)).toBeNull();
  expect(await salvarCobertura(db, ana, "energia", SETE.slice(0, 3))).toBeNull();
  expect(await salvarCobertura(db, ana, "energia", SETE.slice(0, 6))).toBeNull();
});

test("a mesma empresa repetida conta uma vez", async () => {
  expect(await salvarCobertura(db, ana, "energia", ["020010", "020010", "015253"])).toMatch(/3 a 6/);
});

test("empresa ou setor que não existe na lista é recusado", async () => {
  expect(await salvarCobertura(db, ana, "energia", ["020010", "015253", "001023"])).toMatch(/lista/);
  expect(await salvarCobertura(db, ana, "bancos", SETE.slice(0, 3))).toMatch(/setor/i);
});

test("aceita empresa de outro setor", async () => {
  expect(await salvarCobertura(db, ana, "energia", ["020010", "015253", "010456"])).toBeNull();
});

test("cada aluno tem uma cobertura, e só vê a sua", async () => {
  await salvarCobertura(db, ana, "energia", SETE.slice(0, 3));
  await salvarCobertura(db, ana, "vestuario", ["010456", "019615", "011762"]);
  const c = (await coberturaDe(db, ana))!;
  expect(c.setor.id).toBe("vestuario");
  expect(c.empresas.map((e) => e.nome)).toEqual(["Alpargatas", "Grendene", "Vulcabras"]);
  expect(await coberturaDe(db, bia)).toBeNull();
});
