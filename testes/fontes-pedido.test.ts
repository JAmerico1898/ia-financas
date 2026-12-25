import { expect, test } from "vitest";
import { lerEnvio, lerPaginas } from "../src/lib/fontes-pedido.ts";

const PDF = { titulo: "Release 4T26", tipo: "empresa", confirmou: true, total: 3, paginas: [{ numero: 1, texto: "Um" }, { numero: 3, texto: "Três" }] };
const TEXTO = { titulo: "Minha anotação", tipo: "anotacao", confirmou: true, texto: "Linha 1\r\n\r\nLinha 2" };

test("o aluno escolhe as páginas do PDF por intervalo", () => {
  const casos: [string, number, number[] | null][] = [
    ["1-3, 7", 10, [1, 2, 3, 7]], ["7,1 - 3", 10, [1, 2, 3, 7]], ["2-2, 2", 10, [2]], ["1–2", 5, [1, 2]], ["5", 5, [5]],
    ["", 5, null], ["0-2", 5, null], ["4-6", 5, null], ["3-1", 5, null], ["a", 5, null], ["1-", 5, null], ["1,,2", 5, null], ["1-999999999", 200, null],
  ];
  for (const [pedido, total, esperado] of casos) expect(lerPaginas(pedido, total), pedido).toEqual(esperado);
});

test("PDF vira um bloco por página, e a parte escolhida fica marcada como cortada", () => {
  expect(lerEnvio(PDF)).toEqual({ ok: true, confirmou: true, fonte: { titulo: "Release 4T26", tipo: "empresa", cortada: true, blocos: [{ rotulo: "página 1", texto: "Um" }, { rotulo: "página 3", texto: "Três" }] } });
  expect(lerEnvio({ ...PDF, total: 2, paginas: [{ numero: 1, texto: "a" }, { numero: 2, texto: "b" }] })).toMatchObject({ fonte: { cortada: false } });
});

test("texto colado entra como o aluno escreveu, com endereço só se ele der", () => {
  expect(lerEnvio(TEXTO)).toEqual({ ok: true, confirmou: true, fonte: { titulo: "Minha anotação", tipo: "anotacao", cortada: false, blocos: [{ rotulo: "trecho 1", texto: "Linha 1\n\nLinha 2" }] } });
  expect(lerEnvio({ ...TEXTO, url: " https://x.gov.br/lei ", tipo: "oficial" })).toMatchObject({ fonte: { url: "https://x.gov.br/lei", tipo: "oficial" } });
  expect(lerEnvio({ ...TEXTO, url: " " })).not.toHaveProperty("fonte.url");
});

test("sem a confirmação, o pedido chega como não confirmado", () => {
  for (const confirmou of [false, undefined, "true", 1]) expect(lerEnvio({ ...PDF, confirmou })).toMatchObject({ confirmou: false });
});

test("mais de 100 páginas é recusado; pedido malformado também", () => {
  const cem = Array.from({ length: 101 }, (_, i) => ({ numero: i + 1, texto: "x" }));
  expect(lerEnvio({ ...PDF, total: 101, paginas: cem })).toEqual({ ok: false, aviso: "São até 100 páginas por PDF. Escolha quais guardar." });
  expect(lerEnvio({ ...PDF, total: 101, paginas: cem.slice(1) })).toMatchObject({ ok: true });
  const ruins = [null, "x", {}, { ...PDF, titulo: 1 }, { ...PDF, tipo: "cvm" }, { ...PDF, tipo: "x" }, { ...PDF, paginas: [] }, { ...PDF, paginas: [{ numero: 4, texto: "a" }] },
    { ...PDF, paginas: [{ numero: 2, texto: "a" }, { numero: 2, texto: "a" }] }, { ...PDF, paginas: [{ numero: 1.5, texto: "a" }] }, { ...PDF, paginas: [{ numero: 1 }] }, { ...PDF, total: "3" }, { ...TEXTO, texto: 5 }];
  for (const r of ruins) expect(lerEnvio(r), JSON.stringify(r)).toMatchObject({ ok: false });
});
