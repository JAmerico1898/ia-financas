import type { Banco } from "./banco.ts";
import type { Cobertura } from "./cobertura.ts";
import { observacoesDe, tabelaEmMarkdown } from "./numeros.ts";
import { paginasDe } from "./paginas.ts";
import type { Fonte } from "./texto.ts";
import type { Parte } from "./word.ts";

type ComFontes = { texto: string; fontes: Fonte[] };
type Escrita = ComFontes & { chave: string; estado: "revisao" | "aprovada"; conclusao: string };
export type Material = { textos: string[]; fontes: Fonte[] };
export type Conclusao = { titulo: string; conclusao: string };

export const SEM_CONCLUSAO = "Você ainda não escreveu suas conclusões.";
const MARCA = "(não revisado)";
const MARCADOR = / ?\[(\d+)\](?!\()/g;
export const ehDossie = (chave: string) => chave.startsWith("dossie-");

// As páginas da wiki que já têm texto, na ordem do índice.
async function escritas(db: Banco, usuarioId: string, c: Cobertura) {
  const linhas = await db<Escrita>(
    `SELECT p.chave, p.estado, p.conclusao, v.texto, v.fontes FROM paginas p JOIN versoes v ON (v.usuario_id, v.setor, v.chave, v.numero) = (p.usuario_id, p.setor, p.chave, p.versao)
     WHERE p.usuario_id = $1 AND p.setor = $2`,
    [usuarioId, c.setor.id],
  );
  return paginasDe(c).flatMap(({ chave, titulo }) => linhas.filter((l) => l.chave === chave).map((l) => ({ ...l, titulo })));
}

// Para o dossiê valem as páginas do setor e a ficha da própria empresa.
const interessa = (dossie: string) => (p: { chave: string }) => !p.chave.startsWith("empresa-") || p.chave === dossie.replace("dossie-", "empresa-");

export function juntar(paginas: ComFontes[]): Material {
  const fontes: Fonte[] = [];
  const textos = paginas.map((p) => p.texto.replace(MARCADOR, (m, n) => {
    const f = p.fontes[+n - 1];
    if (!f) return "";
    let i = fontes.findIndex((x) => x.url === f.url);
    if (i < 0) i = fontes.push(f) - 1;
    return m.replace(n, String(i + 1));
  }));
  return { textos, fontes };
}

// Numera as fontes pela ordem em que aparecem e descarta as não citadas.
export function compactar(texto: string, fontes: Fonte[]): ComFontes {
  const { textos, fontes: usadas } = juntar([{ texto, fontes }]);
  return { texto: textos[0], fontes: usadas };
}

// A seção fica sem a marca só se tudo o que cita está nas páginas aprovadas: a fonte, o trecho e o número. Não depende do Claude.
export function marcarNaoRevisado(texto: string, fontes: Fonte[], aprovado: Material) {
  const conhecida = (n: number) => {
    const antes = aprovado.fontes.find((f) => f.url === fontes[n - 1]?.url);
    return !!antes && fontes[n - 1].trechos.every((t) => antes.trechos.includes(t));
  };
  const numeros = (t: string) => t.match(/\d+(?:[.,]\d+)*/g) ?? [];
  const aprovados = new Set(aprovado.textos.flatMap((t) => numeros(t.replace(MARCADOR, ""))));
  const nova = (secao: string) => [...secao.matchAll(/([^\n[\]]*)((?: ?\[\d+\](?!\())+)/g)].some(([, frase, marcas]) =>
    [...marcas.matchAll(/\d+/g)].some((m) => !conhecida(+m[0])) || numeros(frase).some((n) => !aprovados.has(n)));
  return texto.split(/^(?=## )/m).map((s) => {
    if (!s.startsWith("## ")) return s;
    const titulo = s.split("\n", 1)[0];
    return titulo.includes(MARCA) || (aprovado.textos.length && !nova(s)) ? s : `${titulo.trimEnd()} ${MARCA}${s.slice(titulo.length)}`;
  }).join("");
}

export async function materialDo(db: Banco, usuarioId: string, c: Cobertura, chave: string): Promise<Material | null> {
  if (!ehDossie(chave)) return null;
  return juntar((await escritas(db, usuarioId, c)).filter((p) => p.estado === "aprovada").filter(interessa(chave)));
}

export async function conclusoesDe(db: Banco, usuarioId: string, c: Cobertura, chave: string): Promise<Conclusao[]> {
  return (await escritas(db, usuarioId, c)).filter((p) => p.conclusao).filter(interessa(chave)).map(({ titulo, conclusao }) => ({ titulo, conclusao }));
}

// ---- Para o Word ----

export type Documento = { partes: Parte[]; fontes: Fonte[] };

export function dossieEmPartes({ texto, fontes }: ComFontes, conclusoes: Conclusao[]): Documento {
  const corte = /^# .*\n*/.exec(texto)?.[0] ?? "";
  const lista = conclusoes.map((c) => `**${c.titulo}:** ${c.conclusao}`).join("\n\n") || SEM_CONCLUSAO;
  return {
    partes: [
      ...(corte ? [{ texto: corte.trim(), conferir: false }] : []),
      { texto: `## Conclusões do aluno\n\n${lista}`, conferir: false },
      { texto: texto.slice(corte.length), conferir: true },
    ],
    fontes,
  };
}

export async function wikiEmPartes(db: Banco, usuarioId: string, c: Cobertura, so?: string): Promise<Documento | null> {
  const paginas = (await escritas(db, usuarioId, c)).filter((p) => !so || p.chave === so);
  if (!paginas.length) return null;
  const { textos, fontes } = juntar(paginas);
  const observacoes = observacoesDe(c.empresas).map((o) => `- ${o}`).join("\n");
  return {
    partes: [
      ...paginas.flatMap((p, i): Parte[] => [
        { texto: `# ${p.titulo}${p.estado === "aprovada" ? "" : " (em revisão)"}`, conferir: false, novaPagina: i > 0 },
        { texto: textos[i].replace(/^# .*\n*/, ""), conferir: true },
        ...(p.conclusao ? [{ texto: `## Minha conclusão\n\n${p.conclusao}`, conferir: false }] : []),
      ]),
      ...(so ? [] : [{ texto: `# Números\n\nDemonstrações anuais de 2025 entregues à CVM, em R$ milhões, critério contábil.\n\n${tabelaEmMarkdown(c.empresas)}\n\n${observacoes}`, conferir: false, novaPagina: true }]),
    ],
    fontes,
  };
}

