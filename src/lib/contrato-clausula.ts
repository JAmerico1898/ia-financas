// O número da cláusula: existe na linha? Aparece no texto da página citada?
import type { PaginaDePdf } from "./citacoes.ts";

const UNIDADES = ["primeira", "segunda", "terceira", "quarta", "quinta", "sexta", "setima", "oitava", "nona"];
const DEZENAS = ["decima", "vigesima", "trigesima", "quadragesima", "quinquagesima", "sexagesima", "septuagesima", "octogesima", "nonagesima"];

const romano = (n: number) => ["", "x", "xx", "xxx", "xl", "l", "lx", "lxx", "lxxx", "xc"][Math.floor(n / 10)] + ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"][n % 10];
const ROMANOS = new Map(Array.from({ length: 99 }, (_, i) => [romano(i + 1), i + 1]));

// Sem acento nem maiúscula, com o mesmo tamanho: a posição achada vale no texto original.
const plano = (t: string) => t.replace(/\p{L}/gu, (l) => { const s = l.normalize("NFD")[0].toLowerCase(); return s.length === l.length ? s : l; });

function porExtenso(palavras: string): number | null {
  const [a, b] = palavras.split(/[\s-]+/);
  const dezena = DEZENAS.indexOf(a) + 1;
  if (dezena) return dezena * 10 + UNIDADES.indexOf(b) + 1;
  return UNIDADES.indexOf(a) + 1 || ROMANOS.get(a) || null;
}

// "Cláusula Quinta, § 2º" vira ["5"]; "Cláusula 5ª, item 5.2.1" vira ["5.2.1"]; "Lei 8.987" vira [].
export function numerosDaClausula(clausula: string): string[] {
  const t = plano(clausula)
    .replace(/\b(?:lei|decreto|resolucao|portaria|norma)\b[^,;]*(?:,\s*art[^,;]*)?/g, " ")
    .replace(/(?:§+|\b(?:paragrafo|inciso|alinea|anexo)s?\b)\s*[\w.º°]+/g, " ");
  const algarismos = t.match(/\d+(?:\.\d+)*/g) ?? [];
  const compostos = algarismos.filter((n) => n.includes("."));
  if (compostos.length) return [...new Set(compostos)];
  const palavras = [...t.matchAll(/clausula\s+([a-z]+(?:[\s-]+[a-z]+)?)/g)].flatMap((m) => porExtenso(m[1]) ?? []);
  return [...new Set([...palavras.map(String), ...algarismos.map((n) => String(Number(n)))])].filter((n) => n !== "0");
}

// Onde o número aparece como cláusula no texto da página; -1 se não aparece.
function posicaoDe(texto: string, numero: string): number {
  const t = plano(texto);
  if (numero.includes(".")) {
    const n = `${numero.replaceAll(".", "\\.")}(?!\\d|[.,]\\d)`;
    const noComeco = t.search(new RegExp(`^[^\\S\\n]*(?:(?:sub)?clausula\\s+|item\\s+)?${n}`, "m"));
    return noComeco >= 0 ? noComeco : t.search(new RegExp(`(?<![\\d.,])${n}`));
  }
  const n = Number(numero), dezena = DEZENAS[Math.floor(n / 10) - 1], unidade = UNIDADES[(n % 10) - 1];
  const extenso = n > 99 ? [] : dezena && unidade ? [`${dezena}[\\s-]+${unidade}`] : dezena ? [`${dezena}(?![\\s-]+(?:${UNIDADES.join("|")}))`] : [unidade];
  const formas = [`0*${n}`, ...extenso, ...(n > 99 ? [] : [romano(n)])].join("|");
  return t.search(new RegExp(`(?:(?:sub)?clausula|item|artigo|\\bart\\.?)\\s+(?:n[.º°o]*\\s*)?(?:${formas})[ao]?(?![a-z\\d]|[.,]\\d)|^[^\\S\\n]*0*${n}\\s*(?:[ªº°)–-]|\\.(?!\\d))`, "m"));
}

// ---- Cláusula em vigor: o título fica numa página, e as subcláusulas podem ocupar as seguintes ----

const ORDINAL = `(?:(?:${DEZENAS.join("|")})(?:[\\s-]+(?:${UNIDADES.join("|")}))?|${UNIDADES.join("|")})`;
const TITULO = new RegExp(`^[^\\S\\n]*(clausula)[^\\S\\n]+(${ORDINAL}|\\d+|[xvi]+)(?![a-z\\d.])[ªº°a]?([^\\S\\n]*(?:[-–—:]|$))?`, "gm");
const SUBTITULO = new RegExp(`^[^\\S\\n]*(?:(${ORDINAL})\\s+subclausula|subclausula\\s+(${ORDINAL}))[^\\S\\n]*[-–—:]`, "gm");
const valorDe = (n: string) => (/^\d+$/.test(n) ? Number(n) : porExtenso(n));

// Título é o que começa a linha em maiúsculas ou vem seguido de traço ou fim de linha: "Cláusula Quinta, prevista..." é só uma referência.
function titulosDe(texto: string): { numero: number; posicao: number }[] {
  return [...plano(texto).matchAll(TITULO)].flatMap((m) => {
    const inicio = m.index + m[0].indexOf(m[1]), numero = valorDe(m[2]);
    const maiusculas = /^\p{Lu}+$/u.test(texto.slice(inicio, inicio + m[1].length));
    return numero && (maiusculas || m[3] !== undefined) ? [{ numero, posicao: inicio }] : [];
  });
}

// O título que vale no começo da página: o último das páginas anteriores.
export function tituloAnterior(paginas: PaginaDePdf[], pagina: number): { numero: number; pagina: number } | null {
  for (const p of paginas.filter((x) => x.numero < pagina).sort((a, b) => b.numero - a.numero)) {
    const ultimo = titulosDe(p.texto).at(-1);
    if (ultimo) return { numero: ultimo.numero, pagina: p.numero };
  }
  return null;
}

// "Cláusula Sétima, Oitava e Nona Subcláusulas" vira a cláusula 7 e as subcláusulas 8 e 9.
function partesDa(clausula: string): { principais: number[]; subs: number[] } {
  const principais: number[] = [];
  const resto = plano(clausula).replace(new RegExp(`(?<![a-z])clausula\\s+(${ORDINAL}|\\d+|[xvi]+)(?![a-z\\d.])`, "g"), (_, n) => { principais.push(valorDe(n) ?? 0); return " | "; });
  // Só as subcláusulas da primeira cláusula citada.
  const daPrimeira = resto.split("|").find((t) => t.includes("subclausula")) ?? "";
  return { principais, subs: [...daPrimeira.matchAll(new RegExp(`(?<![a-z])${ORDINAL}(?![a-z])`, "g"))].flatMap((m) => porExtenso(m[0]) ?? []) };
}

// Os pedaços do texto que são da cláusula, dado o número que já valia no começo dele.
function regioesDe(texto: string, numero: number, vigente: number | null): [number, number][] {
  const titulos = [...(vigente ? [{ numero: vigente, posicao: 0 }] : []), ...titulosDe(texto)];
  return titulos.flatMap((t, i): [number, number][] => (t.numero === numero ? [[t.posicao, titulos[i + 1]?.posicao ?? texto.length]] : []));
}

function posicaoDaSub(texto: string, regioes: [number, number][], subs: number[]): number {
  const achadas = [...plano(texto).matchAll(SUBTITULO)].filter((m) => subs.includes(porExtenso(m[1] ?? m[2]) ?? 0) && regioes.some(([de, ate]) => m.index >= de && m.index < ate));
  return achadas[0]?.index ?? -1;
}

export function numerosAusentes(texto: string, clausula: string, vigente: number | null = null): string[] {
  const { principais, subs } = partesDa(clausula);
  const naPagina = (n: number) => {
    const regioes = regioesDe(texto, n, vigente);
    // Sem subcláusula citada, basta a cláusula estar em vigor na página.
    return regioes.length > 0 && (!subs.length || n !== principais[0] || posicaoDaSub(texto, regioes, subs) >= 0);
  };
  const subNaPagina = (n: number) => principais.length > 0 && !principais.includes(n) && posicaoDaSub(texto, regioesDe(texto, principais[0], vigente), [n]) >= 0;
  // A segunda cláusula citada na linha costuma estar em outra página: só a primeira precisa estar nesta.
  const outras = principais.slice(1).filter((n) => n !== principais[0]).map(String);
  return numerosDaClausula(clausula).filter((n) => !outras.includes(n) && posicaoDe(texto, n) < 0 && (n.includes(".") || !(naPagina(+n) || subNaPagina(+n))));
}

// A página em que a cláusula, ou a primeira subcláusula citada, começa. Só para cláusula com título; null se não achar.
export function paginaDaClausula(clausula: string, paginas: PaginaDePdf[]): number | null {
  const { principais: [numero], subs } = partesDa(clausula);
  if (!numero) return null;
  let vigente: number | null = null, titulo: number | null = null;
  for (const p of paginas) {
    const regioes = regioesDe(p.texto, numero, vigente), titulos = titulosDe(p.texto);
    if (posicaoDaSub(p.texto, regioes, subs) >= 0) return p.numero;
    // O sumário também traz o título: vale o último.
    if (titulos.some((t) => t.numero === numero)) titulo = p.numero;
    vigente = titulos.at(-1)?.numero ?? vigente;
  }
  return subs.length ? null : titulo;
}

const LETRAS_DO_TRECHO = 1500;

// O original para o aluno comparar: a partir da subcláusula ou da cláusula citada, ou do começo da página se nenhuma foi achada.
export function trechoDe(texto: string, clausula: string, vigente: number | null = null): string {
  const { principais, subs } = partesDa(clausula);
  const daSub = principais.length && subs.length ? posicaoDaSub(texto, regioesDe(texto, principais[0], vigente), subs) : -1;
  const posicao = daSub >= 0 ? daSub : numerosDaClausula(clausula).map((n) => posicaoDe(texto, n)).filter((p) => p >= 0).at(-1) ?? 0;
  const resto = texto.slice(posicao).trim();
  return resto.length > LETRAS_DO_TRECHO ? `${resto.slice(0, LETRAS_DO_TRECHO).replace(/\s+\S*$/, "")} […]` : resto;
}
