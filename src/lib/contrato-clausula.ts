// O número da cláusula: existe na linha? Aparece no texto da página citada?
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

export const numerosAusentes = (texto: string, clausula: string) => numerosDaClausula(clausula).filter((n) => posicaoDe(texto, n) < 0);

const LETRAS_DO_TRECHO = 1500;

// O original para o aluno comparar: a partir da cláusula citada, ou do começo da página se ela não foi achada.
export function trechoDe(texto: string, clausula: string): string {
  const posicao = numerosDaClausula(clausula).map((n) => posicaoDe(texto, n)).filter((p) => p >= 0).at(-1) ?? 0;
  const resto = texto.slice(posicao).trim();
  return resto.length > LETRAS_DO_TRECHO ? `${resto.slice(0, LETRAS_DO_TRECHO).replace(/\s+\S*$/, "")} […]` : resto;
}
