// O formato do SKILL.md: cabeçalho com name e description, e o texto em Markdown.
import type { Heading, Nodes, RootContent } from "mdast";
import { simples } from "./formato.ts";
import { leitor } from "./texto.ts";

type Cabecalho = { nome: string; descricao: string; outros: string[]; corpo: string };

const NOME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RESERVADO = /claude|anthropic/;
const PROGRAMA = /^ {0,3}(?:```|~~~)\s*(?:python|py|bash|sh|shell|zsh|powershell|ps1|javascript|js|typescript|ts|ruby|perl|php|r|sql|vba)\b/im;

// Texto simples, entre aspas ou em bloco (> e |): o bastante para um cabeçalho de duas chaves.
function valor(linhas: string[]) {
  if (/^[>|][+-]?\d?[+-]?$/.test(linhas[0])) linhas = linhas.slice(1);
  const v = linhas.join(" ").replace(/\s+/g, " ").trim();
  if (/^".*"$/.test(v)) try { return String(JSON.parse(v)); } catch { return v.slice(1, -1); }
  return /^'.*'$/.test(v) ? v.slice(1, -1).replaceAll("''", "'") : v;
}

export function lerCabecalho(texto: string): Cabecalho | null {
  const m = texto.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!m) return null;
  const chaves: Record<string, string[]> = {};
  let atual: string[] = [];
  for (const linha of m[1].split("\n")) {
    const chave = linha.match(/^([A-Za-z][\w-]*):(?:\s+(.*))?$/);
    if (chave) atual = chaves[chave[1]] = [(chave[2] ?? "").trim()];
    else atual.push(linha.trim());
  }
  const { name = [""], description = [""], ...outros } = chaves;
  return { nome: valor(name), descricao: valor(description), outros: Object.keys(outros), corpo: texto.slice(m[0].length) };
}

// Entre aspas sempre que um leitor de YAML puder entender outra coisa, como em "ficha: receita".
const escrito = (v: string) => (/^\p{L}/u.test(v) && !/:(?:\s|$)|\s#/.test(v) && !/^(?:true|false|null|yes|no|on|off|y|n)$/i.test(v) ? v : JSON.stringify(v));

// Tira o que o Claude põe em volta do arquivo e regrava o cabeçalho em uma forma que o Claude aceite na instalação.
export function arrumar(bruto: string): string {
  let texto = bruto.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  const inicio = texto.search(/^---\n(?=name:|description:)/m);
  if (inicio > 0) {
    const cercado = /(?:^|\n)(?:```|~~~)\w*\n$/.test(texto.slice(0, inicio));
    texto = texto.slice(inicio);
    if (cercado) texto = texto.replace(/\n(?:```|~~~)[^`~]*$/, "").trim();
  }
  const c = lerCabecalho(texto);
  if (!c || c.outros.length) return texto;
  return `---\nname: ${escrito(c.nome)}\ndescription: ${escrito(c.descricao)}\n---\n\n${c.corpo.trim()}`.trim();
}

const plano = (n: Nodes): string => ("value" in n ? (n.type === "html" ? "" : n.value) : "children" in n ? n.children.map(plano).join(n.type === "listItem" || n.type === "list" ? " " : "") : "");

// Os blocos da seção: do título até o próximo título do mesmo nível ou acima.
function secao(corpo: string, ehTitulo: (titulo: string, nivel: number) => boolean): { blocos: RootContent[]; fim: number } | null {
  const nos = leitor.parse(corpo).children;
  const i = nos.findIndex((n) => n.type === "heading" && ehTitulo(simples(plano(n)), n.depth));
  if (i < 0) return null;
  const nivel = (nos[i] as Heading).depth;
  const f = nos.findIndex((n, j) => j > i && n.type === "heading" && n.depth <= nivel);
  return { blocos: nos.slice(i + 1, f < 0 ? undefined : f), fim: f < 0 ? corpo.length : nos[f].position!.start.offset! };
}

export function itensDaConferencia(texto: string): string[] {
  const s = secao(lerCabecalho(texto)?.corpo ?? texto, (t, nivel) => nivel > 1 && t.includes("conferencia"));
  return (s?.blocos ?? []).flatMap((b) => (b.type === "list" ? b.children.map((i) => plano(i).replace(/\s+/g, " ").trim()) : [])).filter(Boolean);
}

export function problemasDa(texto: string): string[] {
  const c = lerCabecalho(texto);
  if (!c) return ["Falta o cabeçalho: a primeira linha é ---, depois vêm name e description, e outra linha com ---."];
  return [
    c.outros.length && `O cabeçalho só pode ter name e description. Retire: ${c.outros.join(", ")}.`,
    (!NOME.test(c.nome) || c.nome.length > 64) && "O nome (name) deve ter até 64 caracteres, só com letras minúsculas sem acento, números e hífens entre eles.",
    RESERVADO.test(c.nome) && "O nome (name) não pode conter “claude” nem “anthropic”.",
    !c.descricao && "Falta a descrição (description): o que a skill faz e quando usar.",
    c.descricao.length > 1024 && "A descrição (description) deve ter até 1.024 caracteres.",
    /[<>]/.test(c.descricao) && "A descrição (description) não pode ter os sinais < e >.",
    !itensDaConferencia(texto).length && "Falta a seção “Conferência obrigatória”, com uma lista de itens.",
    PROGRAMA.test(c.corpo) && "A skill é só de texto. Retire o script do arquivo.",
  ].filter((p) => typeof p === "string");
}

export function comConclusao(texto: string, conclusao: string): string {
  const linha = `**Quando não confiar nesta skill:** ${conclusao}`;
  const corpo = lerCabecalho(texto)?.corpo ?? texto;
  const s = secao(corpo, (t) => t.includes("nao faz"));
  if (!s) return `${texto.trimEnd()}\n\n## O que esta skill não faz\n\n${linha}`;
  const corte = texto.length - corpo.length + s.fim;
  return `${texto.slice(0, corte).trimEnd()}\n\n${linha}\n\n${texto.slice(corte)}`.trimEnd();
}
