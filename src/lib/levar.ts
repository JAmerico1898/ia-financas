// A pasta que o aluno leva para o Claude Code, e a wiki em Word. Nada aqui chama o Claude.
import { strToU8, zipSync } from "fflate";
import type { Banco } from "./banco.ts";
import { cerebroDe, registroDe, type Cerebro, type Entrada, type TipoDeRegistro } from "./cerebro.ts";
import type { CitacaoDaFonte } from "./cerebro-texto.ts";
import type { Documento } from "./dossie.ts";
import { paginasDoCerebro, type PaginaDoCerebro } from "./escrita.ts";
import { fontesDe, NOME_DO_TIPO, type FonteBruta } from "./fontes.ts";
import { COMECE_AQUI, instrucoes, SKILLS } from "./levar-textos.ts";
import { conferirLinks, linksDe, type Fonte } from "./texto.ts";

const MARCADOR = /\[(\d+)\](?!\()/g;
const NAO_REVISADA = "não revisada";
const NOME_DO_REGISTRO: Record<TipoDeRegistro, string> = { criacao: "criação", fonte: "fonte", pergunta: "pergunta", revisao: "revisão", edicao: "edição", regras: "regras" };

const escapar = (t: string) => t.replace(/[\\`*_[\]<>]/g, "\\$&");
// No CLAUDE.md, "@caminho" faz o Claude Code abrir o arquivo. O espaço impede; e-mail fica como está.
const semImportar = (t: string) => t.replace(/(?<!\w)@(?=\S)/g, "@ ");
const emUmaLinha = (t: string) => t.replace(/\s+/g, " ").trim();

// ---- Páginas ----

// Tira o link para página sem texto, que não vira arquivo, e para qualquer outro arquivo que não está na pasta.
function soLinksDaPasta(texto: string, escritas: PaginaDoCerebro[]): string {
  const nomes = new Set(escritas.map((p) => `${p.slug}.md`));
  return conferirLinks(texto, () => false, new Set(linksDe(texto).map((l) => l.url).filter((url) => /^(?:[a-z][\w+.-]*:|#)/i.test(url) || nomes.has(url.split("#")[0]))));
}

function paginaEmArquivo(p: PaginaDoCerebro, escritas: PaginaDoCerebro[], fontes: FonteBruta[]): string {
  const lugares = p.citacoes.map(({ fonteId, bloco }) => {
    const f = fontes.find((x) => x.id === fonteId), b = f?.blocos[bloco];
    return f && b ? { f, rotulo: b.rotulo, link: `../raw/${f.slug}.md#${encodeURIComponent(b.rotulo.replaceAll(" ", "-"))}` } : null;
  });
  const limpo = soLinksDaPasta(p.texto, escritas);
  const links = linksDe(limpo); // um link não cabe dentro de outro: ali fica só o número
  const texto = limpo.replace(MARCADOR, (m, n, posicao: number) => {
    if (+n < 1 || +n > lugares.length) return m;
    const lugar = lugares[+n - 1];
    if (!lugar) return "[sem fonte]";
    return links.some((l) => l.inicio! <= posicao && posicao < l.fim!) ? m : `[${m}](${lugar.link})`;
  });
  const lista = lugares.flatMap((l, i) => (l ? [`- [${i + 1}] [${escapar(l.f.titulo)}](${l.link}), ${l.rotulo}. ${NOME_DO_TIPO[l.f.tipo]}, acesso em ${l.f.acesso}.${l.f.url ? ` <${l.f.url}>` : ""}`] : []));
  return `# ${escapar(p.titulo)}\n\n**Estado:** ${p.estado === "aceita" ? "aceita" : NAO_REVISADA}\n\n**Pergunta:** ${escapar(p.pergunta)}\n\n${texto}\n${lista.length ? `\n## Fontes\n\n${lista.join("\n")}\n` : ""}`;
}

// ---- Os outros arquivos ----

// O texto vai como foi guardado: só entram o cabeçalho e o título de cada parte.
const fonteEmArquivo = (f: FonteBruta) => `---
titulo: ${JSON.stringify(f.titulo)}
endereco: ${JSON.stringify(f.url ?? "")}
tipo: ${JSON.stringify(NOME_DO_TIPO[f.tipo])}
acesso: ${JSON.stringify(f.acesso)}
cortada: ${f.cortada}
---

${f.blocos.map((b) => `## ${b.rotulo}\n\n${b.texto}`).join("\n\n")}`;

function indice(assunto: string, paginas: PaginaDoCerebro[], fontes: FonteBruta[]): string {
  const linhas = paginas.map((p) => (p.versao === null
    ? `- ${escapar(p.titulo)}: ${escapar(p.pergunta)} (ainda não escrita)`
    : `- [${escapar(p.titulo)}](wiki/${p.slug}.md): ${escapar(p.pergunta)} (${p.estado === "aceita" ? "aceita" : NAO_REVISADA})`));
  const daFonte = fontes.map((f) => `- [${escapar(f.titulo)}](raw/${f.slug}.md): ${NOME_DO_TIPO[f.tipo]}, acesso em ${f.acesso}${f.cortada ? " (texto cortado)" : ""}`);
  return `# Índice: ${escapar(assunto)}\n\n## Páginas\n\n${linhas.join("\n") || "Nenhuma página."}\n\n## Fontes\n\n${daFonte.join("\n") || "Nenhuma fonte."}\n`;
}

// O registro cita frases das páginas, e uma página pode sair depois: fica o nome, sem o link.
const semLinkDePagina = (t: string) => t.replace(/\[([^\]]*)\]\((?!https?:)[^)\s]+\.md(?:#[^)\s]*)?\)/g, "$1");

const registro = (entradas: Entrada[]) => `# Registro\n\n${entradas.map((e) => [
  `## [${e.criadaEm.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })}] ${NOME_DO_REGISTRO[e.tipo]} | ${emUmaLinha(e.titulo)}`,
  ...e.linhas.map((l) => `- ${semLinkDePagina(emUmaLinha(l))}`),
  ...(e.comentario.trim() ? [`- Comentário: ${emUmaLinha(e.comentario)}`] : []),
].join("\n")).join("\n\n")}\n`;

// ---- Pasta e ZIP ----

// Caminho dentro de meu-cerebro/ → conteúdo.
export async function pastaDe(db: Banco, cerebroId: string): Promise<Record<string, string>> {
  const [[c], paginas, fontes, entradas] = await Promise.all([
    db<Pick<Cerebro, "assunto" | "objetivo" | "regras" | "estruturaAprovada">>('SELECT assunto, objetivo, regras, estrutura_aprovada AS "estruturaAprovada" FROM cerebros WHERE id = $1', [cerebroId]),
    paginasDoCerebro(db, cerebroId), fontesDe(db, cerebroId), registroDe(db, cerebroId),
  ]);
  const escritas = paginas.filter((p) => p.versao !== null);
  // As regras são propostas pelo Claude a partir de texto da web: só viram instrução depois que o aluno aprova.
  return {
    "COMECE_AQUI.md": COMECE_AQUI,
    "CLAUDE.md": semImportar(instrucoes(c.assunto, c.objetivo, c.estruturaAprovada ? c.regras : "(ainda não aprovadas no app)")),
    "index.md": indice(c.assunto, paginas, fontes),
    "log.md": registro(entradas),
    ...Object.fromEntries(fontes.map((f) => [`raw/${f.slug}.md`, fonteEmArquivo(f)])),
    ...Object.fromEntries(escritas.map((p) => [`wiki/${p.slug}.md`, paginaEmArquivo(p, escritas, fontes)])),
    ...Object.fromEntries(Object.entries(SKILLS).map(([nome, texto]) => [`.claude/skills/${nome}/SKILL.md`, texto])),
  };
}

export async function zipDoCerebro(db: Banco, usuarioId: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const c = await cerebroDe(db, usuarioId);
  if (!c) return null;
  const arquivos = Object.entries(await pastaDe(db, c.id)).map(([caminho, texto]) => [`meu-cerebro/${caminho}`, strToU8(texto)]);
  const zip = zipSync(Object.fromEntries(arquivos)) as Uint8Array<ArrayBuffer>;
  await db("UPDATE cerebros SET baixado_em = now() WHERE id = $1", [c.id]);
  return zip;
}

// ---- Word ----

// As páginas escritas, na ordem da lista, com uma numeração só: cada número é um trecho de uma fonte.
export async function cerebroEmPartes(db: Banco, usuarioId: string): Promise<Documento | null> {
  const c = await cerebroDe(db, usuarioId);
  if (!c) return null;
  const [todas, brutas] = await Promise.all([paginasDoCerebro(db, c.id), fontesDe(db, c.id)]);
  const paginas = todas.filter((p) => p.versao !== null);
  if (!paginas.length) return null;
  const citadas: CitacaoDaFonte[] = [], fontes: Fonte[] = [];
  const numeroDe = ({ fonteId, bloco }: CitacaoDaFonte): number | null => {
    const i = citadas.findIndex((x) => x.fonteId === fonteId && x.bloco === bloco);
    if (i >= 0) return i + 1;
    const f = brutas.find((x) => x.id === fonteId), b = f?.blocos[bloco];
    if (!f || !b) return null;
    fontes.push({ url: f.url ?? "", titulo: `${f.titulo}, ${b.rotulo}`, trechos: [], acesso: f.acesso.split("-").reverse().join("/") });
    return citadas.push({ fonteId, bloco });
  };
  const partes = paginas.flatMap((p, i) => [
    { texto: `# ${escapar(p.titulo)}${p.estado === "aceita" ? "" : ` (${NAO_REVISADA})`}`, conferir: false, novaPagina: i > 0 },
    { texto: p.texto.replace(MARCADOR, (m, n) => { const x = p.citacoes[+n - 1]; if (!x) return m; const novo = numeroDe(x); return novo ? `[${novo}]` : "[sem fonte]"; }), conferir: true },
  ]);
  return { partes, fontes };
}
