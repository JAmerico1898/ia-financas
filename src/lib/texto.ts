import type Anthropic from "@anthropic-ai/sdk";
import type { Element, ElementContent, Root, RootContent, Text } from "hast";

export type Fonte = { url: string; titulo: string; trechos: string[]; acesso: string };

export const hoje = () => new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

// Transforma a resposta em Markdown com as fontes numeradas: "frase [1]".
// "anteriores" são as fontes que a página já tinha; os números delas não mudam.
export function montar(content: Anthropic.ContentBlock[], anteriores: Fonte[], data: string): { texto: string; fontes: Fonte[] } {
  const fontes = anteriores.map((f) => ({ ...f, trechos: [...f.trechos] }));
  const partes: { texto: string; citacoes: Anthropic.TextCitation[] }[] = [];
  let ultimaBusca = 0, quebra = false;
  for (const b of content) {
    if (b.type === "text") {
      partes.push({ texto: (quebra && partes.length ? "\n\n" : "") + b.text, citacoes: b.citations ?? [] });
      quebra = false;
    } else if (b.type !== "thinking") {
      quebra = true;
      ultimaBusca = partes.length;
    }
  }
  // A página começa no último "# Título". O que vem antes é comentário do Claude sobre a pesquisa.
  const inteiro = partes.map((p) => p.texto).join("");
  const titulo = [...inteiro.matchAll(/^# .+/gm)].at(-1)?.index;
  let pular = titulo ?? partes.slice(0, ultimaBusca).reduce((n, p) => n + p.texto.length, 0);

  let texto = "";
  for (const p of partes) {
    const resto = p.texto.slice(pular);
    pular = Math.max(0, pular - p.texto.length);
    if (!resto) continue;
    const numeros = new Set<number>();
    for (const c of p.citacoes) {
      if (c.type !== "web_search_result_location" || !/^https?:\/\//i.test(c.url)) continue;
      let i = fontes.findIndex((f) => f.url === c.url);
      if (i < 0) i = fontes.push({ url: c.url, titulo: c.title || c.url, trechos: [], acesso: data }) - 1;
      if (!fontes[i].trechos.includes(c.cited_text)) fontes[i].trechos.push(c.cited_text);
      fontes[i].acesso = data;
      numeros.add(i + 1);
    }
    // Número de fonte escrito pelo Claude só vale se a página já tinha essa fonte.
    const limpo = resto.replace(/ ?\[(\d+)\](?!\()/g, (m, n) => (+n >= 1 && +n <= anteriores.length ? m : ""));
    const marcadores = [...numeros].map((n) => ` [${n}]`).join("");
    // O marcador entra antes dos espaços e da barra que fecha a célula.
    const semEspacos = limpo.trimEnd();
    const base = semEspacos.endsWith("|") ? semEspacos.slice(0, -1).trimEnd() : semEspacos;
    texto += base + marcadores + limpo.slice(base.length);
  }
  return { texto: texto.trim(), fontes };
}

// ---- Destaque da frase com número e sem fonte, na árvore do Markdown já convertida em HTML ----

const BLOCOS = new Set(["p", "ul", "ol", "li", "table", "thead", "tbody", "tr", "td", "th", "blockquote", "pre", "hr", "h1", "h2", "h3", "h4", "h5", "h6"]);
const SEM_FRASE = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "thead", "pre"]);
const NUMERO = /(?<![\p{L}\d])\d/u;
const AVISADO = /\[(CVM|sem fonte|a preencher)\]/i;
const ABREVIACAO = /(?:^|[\s(])(?:arts?|incs?|n|nº|pp?|págs?|caps?|sra?|dra?|cia|ltda|s\.a|av|fig|ex|aprox|mín|máx|vs|obs)$/i;

const ehElemento = (n: RootContent): n is Element => n.type === "element";
const ehBloco = (n: RootContent) => ehElemento(n) && BLOCOS.has(n.tagName);
const ehLinkExterno = (n: RootContent) => ehElemento(n) && n.tagName === "a" && /^https?:/i.test(String(n.properties.href ?? ""));

// O texto corrido de um trecho e as posições em que há um link externo, que também vale como fonte.
function achatar(nos: ElementContent[]) {
  let texto = "";
  const links: number[] = [];
  const andar = (n: ElementContent) => {
    if (ehLinkExterno(n)) links.push(texto.length);
    if (n.type === "text") texto += n.value;
    else if (n.type === "element") n.children.forEach(andar);
  };
  nos.forEach(andar);
  return { texto, links };
}

function frases(texto: string): [number, number][] {
  const cortes: [number, number][] = [];
  let inicio = 0;
  // Fim de frase, com os marcadores que vierem depois do ponto, antes de maiúscula ou número.
  for (const m of texto.matchAll(/([.!?…]["”’')]*(?:\s*\[(?:\d+|CVM|sem fonte|a preencher)\])*)\s+(?=["“‘'(]?[\p{Lu}\d])/gu)) {
    if (m[1] === "." && ABREVIACAO.test(texto.slice(inicio, m.index))) continue;
    const fim = m.index + m[1].length;
    cortes.push([inicio, fim]);
    inicio = m.index + m[0].length;
  }
  cortes.push([inicio, texto.trimEnd().length]);
  return cortes;
}

export function marcarFontes({ fontes }: { fontes: number }) {
  const temMarcador = (t: string) => AVISADO.test(t) || [...t.matchAll(/\[(\d+)\]/g)].some((m) => +m[1] >= 1 && +m[1] <= fontes);
  const temFonte = (nos: ElementContent[]) => { const { texto, links } = achatar(nos); return links.length > 0 || temMarcador(texto); };

  const elemento = (tagName: string, properties: Element["properties"], children: ElementContent[]): Element => ({ type: "element", tagName, properties, children });
  const comLinks = (valor: string, dentroDeLink: boolean): ElementContent[] => {
    if (dentroDeLink) return [{ type: "text", value: valor }];
    return valor.split(/(\[(?:\d+|CVM)\])/).filter(Boolean).map((parte): ElementContent => {
      const n = parte.match(/^\[(\d+)\]$/)?.[1];
      if (n && +n >= 1 && +n <= fontes) return elemento("sup", {}, [elemento("a", { href: `#fonte-${n}`, ariaLabel: `Fonte ${n}` }, [{ type: "text", value: parte }])]);
      if (parte === "[CVM]") return elemento("a", { href: "/numeros" }, [{ type: "text", value: parte }]);
      return { type: "text", value: parte };
    });
  };

  function trecho(nos: ElementContent[], dispensado: boolean): ElementContent[] {
    const { texto, links } = achatar(nos);
    const ruins = dispensado ? [] : frases(texto).filter(([i, f]) => {
      const frase = texto.slice(i, f);
      return NUMERO.test(frase.replace(/\[\d+\]/g, "")) && !temMarcador(frase) && !links.some((l) => l >= i && l < f);
    });
    let posicao = 0;
    const refazer = (n: ElementContent, emLink: boolean): ElementContent[] => {
      if (n.type === "element") return [{ ...n, children: n.children.flatMap((c) => refazer(c, emLink || n.tagName === "a")) }];
      if (n.type !== "text") return [n];
      const inicio = posicao, fim = (posicao += (n as Text).value.length);
      const saida: ElementContent[] = [];
      let atual = inicio;
      for (const [i, f] of ruins) {
        const a = Math.max(i, inicio), b = Math.min(f, fim);
        if (a >= b) continue;
        if (a > atual) saida.push(...comLinks(n.value.slice(atual - inicio, a - inicio), emLink));
        saida.push(elemento("mark", {}, [{ type: "text", value: n.value.slice(a - inicio, b - inicio) }]));
        if (b === f) saida.push(elemento("span", { dataAviso: "" }, [{ type: "text", value: "sem fonte" }]));
        atual = b;
      }
      if (atual < fim) saida.push(...comLinks(n.value.slice(atual - inicio), emLink));
      return saida;
    };
    return nos.flatMap((n) => refazer(n, false));
  }

  function visitar(pai: Element | Root, dispensado = false) {
    const novos: ElementContent[] = [];
    let corrido: ElementContent[] = [];
    const fechar = () => { novos.push(...trecho(corrido, dispensado)); corrido = []; };
    for (const n of pai.children as ElementContent[]) {
      if (!ehBloco(n)) { corrido.push(n); continue; }
      fechar();
      const e = n as Element;
      if (e.tagName === "table") tabela(e);
      else if (e.tagName !== "pre") visitar(e, SEM_FRASE.has(e.tagName));
      novos.push(e);
    }
    fechar();
    pai.children = novos;
  }

  // Cada célula com número precisa de fonte. Vale também a coluna "Fonte" da linha.
  // A primeira célula é o rótulo: basta que a linha tenha alguma fonte.
  function tabela(t: Element) {
    const linhas = (e: Element): Element[] => e.children.filter(ehElemento).flatMap((c) => (c.tagName === "tr" ? [c] : linhas(c)));
    const [cabecalho, ...corpo] = linhas(t).map((l) => l.children.filter(ehElemento));
    const colunaFonte = cabecalho?.findIndex((c) => /^\s*fontes?\b/i.test(achatar(c.children).texto)) ?? -1;
    cabecalho?.forEach((c) => visitar(c, true));
    for (const celulas of corpo) {
      const citadas = celulas.map((c) => temFonte(c.children));
      celulas.forEach((c, i) => visitar(c, Boolean(citadas[colunaFonte]) || (i === 0 && citadas.includes(true))));
    }
  }
  return (raiz: Root) => visitar(raiz);
}
