import type Anthropic from "@anthropic-ai/sdk";
import type { Element, ElementContent, Root, RootContent, Text } from "hast";
import type { Nodes } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

export type Fonte = { url: string; titulo: string; trechos: string[]; acesso: string; foraDoAr?: boolean };

export const leitor = unified().use(remarkParse).use(remarkGfm).freeze();

export const hoje = () => new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

// Transforma a resposta em Markdown com as fontes numeradas: "frase [1]".
// "anteriores" são as fontes que a página já tinha; os números delas não mudam. "textoAnterior" protege os links colados pelo aluno.
export function montar(content: Anthropic.ContentBlock[], anteriores: Fonte[], data: string, textoAnterior = ""): { texto: string; fontes: Fonte[] } {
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

  const achados = new Map(content.flatMap((b) => (b.type === "web_search_tool_result" && Array.isArray(b.content) ? b.content.map((r) => [r.url, r.title] as const) : [])));
  const registrar = (url: string, titulo: string | null | undefined, trecho?: string) => {
    let i = fontes.findIndex((f) => f.url === url);
    if (i < 0) i = fontes.push({ url, titulo: titulo || url, trechos: [], acesso: data }) - 1;
    if (trecho && !fontes[i].trechos.includes(trecho)) fontes[i].trechos.push(trecho);
    fontes[i].acesso = data;
    return i + 1;
  };

  let texto = "";
  for (const p of partes) {
    const resto = p.texto.slice(pular);
    pular = Math.max(0, pular - p.texto.length);
    if (!resto) continue;
    const numeros = new Set<number>();
    for (const c of p.citacoes) {
      if (c.type !== "web_search_result_location" || !/^https?:\/\//i.test(c.url)) continue;
      numeros.add(registrar(c.url, c.title, c.cited_text));
    }
    texto += comSelos(resto, numeros);
  }
  const doAluno = new Set(linksDe(textoAnterior).map((l) => l.url));
  const numeroDe = (url: string) => achados.has(url) && registrar(url, achados.get(url));
  // Número de fonte escrito pelo Claude só vale se a página já tinha essa fonte. Retirar um pode formar outro, ou um link: repete os dois.
  for (let antes = ""; antes !== texto;) {
    antes = texto;
    texto = conferirLinks(texto.replace(/ ?\[(\d+)\](?!\()/g, (m, n) => (+n >= 1 && +n <= anteriores.length ? m : "")), numeroDe, doAluno);
  }
  return { texto: abrirSelos(texto), fontes };
}

// Marcador posto pelo app, em caracteres que o Claude não consegue usar; vira "[1]" só no fim.
const selo = (n: number) => `\uE000${n}\uE001`;

// O trecho que o Claude escreveu, limpo, com os marcadores das fontes que ele citou.
export function comSelos(trecho: string, numeros: Iterable<number>): string {
  // Colchete escapado viraria "[1]" na tela sem passar pela conferência.
  const limpo = trecho.replace(/[\uE000\uE001]/g, "").replace(/\\(?=[[\]])/g, "").replace(/&(?:#0*9[13]|#x0*5[bd]|[lr]brack|[lr]sqb);/gi, "");
  const marcadores = [...numeros].map((n) => ` ${selo(n)}`).join("");
  // O marcador entra antes dos espaços e da barra que fecha a célula.
  const semEspacos = limpo.trimEnd();
  const base = semEspacos.endsWith("|") ? semEspacos.slice(0, -1).trimEnd() : semEspacos;
  return base + marcadores + limpo.slice(base.length);
}

export function abrirSelos(texto: string): string {
  // A citação pode acabar no meio de uma palavra: a marca vai para o fim dela.
  const inteiro = texto.replace(/(?<=\p{L})((?: \uE000\d+\uE001)+)(\p{L}+)/gu, "$2$1");
  // O espaço impede que "[1]" seguido de "(" ou, no começo da linha, de ":" vire link.
  const separado = inteiro.replace(/\uE001(?=\()/g, "\uE001 ").replace(/^([^\p{L}\n]*\uE001)(?=:)/gmu, "$1 ");
  return separado.replace(/\uE000(\d+)\uE001/g, "[$1]").trim();
}

type Link = { url: string; inicio?: number; fim?: number; rotulo: string; definicao: boolean }; // sem posição: endereço achado dentro de outro texto

// Os links do texto, em qualquer forma, lidos pelo mesmo leitor de Markdown da tela.
export function linksDe(texto: string): Link[] {
  const links: Link[] = [];
  const trecho = (inicio?: number, fim?: number) => (inicio === undefined || fim === undefined ? "" : texto.slice(inicio, fim));
  const andar = (n: Nodes) => {
    if (n.type === "link" || n.type === "definition") {
      const filhos = n.type === "link" ? n.children : [];
      const rotulo = filhos.length ? trecho(filhos[0].position?.start.offset, filhos.at(-1)!.position?.end.offset) : "";
      links.push({ url: n.url, inicio: n.position?.start.offset, fim: n.position?.end.offset, rotulo, definicao: n.type === "definition" });
    } else if ("children" in n) n.children.forEach(andar);
  };
  andar(leitor.parse(texto));
  return links;
}

// Link escrito pelo Claude só é fonte se o endereço veio da busca. O do aluno, que já estava na página, fica.
export function conferirLinks(texto: string, numeroDe: (url: string) => number | false, doAluno: Set<string>): string {
  // Trocar um link pode revelar outro, que estava dentro do rótulo: repete até não sobrar nenhum.
  for (let volta = 0; volta < 10; volta++) {
    const proibidos = linksDe(texto).filter((l) => !doAluno.has(l.url) && !l.url.startsWith("mailto:"));
    if (!proibidos.length) return texto;
    const trocar = proibidos.filter((l) => l.inicio !== undefined && l.fim !== undefined);
    if (!trocar.length) break;
    for (const l of trocar.reverse()) {
      const rotulo = /https?:|www\./i.test(l.rotulo) ? "" : l.rotulo;
      const n = !l.definicao && numeroDe(l.url);
      const novo = l.definicao ? "" : n ? `${rotulo}${rotulo && " "}${selo(n)}` : rotulo || "[sem fonte]";
      texto = texto.slice(0, l.inicio) + novo + texto.slice(l.fim);
    }
  }
  // O que resistiu deixa de ser link: nenhum endereço continua inteiro.
  return texto.replace(/:\/\//g, ": //").replace(/www\./gi, "www ").replace(/\](?=[(:])/g, "] ");
}

// ---- Destaque da frase com número e sem fonte, na árvore do Markdown já convertida em HTML ----

const BLOCOS = new Set(["p", "ul", "ol", "li", "table", "thead", "tbody", "tr", "td", "th", "blockquote", "pre", "hr", "h1", "h2", "h3", "h4", "h5", "h6"]);
const SEM_FRASE = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "thead", "pre"]);
const NUMERO = /(?<![\p{L}\d])\d/u;
const SIGLA = /(?<![\p{L}\d])\p{Lu}{2,}-\d+(?![\d.,%])/gu; // URAE-1
const ANO_BASE = /^\s*(?:ano|exercício|dados|números|valores) de (?:19|20)\d\d(?:,(?: em| critério)[^\d.;]*)?[.:]?\s*$/i; // rótulo, não afirmação
const ENUMERACAO = /^\s*\d{1,2}[.)](?=\s|$)/;
const DATA_OU_NORMA = /\d[\d.]*(?:\/[\d\p{L}]+)+|(?<!\d)(?:19|20)\d\d(?![\d.,%])/gu; // 03/mai, 118/2021, 2025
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

export function frases(texto: string): [number, number][] {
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

type Dispensa = "nada" | "datas" | "tudo";

// ---- O número que está no texto colado pelo aluno ----

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const POR_EXTENSO = new RegExp(`(\\d{1,2})º? de (${MESES.join("|")}) de (\\d{4})`, "gi");
const COM_ESCALA = /(\d+(?:[.,/]\d+)*)(?:\s*(%|p\.p\.|mil(?![\p{L}])|mi(?:lh\p{L}+)?(?![\p{L}])|bi(?:lh\p{L}+)?(?![\p{L}])|tri(?:lh\p{L}+)?(?![\p{L}])))?/giu;
const MINIMO_COLADO = 200; // letras; menos que isso é o nome do caso, e não um documento

const numerosDe = (t: string) => [...t.replace(POR_EXTENSO, (_, d, m, a) => `${d}/${MESES.indexOf(m.toLowerCase()) + 1}/${a}`).matchAll(COM_ESCALA)].map(([, n, escala = ""]) => {
  const numero = n.replace(/(^|\/)0+(?=\d)/g, "$1"), e = escala.toLowerCase();
  return { numero, comEscala: e && `${numero} ${/^(?:mi|bi|tri)(?!l$)/.test(e) ? e.match(/^(?:mi|bi|tri)/)![0] : e}` };
});

// Se todo número da frase está no texto colado, com a mesma escala quando a frase a diz.
function doColado(colado: string) {
  if (colado.length < MINIMO_COLADO) return () => false;
  const la = new Set(numerosDe(colado).flatMap((x) => [x.numero, x.comEscala]));
  return (frase: string) => numerosDe(frase).every((x) => la.has(x.comEscala || x.numero));
}

export function marcarFontes({ fontes, colado = "" }: { fontes: number; colado?: string }) {
  const veioDoColado = doColado(colado);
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

  function trecho(nos: ElementContent[], dispensa: Dispensa): ElementContent[] {
    const { texto, links } = achatar(nos);
    const ruins = dispensa === "tudo" ? [] : frases(texto).filter(([i, f]) => {
      const frase = texto.slice(i, f);
      const semMarcador = frase.replace(ENUMERACAO, "").replace(/\[\d+\]/g, "").replace(SIGLA, "");
      if (ANO_BASE.test(semMarcador)) return false;
      if (/\?["”’)]*\s*$/.test(frase.slice(-10))) return false; // pergunta não afirma nada
      return NUMERO.test(dispensa === "datas" ? semMarcador.replace(DATA_OU_NORMA, "") : semMarcador) && !temMarcador(frase) && !links.some((l) => l >= i && l < f);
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
        const trecho: Text = { type: "text", value: n.value.slice(a - inicio, b - inicio) }, veio = veioDoColado(texto.slice(i, f).replace(ENUMERACAO, "").replace(/\[\d+\]/g, ""));
        saida.push(veio ? trecho : elemento("mark", {}, [trecho]));
        if (b === f) saida.push(elemento("span", veio ? { dataColado: "" } : { dataAviso: "" }, [{ type: "text", value: veio ? "texto colado" : "sem fonte" }]));
        atual = b;
      }
      if (atual < fim) saida.push(...comLinks(n.value.slice(atual - inicio), emLink));
      return saida;
    };
    return nos.flatMap((n) => refazer(n, false));
  }

  function visitar(pai: Element | Root, dispensa: Dispensa = "nada") {
    const novos: ElementContent[] = [];
    let corrido: ElementContent[] = [];
    const fechar = () => { novos.push(...trecho(corrido, dispensa)); corrido = []; };
    for (const n of pai.children as ElementContent[]) {
      if (!ehBloco(n)) { corrido.push(n); continue; }
      fechar();
      const e = n as Element;
      if (e.tagName === "table") tabela(e);
      else if (e.tagName !== "pre") visitar(e, SEM_FRASE.has(e.tagName) ? "tudo" : "nada");
      novos.push(e);
    }
    fechar();
    pai.children = novos;
  }

  // Cada célula com número precisa de fonte. Vale também a coluna "Fonte" da linha.
  // Se a linha tem alguma fonte, o rótulo (primeira célula), as datas e os nomes de norma ficam cobertos por ela.
  function tabela(t: Element) {
    const linhas = (e: Element): Element[] => e.children.filter(ehElemento).flatMap((c) => (c.tagName === "tr" ? [c] : linhas(c)));
    const [cabecalho, ...corpo] = linhas(t).map((l) => l.children.filter(ehElemento));
    const colunaFonte = cabecalho?.findIndex((c) => /^\s*fontes?\b/i.test(achatar(c.children).texto)) ?? -1;
    cabecalho?.forEach((c) => visitar(c, "tudo"));
    for (const celulas of corpo) {
      const citadas = celulas.map((c) => temFonte(c.children));
      celulas.forEach((c, i) => visitar(c, citadas[colunaFonte] || (i === 0 && citadas.includes(true)) ? "tudo" : citadas.includes(true) ? "datas" : "nada"));
    }
  }
  return (raiz: Root) => visitar(raiz);
}
