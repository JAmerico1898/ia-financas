// Confere o arquivo real importado da CVM.
import { expect, test } from "vitest";
import { indicadores } from "../src/lib/cvm.ts";
import { buscar, EMPRESAS, empresasDoSetor, porCodigo } from "../src/lib/empresas.ts";
import { SETORES } from "../src/lib/setores.ts";

test.each([
  ["020010", "Equatorial", 52073.8, 10891.7, 43989.9],
  ["015253", "Energisa", 35441.4, 8874.8, 34089.5],
  ["015539", "Neoenergia", 52633.0, 14352.0, 48658.0],
  ["018660", "CPFL Energia", 44367.8, 13125.7, 26150.6],
  ["014311", "Copel", 26116.9, 6526.9, 16884.1],
  ["002453", "Cemig", 42751.3, 8283.7, 16804.0],
])("critério 4: %s %s", (codigo, nome, receita, ebitda, dividaLiquida) => {
  const e = porCodigo(codigo)!;
  expect(e.nome).toBe(nome);
  expect(e.receita).toBeCloseTo(receita, 1);
  expect(indicadores(e).ebitda).toBeCloseTo(ebitda, 1);
  expect(e.dividaLiquida).toBeCloseTo(dividaLiquida, 1);
});

test("os totais são os da spec", () => {
  // 589 da spec menos a BNDESPAR, braço de um banco público.
  expect(EMPRESAS).toHaveLength(588);
  expect(EMPRESAS.filter((e) => !e.consolidado)).toHaveLength(192);
});

test("critério 3: banco, seguradora e bolsa não aparecem na busca", () => {
  for (const nome of ["itaú unibanco", "itausa", "bradesco", "banco do brasil", "bndes", "btg pactual s", "porto seguro", "bb seguridade", "b3 s", "caixa seguridade"]) expect(buscar(nome).map((e) => e.nome), nome).toEqual([]);
});

test("a busca ignora acentos e maiúsculas e aceita o nome comercial", () => {
  expect(buscar("eletropaulo").length).toBeGreaterThan(0);
  expect(buscar("SÃO MARTINHO").map((e) => e.codigo)).toContain("020516");
  expect(buscar("sao martinho").map((e) => e.codigo)).toContain("020516");
});

test("todo setor tem 3 empresas ou mais, com receita, e 4 sugestões que pertencem a ele", () => {
  for (const s of SETORES) {
    const lista = empresasDoSetor(s.id).map((e) => e.codigo);
    expect(lista.length, s.nome).toBeGreaterThanOrEqual(3);
    expect(Object.keys(s.sugeridas), s.nome).toHaveLength(4);
    for (const c of Object.keys(s.sugeridas)) expect(lista, `${s.nome} ${c}`).toContain(c);
  }
});

test("há setores regulados e não regulados", () => {
  expect(SETORES.find((s) => s.id === "energia")?.regulado).toBe(true);
  expect(SETORES.find((s) => s.id === "transporte")?.regulado).toBe(false); // decisão do professor
  expect(SETORES.find((s) => s.id === "vestuario")?.regulado).toBe(false);
});
