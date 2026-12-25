import { expect, test } from "vitest";
import { comparar, trechoQueMudou } from "../src/lib/comparar.ts";

const juntar = (d: ReturnType<typeof comparar>, lado: "antes" | "depois") => d.filter((x) => x.tipo !== (lado === "antes" ? "entrou" : "saiu")).map((x) => x[lado]).join("\n");
const mudancas = (antes: string, depois: string) => comparar(antes, depois).filter((x) => x.tipo !== "igual");

test("texto igual: um trecho só, igual", () => {
  expect(comparar("a\n\nb", "a\n\nb")).toEqual([{ tipo: "igual", antes: "a\n\nb", depois: "a\n\nb" }]);
});

test("frase trocada vira 'mudou', com o antes e o depois", () => {
  expect(mudancas("Início.\n\nA taxa é 10%.\n\nFim.", "Início.\n\nA taxa é 12%.\n\nFim.")).toEqual([{ tipo: "mudou", antes: "A taxa é 10%.", depois: "A taxa é 12%." }]);
});

test("parágrafo novo só entra; parágrafo retirado só sai", () => {
  const [entrou, ...resto] = mudancas("Um.\n\nTrês.", "Um.\n\nDois.\n\nTrês.");
  expect(resto).toEqual([]);
  expect([entrou.tipo, entrou.antes, entrou.depois.trim()]).toEqual(["entrou", "", "Dois."]);
  const [saiu, ...mais] = mudancas("Um.\n\nDois.\n\nTrês.", "Um.\n\nTrês.");
  expect(mais).toEqual([]);
  expect([saiu.tipo, saiu.antes.trim(), saiu.depois]).toEqual(["saiu", "Dois.", ""]);
});

test("linhas de tabela alteradas aparecem uma a uma", () => {
  const tabela = (a: string, b: string) => `| Ano | Valor |\n|---|---|\n| 2024 | ${a} |\n| 2025 | ${b} |\n| 2026 | 9 |`;
  expect(mudancas(tabela("1", "2"), tabela("3", "4"))).toEqual([
    { tipo: "mudou", antes: "| 2024 | 1 |", depois: "| 2024 | 3 |" },
    { tipo: "mudou", antes: "| 2025 | 2 |", depois: "| 2025 | 4 |" },
  ]);
});

test("só o número da citação mudou: igual. De [sem fonte] para citação: mudou", () => {
  expect(mudancas("Dormir ajuda [1] [2]. Sim.", "Dormir ajuda [3]. Sim.")).toEqual([]);
  expect(mudancas("Dormir ajuda [sem fonte].", "Dormir ajuda [1].")).toHaveLength(1);
});

test("juntar os 'antes' devolve o texto anterior, e os 'depois', o novo", () => {
  const linhas = ["", "a", "b [1]", "b [2]", "| c | d |", "", "e"];
  let semente = 7;
  const sorteio = (n: number) => (semente = (semente * 48271) % 2147483647) % n;
  const texto = () => Array.from({ length: sorteio(9) }, () => linhas[sorteio(linhas.length)]).join("\n");
  for (let i = 0; i < 500; i++) {
    const [antes, depois] = [texto(), texto()], d = comparar(antes, depois);
    expect(juntar(d, "antes")).toBe(antes);
    expect(juntar(d, "depois")).toBe(depois);
  }
});

test("texto enorme e todo diferente não trava", () => {
  const enorme = (letra: string) => Array.from({ length: 20_000 }, (_, i) => letra + i).join("\n");
  const inicio = Date.now(), d = comparar(enorme("a"), enorme("b"));
  expect(Date.now() - inicio).toBeLessThan(2000);
  expect(juntar(d, "antes")).toBe(enorme("a"));
});

test("trechoQueMudou separa o miolo do que é igual, sem cortar palavra nem número", () => {
  expect(trechoQueMudou("A taxa era de 10,5% ao ano.", "A taxa era de 10,7% ao ano.")).toEqual({ comeco: "A taxa era de ", antes: "10,5%", depois: "10,7%", fim: " ao ano." });
  expect(trechoQueMudou("Tudo [1] igual.", "Tudo novo [1] igual.")).toMatchObject({ antes: "", depois: "novo " });
  for (const [a, b] of [["", "x"], ["a a", "a a a"], ["igual", "igual"]]) {
    const t = trechoQueMudou(a, b);
    expect([t.comeco + t.antes + t.fim, t.comeco + t.depois + t.fim]).toEqual([a, b]);
  }
});
