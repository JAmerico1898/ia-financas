// O texto das páginas do cérebro: citações que apontam para um bloco de uma fonte guardada e links entre páginas.
import type Anthropic from "@anthropic-ai/sdk";
import type { Nodes } from "mdast";
import { NOME_DO_TIPO, type FonteBruta } from "./fontes.ts";
import { abrirSelos, comSelos, conferirLinks, frases, leitor, linksDe } from "./texto.ts";

// O marcador [n] do texto de uma página aponta para citacoes[n - 1].
export type CitacaoDaFonte = { fonteId: string; bloco: number };
type ComCitacoes = { texto: string; citacoes: CitacaoDaFonte[] };

const MARCADOR = /\[(\d+)\](?!\()/g;

// Tira da lista a citação cujo marcador saiu do texto e renumera as outras.
export function compactar(texto: string, citacoes: CitacaoDaFonte[]): ComCitacoes {
  const usados = new Set([...texto.matchAll(MARCADOR)].map((m) => +m[1]));
  const ficam = citacoes.map((_, i) => i + 1).filter((n) => usados.has(n));
  return { texto: texto.replace(MARCADOR, (m, n) => (ficam.includes(+n) ? `[${ficam.indexOf(+n) + 1}]` : m)), citacoes: ficam.map((n) => citacoes[n - 1]) };
}

// Tira as etiquetas de HTML e os comentários. O texto entre as etiquetas fica.
function semHtml(texto: string): string {
  const nos: [number, number][] = [];
  const andar = (n: Nodes) => {
    if (n.type === "html") nos.push([n.position!.start.offset!, n.position!.end.offset!]);
    else if ("children" in n) n.children.forEach(andar);
  };
  andar(leitor.parse(texto));
  for (const [inicio, fim] of nos.reverse()) {
    const limpo = texto.slice(inicio, fim).replace(/<!--[\s\S]*?-->/g, "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "").replace(/<(?=[a-z/!?])/gi, "&lt;");
    texto = texto.slice(0, inicio) + limpo + texto.slice(fim);
  }
  return texto;
}

const arquivos = (slugs: string[]) => slugs.map((s) => `${s}.md`);

// A resposta do Claude em Markdown, com "[n]" depois da frase citada. Só o app cria marcador:
// o que o Claude escreveu, ou copiou de uma fonte, só vale se a versão anterior já tinha esse número.
export function montarPagina(content: Anthropic.ContentBlock[], enviadas: FonteBruta[], anteriores: CitacaoDaFonte[], slugs: string[], textoAnterior = ""): ComCitacoes {
  const citacoes = [...anteriores];
  const numeroDe = (fonteId: string, bloco: number) => {
    const i = citacoes.findIndex((c) => c.fonteId === fonteId && c.bloco === bloco);
    return i < 0 ? citacoes.push({ fonteId, bloco }) : i + 1;
  };
  let texto = "";
  for (const b of content) {
    if (b.type !== "text") continue;
    const numeros = new Set<number>();
    for (const c of b.citations ?? []) {
      if (c.type !== "content_block_location") continue;
      const fonte = enviadas[c.document_index];
      if (fonte?.blocos[c.start_block_index]) numeros.add(numeroDe(fonte.id, c.start_block_index));
    }
    texto += comSelos(b.text, numeros);
  }
  const permitidos = new Set([...arquivos(slugs), ...linksDe(textoAnterior).map((l) => l.url)]);
  // Retirar uma coisa pode formar outra: repete até não mudar.
  for (let antes = ""; antes !== texto;) {
    antes = texto;
    texto = semHtml(texto.replace(/\[\[([^[\]\n]*)\]\](?!\()/g, (_, t: string) => t.split("|").at(-1)!))
      .replace(/!(?=\[(?!\d+\](?!\()))/g, "") // imagem vira link, que é conferido abaixo
      .replace(/ ?\[(\d+)\](?!\()/g, (m, n) => (+n >= 1 && +n <= anteriores.length ? m : ""));
    texto = conferirLinks(texto, () => false, permitidos);
  }
  // O título da página é do app. O mesmo número duas vezes seguidas fica uma só.
  const limpo = abrirSelos(texto).replace(/^# [^\n]*\n*/, "").replace(/[ \t]*\[\d+\](?!\()(?:[ \t]*\[\d+\](?!\())+/g, (grupo) =>
    (/^\s/.test(grupo) ? " " : "") + [...new Set(grupo.match(/\[\d+\]/g))].join(" "));
  return compactar(limpo, citacoes);
}

// O texto que o aluno salvou. Os links dele ficam, menos os que apontam para página que não existe.
export function conferirEdicao(texto: string, citacoes: CitacaoDaFonte[], slugs: string[]): ComCitacoes {
  const paginas = arquivos(slugs);
  const permitidos = new Set(linksDe(texto).map((l) => l.url).filter((url) => /^[a-z][\w+.-]*:/i.test(url) || !/\.md$/i.test(url) || paginas.includes(url)));
  // Número que não aponta para nada passaria a apontar para a próxima fonte citada. Ano entre colchetes fica.
  const semNumeroSolto = texto.replace(/\[(\d{1,3})\](?!\()/g, (m, n) => (+n >= 1 && +n <= citacoes.length ? m : "[sem fonte]"));
  return compactar(conferirLinks(semNumeroSolto, () => false, permitidos), citacoes);
}

// ---- Para a tela ----

const FALTA = /\[(?:sem fonte|a preencher)\]/gi;

// As frases, itens e linhas de tabela que ainda não têm fonte, sem a marcação do Markdown.
export function faltasDe(texto: string): string[] {
  const trechos: string[] = [];
  const plano = (n: Nodes): string => ("value" in n ? n.value : "children" in n ? n.children.map(plano).join(n.type === "tableRow" ? " · " : "") : "");
  const andar = (n: Nodes) => {
    if (n.type === "paragraph" || n.type === "heading" || n.type === "tableRow") trechos.push(plano(n));
    else if ("children" in n) n.children.forEach(andar);
  };
  andar(leitor.parse(texto));
  return trechos.flatMap((t) => (t.match(FALTA) ? frases(t).map(([i, f]) => t.slice(i, f)) : [])).filter((f) => f.match(FALTA))
    .map((f) => f.replace(FALTA, "").replace(/\s*\[\d+\]/g, "").replace(/\s+/g, " ").replace(/^[\s·]+|[\s·.:;,]+$/g, "") || "Trecho sem texto");
}

export type Trecho = { titulo: string; tipo: string; acesso: string; url: string | null; rotulo: string; antes: string; texto: string; depois: string };
const VIZINHO = 300; // letras de contexto

// O bloco que cada marcador [n] cita. null se a fonte não existe mais.
export const trechosCitados = (fontes: FonteBruta[], citacoes: CitacaoDaFonte[]): (Trecho | null)[] => citacoes.map(({ fonteId, bloco }) => {
  const f = fontes.find((x) => x.id === fonteId), b = f?.blocos[bloco];
  if (!f || !b) return null;
  const antes = f.blocos[bloco - 1]?.texto ?? "", depois = f.blocos[bloco + 1]?.texto ?? "";
  return {
    titulo: f.titulo, tipo: NOME_DO_TIPO[f.tipo], acesso: f.acesso, url: f.url, rotulo: b.rotulo, texto: b.texto,
    antes: antes.length > VIZINHO ? `…${antes.slice(-VIZINHO)}` : antes, depois: depois.length > VIZINHO ? `${depois.slice(0, VIZINHO)}…` : depois,
  };
});
