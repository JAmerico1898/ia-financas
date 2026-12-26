import type { Banco } from "./banco.ts";
import { cerebroDe, registroDe } from "./cerebro.ts";
import type { Cobertura } from "./cobertura.ts";
import { COM_RECEITA } from "./empresas.ts";
import { paginasDoCerebro, type PaginaDoCerebro } from "./escrita.ts";
import { fontesDe, type FonteBruta } from "./fontes.ts";
import { simples } from "./formato.ts";
import { conferirLinks, linksDe, type Fonte } from "./texto.ts";
import type { Parte } from "./word.ts";

type ComFontes = { texto: string; fontes: Fonte[] };
export type Material = { textos: string[]; fontes: Fonte[] };
export type Comentario = { titulo: string; comentario: string };

const MARCA = "(não revisado)";
const MARCADOR = / ?\[(\d+)\](?!\()/g;
export const ehDossie = (chave: string) => chave.startsWith("dossie-");

// A página do cérebro no formato do dossiê e da skill: uma fonte por documento, com os trechos citados, e a tabela da CVM como [CVM].
export function paginaComFontes({ texto, citacoes }: Pick<PaginaDoCerebro, "texto" | "citacoes">, guardadas: FonteBruta[]): ComFontes {
  const usadas: string[] = [], fontes: Fonte[] = [];
  const marcado = texto.replace(MARCADOR, (m, n) => {
    const c = citacoes[+n - 1], f = guardadas.find((x) => x.id === c?.fonteId), b = f?.blocos[c?.bloco];
    if (!f || !b) return m.replace(/\[.*\]/, "[sem fonte]");
    if (f.tipo === "cvm") return m.replace(/\[.*\]/, "[CVM]");
    let i = usadas.indexOf(f.id);
    if (i < 0) {
      i = usadas.push(f.id) - 1;
      // Sem endereço, o nome do arquivo separa duas fontes de mesmo título.
      fontes.push({ url: f.url ?? "", titulo: f.url ? f.titulo : `${f.titulo} (raw/${f.slug}.md)`, trechos: [], acesso: f.acesso.split("-").reverse().join("/") });
    }
    if (!fontes[i].trechos.includes(b.texto)) fontes[i].trechos.push(b.texto);
    return m.replace(n, String(i + 1));
  }).replace(/\[CVM\](?: ?\[CVM\])+/g, "[CVM]");
  // Link para outra página do cérebro não abre fora dele.
  return { texto: conferirLinks(marcado, () => false, new Set(linksDe(marcado).map((l) => l.url).filter((url) => /^https?:/i.test(url)))), fontes };
}

const mesmaFonte = (a: Fonte, b?: Fonte) => !!b && a.url === b.url && (a.url !== "" || a.titulo === b.titulo);

export function juntar(paginas: ComFontes[]): Material {
  const fontes: Fonte[] = [];
  const textos = paginas.map((p) => p.texto.replace(MARCADOR, (m, n) => {
    const f = p.fontes[+n - 1];
    if (!f) return "";
    let i = fontes.findIndex((x) => mesmaFonte(x, f));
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
    const antes = aprovado.fontes.find((f) => mesmaFonte(f, fontes[n - 1]));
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

// As páginas aceitas do cérebro de cobertura: todas, menos as fichas de outras empresas. Sem cérebro, nenhuma.
export async function materialDo(db: Banco, usuarioId: string, c: Cobertura, chave: string): Promise<Material | null> {
  if (!ehDossie(chave)) return null;
  const cerebro = await cerebroDe(db, usuarioId);
  if (cerebro?.modelo !== "cobertura") return juntar([]);
  const [paginas, fontes] = await Promise.all([paginasDoCerebro(db, cerebro.id), fontesDe(db, cerebro.id)]);
  const propria = c.empresas.find((e) => chave === `dossie-${e.codigo}`)?.nome ?? "";
  const deOutra = (titulo: string) => simples(titulo) !== simples(propria) && COM_RECEITA.some((e) => simples(e.nome) === simples(titulo));
  return juntar(paginas.filter((p) => p.versao !== null && p.estado === "aceita" && !deOutra(p.titulo)).map((p) => paginaComFontes(p, fontes)));
}

// O que o aluno escreveu ao decidir as mudanças do cérebro de cobertura.
export async function comentariosDe(db: Banco, usuarioId: string): Promise<Comentario[]> {
  const cerebro = await cerebroDe(db, usuarioId);
  if (cerebro?.modelo !== "cobertura") return [];
  return (await registroDe(db, cerebro.id)).filter((e) => e.comentario.trim()).map(({ titulo, comentario }) => ({ titulo, comentario }));
}

// ---- Para o Word ----

export type Documento = { partes: Parte[]; fontes: Fonte[] };

export function dossieEmPartes({ texto, fontes }: ComFontes, comentarios: Comentario[]): Documento {
  const corte = /^# .*\n*/.exec(texto)?.[0] ?? "";
  const lista = comentarios.map((c) => `**${c.titulo}:** ${c.comentario}`).join("\n\n");
  return {
    partes: [
      ...(corte ? [{ texto: corte.trim(), conferir: false }] : []),
      ...(lista ? [{ texto: `## Comentários do aluno\n\n${lista}`, conferir: false }] : []),
      { texto: texto.slice(corte.length), conferir: true },
    ],
    fontes,
  };
}
