import { readFileSync } from "node:fs";
import type Anthropic from "@anthropic-ai/sdk";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Texto } from "../src/components/texto.tsx";
import { montar, type Fonte } from "../src/lib/texto.ts";

const cita = (url: string, trecho = "trecho") => ({ type: "web_search_result_location", url, title: `Título de ${url}`, cited_text: trecho });
const texto = (text: string, ...citations: unknown[]) => ({ type: "text", text, citations });
const busca = { type: "web_search_tool_result", content: [] };
const blocos = (...b: unknown[]) => b as Anthropic.ContentBlock[];
const HOJE = "23/12/2026";
const fonte = (n: number): Fonte => ({ url: `https://antiga.com/${n}`, titulo: `Antiga ${n}`, trechos: ["t"], acesso: "01/12/2026" });

test("numera as fontes, sem repetir endereço, com data de acesso", () => {
  const r = montar(blocos(texto("# Visão\n\n"), texto("A cresceu 5%", cita("https://a.com", "t1")), texto(". "), texto("B caiu", cita("https://b.com"), cita("https://a.com", "t2")), texto(".")), [], HOJE);
  expect(r.texto).toBe("# Visão\n\nA cresceu 5% [1]. B caiu [2] [1].");
  expect(r.fontes).toEqual([
    { url: "https://a.com", titulo: "Título de https://a.com", trechos: ["t1", "t2"], acesso: HOJE },
    { url: "https://b.com", titulo: "Título de https://b.com", trechos: ["trecho"], acesso: HOJE },
  ]);
});

test("o marcador não escapa da célula nem da linha", () => {
  expect(montar(blocos(texto("# T\n\n| A | 5 |\n", cita("https://a.com")), texto("| B | 6 |")), [], HOJE).texto).toBe("# T\n\n| A | 5 [1] |\n| B | 6 |");
});

test("descarta o que o Claude comenta antes da página, e as fontes só desse trecho", () => {
  const r = montar(blocos(texto("Vou pesquisar.", cita("https://x.com")), busca, texto("Achei. Segue a página.\n\n# Visão\n\nTexto"), texto(" 5", cita("https://a.com"))), [], HOJE);
  expect(r.texto).toBe("# Visão\n\nTexto 5 [1]");
  expect(r.fontes.map((f) => f.url)).toEqual(["https://a.com"]);
});

test("busca feita no meio da página não corta o começo dela", () => {
  expect(montar(blocos(texto("# Visão\n\nParte 1."), busca, texto("## Parte 2\n\nFim.")), [], HOJE).texto).toBe("# Visão\n\nParte 1.\n\n## Parte 2\n\nFim.");
});

test("sem título, usa o que veio depois da última busca", () => {
  expect(montar(blocos(texto("Vou pesquisar."), busca, texto("Só o texto.")), [], HOJE).texto).toBe("Só o texto.");
});

test("na revisão, mantém os números das fontes antigas e retira número inventado", () => {
  const r = montar(blocos(texto("# V\n\nUm [1]. Dois [2]. Três [7]. "), texto("Novo", cita("https://nova.com")), texto(".")), [fonte(1), fonte(2)], HOJE);
  expect(r.texto).toBe("# V\n\nUm [1]. Dois [2]. Três. Novo [3].");
  expect(r.fontes.map((f) => f.acesso)).toEqual(["01/12/2026", "01/12/2026", HOJE]);
});

test("fonte antiga achada de novo guarda o número e atualiza a data", () => {
  const r = montar(blocos(texto("# V\n\n"), texto("Um", cita("https://antiga.com/2", "outro"))), [fonte(1), fonte(2)], HOJE);
  expect(r.texto).toBe("# V\n\nUm [2]");
  expect(r.fontes[1]).toMatchObject({ trechos: ["t", "outro"], acesso: HOJE });
});

test("endereço que não é http não vira fonte", () => {
  expect(montar(blocos(texto("# V\n\n"), texto("Um", cita("javascript:alert(1)"))), [], HOJE)).toEqual({ texto: "# V\n\nUm", fontes: [] });
});

const resultados = (...urls: string[]) => ({ type: "web_search_tool_result", content: urls.map((url) => ({ type: "web_search_result", url, title: `Título de ${url}` })) });

test("link escrito pelo Claude vira fonte se veio da busca; senão, fica só o texto", () => {
  const r = montar(blocos(resultados("https://a.com/x"), texto("# V\n\nVendeu [R$ 4 bi](https://a.com/x) e [R$ 5 bi](https://inventado.com). Ver [abaixo](#parte).")), [], HOJE);
  expect(r.texto).toBe("# V\n\nVendeu R$ 4 bi [1] e R$ 5 bi. Ver abaixo.");
  expect(r.fontes).toEqual([{ url: "https://a.com/x", titulo: "Título de https://a.com/x", trechos: [], acesso: HOJE }]);
});

test("nenhuma forma de link do Claude passa sem vir da busca", () => {
  const mau = "https://inventado.com/p";
  for (const t of [`5% ${mau}`, `5% <${mau}>`, `5% [x](${mau} "titulo")`, `5% [x](<${mau}>)`, `5% [x](${mau}_(a))`, `5% [x][r]\n\n[r]: ${mau}`, `5% [**x** [y]](${mau})`, `5% [${mau}](${mau})`, "5% www.inventado.com/p", `| A | B |\n|---|---|\n| x | 5% ${mau} |`]) {
    const r = montar(blocos(resultados("https://a.com/x"), texto(`# V\n\n${t}`)), [], HOJE);
    expect(tela(r.texto, r.fontes.length), t).not.toMatch(/href="http/);
    expect(r.fontes, t).toEqual([]);
  }
});

test("e-mail ou endereço colado a outro texto não derruba a montagem", () => {
  for (const t of ["Contato: ri@empresa.com.br, 5%", "**ri@empresa.com** 5%", "a_www.inventado.com 5%", "x ri@a.com https://inventado.com/p 5%", "[a@b.com](https://inventado.com/p) 5%"]) {
    const r = montar(blocos(texto(`# V\n\n${t}`)), [], HOJE, "ri@empresa.com www.b.com");
    expect(tela(r.texto, 0), t).not.toMatch(/href="http/);
  }
});

test("retirar ou pôr um marcador não forma um link novo", () => {
  const casos = [
    [texto("# V\n\n5% htt[99]ps://inventado.com")],
    [texto("# V\n\n5% [x][99](https://inventado.com) [y] [98](//inventado.com)")],
    [texto("# V\n\n"), texto("Real", cita("https://a.com")), texto("(//inventado.com) 5%")],
    [texto("# V\n\n5% [1]\n\n"), texto("", cita("https://a.com")), texto(": //inventado.com")],
  ];
  for (const c of casos) {
    const r = montar(blocos(...c), [], HOJE);
    expect(tela(r.texto, 1), r.texto).not.toMatch(/href="(?!#fonte-)/);
  }
  expect(montar(blocos(texto("# V\n\n"), texto("Receita", cita("https://a.com")), texto(": 5%")), [], HOJE).texto).toContain("Receita [1]: 5%");
});

test("links aninhados em muitas camadas não passam", () => {
  let t = "https://inventado.com/fim";
  for (let i = 0; i < 40; i++) t = `[${t} x](https://inventado.com/${i})`;
  for (const v of [t, "[".repeat(30) + "x" + "](https://inventado.com)".repeat(30)]) expect(tela(montar(blocos(texto(`# V\n\n5% ${v}`)), [], HOJE).texto, 0)).not.toMatch(/href="http/);
});

test("o Claude não consegue forjar o número de uma fonte", () => {
  for (const t of ["5% [[1](https://inventado.com)].", "5% [[9]1].", "5% \\[1\\].", "5% &#91;1&#93;.", "5% \uE0001\uE001."]) {
    const r = montar(blocos(texto("# V\n\n"), texto("Real", cita("https://a.com")), texto(`. ${t}`)), [], HOJE);
    expect(destacados(r.texto, 1), t).toHaveLength(1);
    expect(r.texto, t).toContain("Real [1].");
  }
});

test("endereço solto que veio da busca vira fonte numerada", () => {
  const r = montar(blocos(resultados("https://a.com/x"), texto("# V\n\nVendeu 5% (https://a.com/x).")), [], HOJE);
  expect(r.texto).toMatch(/^# V\n\nVendeu 5% \( ?\[1\]\)\.$/);
  expect(r.fontes).toHaveLength(1);
});

test("link parecido com o do aluno, mas diferente, não passa", () => {
  const r = montar(blocos(texto("# V\n\n5% [x](https://aneel.gov.br/a)")), [], HOJE, "[ANEEL](https://aneel.gov.br/abc)");
  expect(r.texto).toBe("# V\n\n5% x");
});

test("na revisão, o link que o aluno colou continua na página", () => {
  const antes = "Meu dado de 5% [ANEEL](https://aneel.gov.br/a).";
  expect(montar(blocos(texto(`# V\n\n${antes}`)), [], HOJE, antes).texto).toBe(`# V\n\n${antes}`);
});

test("numeração em negrito não é frase com número", () => {
  expect(destacados("**1.** Primeira consequência.\n\n**2)** Segunda.")).toEqual([]);
});

test("em linha com fonte, data e nome de norma não são destacados; valor sem fonte é", () => {
  const t = (linha: string) => `| Item | Quando | Efeito |\n|---|---|---|\n${linha}`;
  expect(destacados(t("| Alagoas | 03/mai | -6,79% [6] |"))).toEqual([]);
  expect(destacados(t("| Etiqueta | Portaria Inmetro 118/2021 | Detalha [1] |"))).toEqual([]);
  expect(destacados(t("| Meta | 7% em 2025 | -6,79% [6] |"))).toEqual(["7% em 2025"]);
  expect(destacados(t("| Etiqueta | Portaria 118/2021 | Detalha |"))).toEqual(["Portaria 118/2021"]);
});

test("pergunta não é afirmação: não é destacada, mas a resposta é", () => {
  expect(destacados("**Por que o lucro de 2025 caiu?** Caiu 5%.")).toEqual(["Caiu 5%."]);
});

test("sequência longa de espaços não trava o servidor", () => {
  const vazio = " ".repeat(20_000);
  const inicio = performance.now();
  expect(montar(blocos(texto("# V\n\n"), texto(`a${vazio}b`, cita("https://a.com"))), [], HOJE).texto).toBe(`# V\n\na${vazio}b [1]`);
  tela(`Um.${vazio}[x] 5`);
  tela(`Um${". ".repeat(10_000)}5`);
  expect(performance.now() - inicio).toBeLessThan(1000);
});

const tela = (t: string, total = 9) => renderToStaticMarkup(createElement(Texto, { texto: t, fontes: total }));
const destacados = (t: string, total = 9) => [...tela(t, total).matchAll(/<mark[^>]*>([^]*?)<\/mark>/g)].map((m) => m[1].replace(/<[^>]+>/g, ""));

test("critério 5: frase com número e sem fonte é destacada com o aviso", () => {
  expect(destacados("A receita cresceu 5% em 2025. O setor é grande.")).toEqual(["A receita cresceu 5% em 2025."]);
  expect(tela("Cresceu 5%.")).toContain("sem fonte");
});

test("frase com fonte, com [CVM], com link ou já marcada pelo Claude não é destacada", () => {
  for (const t of ["Cresceu 5% [1].", "Cresceu 5%. [1]", "Receita de 10,0 [CVM].", "Cresceu 5% ([ANEEL](https://aneel.gov.br)).", "Cresceu 5%, ver https://aneel.gov.br.", "Preço em 2025: [sem fonte].", "Prazo de 2027: [a preencher]."]) expect(destacados(t), t).toEqual([]);
});

test("a fonte de uma frase não vale para a vizinha", () => {
  expect(destacados("Cresceu 5% [1]. Caiu 3% em 2024. Subiu 2% [2].")).toEqual(["Caiu 3% em 2024."]);
  expect(destacados("Cresceu 5%. [1] Caiu 3%.")).toEqual(["Caiu 3%."]);
});

test("ponto de abreviação ou de milhar não termina a frase", () => {
  expect(destacados("O art. 5º da Lei nº 11.211 vale desde 2005 [1].")).toEqual([]);
  expect(destacados("A Vulcabras S.A. vendeu 1.000 pares [1].")).toEqual([]);
});

test("negrito no meio da frase não quebra o destaque", () => {
  expect(destacados("A receita foi de **R$ 10 mi** no ano.").join("")).toBe("A receita foi de R$ 10 mi no ano.");
  expect(tela("A receita foi de **R$ 10 mi** no ano.").match(/data-aviso/g)).toHaveLength(1);
});

test("marcador de fonte que não existe não conta", () => {
  expect(destacados("Cresceu 5% [4].", 3)).toEqual(["Cresceu 5% [4]."]);
});

test("na tabela, cada célula com número precisa de fonte, salvo coluna Fonte ou rótulo da linha", () => {
  const t = (linhas: string) => `| Item | Valor | Fonte |\n|---|---|---|\n${linhas}`;
  expect(destacados(t("| Meta 2025 | 5% | [1] |"))).toEqual([]);
  expect(destacados(t("| Meta 2025 | 5% [1] | |"))).toEqual([]);
  expect(destacados(t("| Meta | 5% | jornal |"))).toEqual(["5%"]);
  expect(destacados("| Item | A | B |\n|---|---|---|\n| X | 5% [1] | 6% |")).toEqual(["6%"]);
});

test("título e lista numerada não são frase com número", () => {
  expect(destacados("## 1. Em 2025\n\n1. Primeiro item\n2. Segundo item")).toEqual([]);
});

test("número que está no texto colado pelo aluno não é destacado: o selo diz de onde veio", () => {
  const colado = `Fato relevante de 08 de maio de 2026. Sergipe: de 23/12/2027 até 23/12/2057, 0,9 milhão de clientes, 63 municípios. Tarifa: 4,5%. ${"Texto do documento. ".repeat(10)}`;
  const comColado = (t: string, c = colado) => renderToStaticMarkup(createElement(Texto, { texto: t, fontes: 1, colado: c }));
  for (const t of ["Vai de 23/12/2027 a 23/12/2057.", "Saiu em 08/05/2026.", "Saiu em 8 de maio de 2026.", "São 0,9 milhão de clientes.", "Clientes: 0,9.", "Tarifa de 4,5%.", "| UF | Fim |\n|---|---|\n| SE | 23/12/2057 |"]) {
    expect(comColado(t), t).toContain("texto colado");
    expect(comColado(t), t).not.toContain("<mark");
  }
  // Um número que não está lá, ou que está em outra escala, continua destacado.
  for (const t of ["Vai até 23/12/2061.", "São 0,9 bilhão de clientes.", "São 63 municípios e 12 cidades.", "Tarifa de 4,5 milhões."]) {
    expect(comColado(t), t).toContain("sem fonte");
    expect(comColado(t), t).not.toContain("texto colado");
  }
  expect(comColado("São 63 municípios [1].")).not.toContain("texto colado"); // já tem fonte
  expect(comColado("Em 2025, cresceu.", "Alpargatas, exercício de 2025")).toContain("sem fonte"); // o caso só pelo nome não é documento
});

test("sigla com número e rótulo do ano-base não são dado sem fonte", () => {
  for (const t of ["Metas do Fator-U (URAE-1).", "Ano de 2025, critério contábil.", "Dados de 2025, em R$ milhões:", "**Exercício de 2025**"]) expect(destacados(t), t).toEqual([]);
});

test("afirmação com ano continua destacada", () => {
  for (const t of ["A empresa foi privatizada em 2024.", "Dados de 2025 mostram queda.", "Ano de 2025, com alta de 5%.", "A URAE-1 tem 371 municípios."]) expect(destacados(t), t).toEqual([t]);
});

test("cada tabela tem um nome próprio para o leitor de tela", () => {
  const tabela = "| A |\n|---|\n| b |";
  expect([...tela(`${tabela}\n\nTexto.\n\n${tabela}`).matchAll(/aria-label="(Tabela[^"]*)"/g)].map((m) => m[1])).toEqual(["Tabela 1", "Tabela 2"]);
});

test("os marcadores levam à fonte e aos números", () => {
  expect(tela("Um [2]. Dois [CVM].")).toMatch(/href="#fonte-2".*href="\/numeros"/);
});

test("HTML, imagem e link perigoso no texto não chegam à tela", () => {
  const html = tela('<script>alert(1)</script> <img src=x onerror=alert(1)> ![x](https://rastreio.com/a.png) [clique](javascript:alert(1))');
  expect(html).not.toMatch(/<script|<img|href="javascript/);
  expect(tela('## <a id="x"></a>Exemplo')).not.toContain("&lt;a");
});

// As páginas reais do protótipo: nenhum número escapa sem fonte e sem aviso.
test.each(["wiki-calcados-2", "wiki-eletrico-1-revisao", "wiki-eletrico-2"])("página real %s", (nome) => {
  const { content } = JSON.parse(readFileSync(`testes/amostras/${nome}.json`, "utf8"));
  const { texto: t, fontes } = montar(content, [], HOJE);
  expect(t).toMatch(/^# Visão do setor/);
  const usados = [...t.matchAll(/\[(\d+)\]/g)].map((m) => +m[1]);
  expect(Math.max(...usados)).toBe(fontes.length);
  const html = tela(t, fontes.length);
  expect(html.match(/<table/g)!.length).toBeGreaterThan(0);
  expect(html.match(/<sup/g)!.length).toBe(usados.length);
  expect(destacados(t, fontes.length)).toMatchSnapshot();
});

test("marca de citação que cairia no meio de uma palavra vai para o fim dela", () => {
  const r = montar(blocos(texto("acompanhar o crescimen", cita("https://a.com")), texto("to. Depois, a **poda", cita("https://b.com")), texto("**.")), [], HOJE);
  expect(r.texto).toBe("acompanhar o crescimento [1]. Depois, a **poda [2]**.");
});
