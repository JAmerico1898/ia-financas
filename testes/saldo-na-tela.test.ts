import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { CartaoDeSaldo } from "../src/components/saldo.tsx";

const tela = (gasto: number, reservado = 0) => renderToStaticMarkup(createElement(CartaoDeSaldo, { saldo: { limite: 10, gasto, reservado, disponivel: Math.max(0, 10 - gasto - reservado) } }));

test("abaixo de 80%, mostra o saldo sem aviso", () => {
  expect(tela(2.5)).toContain("US$ 7,50");
  expect(tela(7.99)).not.toContain("role=\"status\"");
});

test("em 80%, avisa quanto foi usado", () => {
  expect(tela(8)).toContain("Você já usou 80% do limite.");
  expect(tela(9.99)).toContain("Você já usou 99% do limite.");
});

test("em 100%, diz que só o Claude parou", () => {
  expect(tela(10.2)).toContain("O saldo acabou");
  expect(tela(10.2)).toContain("Ler, editar, aprovar e exportar continuam funcionando.");
});

test("reserva em aberto aparece separada do gasto", () => {
  expect(tela(0, 0.45)).toContain("US$ 0,45 reservados para uma chamada em andamento");
  expect(tela(0)).not.toContain("reservados");
});
