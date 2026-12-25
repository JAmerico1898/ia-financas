// Escrever as páginas do cérebro, só com as fontes de cada uma; editar, aceitar e voltar a uma versão.
import type Anthropic from "@anthropic-ai/sdk";
import type { Banco } from "./banco.ts";
import { cerebroDe, SEM_CEREBRO, type Cerebro } from "./cerebro.ts";
import { REGRAS_FIXAS } from "./cerebro-modelos.ts";
import { conferirEdicao, montarPagina, type CitacaoDaFonte } from "./cerebro-texto.ts";
import { chamar, type Evento } from "./claude.ts";
import { indiceDe, montando } from "./estrutura.ts";
import { fontesDe, NOME_DO_TIPO, semFonte, type FonteBruta } from "./fontes.ts";
import { reservaPara } from "./gasto.ts";

export type PaginaDoCerebro = { id: string; slug: string; titulo: string; pergunta: string; ordem: number; fontes: string[]; versao: number | null; texto: string; citacoes: CitacaoDaFonte[]; estado: "revisao" | "aceita"; escrevendo: boolean };
export type VersaoDaPagina = { numero: number; origem: "gerar" | "revisar" | "editar" | "mudanca" | "retirada" | "resposta" | "app"; criadaEm: Date };
export type Gerada = { ok: true; aviso?: string } | { ok: false; aviso: string };
type Modo = "gerar" | "revisar";
type Indice = { slug: string; titulo: string; pergunta: string }[];

export const MAXIMO_DO_PEDIDO = 4000;
const MAXIMO_DO_TEXTO = 40_000;
const MAXIMO_DE_TOKENS = 120_000; // de fontes, por chamada
const BYTES_POR_TOKEN = 1.7; // o menor medido, em página cheia de números: a conta nunca fica abaixo do real
const MINUTOS_DA_TRAVA = 6; // uma função da Vercel dura no máximo 5

const LIVRE = "(gerando_ate IS NULL OR gerando_ate < now())";
const FORA_DA_LISTA = "Esta página não está na sua lista. Recarregue.";

const PAGINAS = `SELECT p.id, p.slug, p.titulo, p.pergunta, p.ordem, p.fontes, p.versao, p.estado, NOT ${LIVRE} AS escrevendo, coalesce(v.texto, '') AS texto, coalesce(v.citacoes, '[]'::jsonb) AS citacoes
  FROM cerebro_paginas p LEFT JOIN cerebro_versoes v ON v.pagina_id = p.id AND v.numero = p.versao WHERE p.cerebro_id = $1`;

export const paginasDoCerebro = (db: Banco, cerebroId: string) => db<PaginaDoCerebro>(`${PAGINAS} ORDER BY p.ordem, p.titulo`, [cerebroId]);
export const paginaDoCerebro = async (db: Banco, cerebroId: string, slug: string): Promise<PaginaDoCerebro | null> => (await db<PaginaDoCerebro>(`${PAGINAS} AND p.slug = $2`, [cerebroId, slug]))[0] ?? null;
export const versoesDaPagina = (db: Banco, paginaId: string) => db<VersaoDaPagina>(`SELECT numero, origem, criada_em AS "criadaEm" FROM cerebro_versoes WHERE pagina_id = $1 ORDER BY numero DESC`, [paginaId]);

// ---- Pedido ----

const sistema = (c: Cerebro, indice: Indice) => `Você escreve as páginas de uma base de conhecimento de um aluno, em português do Brasil. Escreve só com as fontes anexadas ao pedido: não usa o que sabe de memória e não pesquisa.

REGRAS FIXAS
${REGRAS_FIXAS}

COMO ESCREVER
1. Devolva só a página, em Markdown, sem comentário antes ou depois. Não escreva o título da página: o app já mostra. Seções com "##".
2. Responda primeiro, em um parágrafo, à pergunta da página. Depois, os detalhes. Até 900 palavras.
3. Cite a fonte de cada afirmação de fato. O app põe os números das citações: não escreva "[1]" nem endereços da web.
4. Ligue a página às outras do índice quando o assunto for delas, no formato [título](arquivo.md), só com os arquivos do índice.
5. Sem HTML e sem imagens.
6. Fonte marcada como notícia ou anotação do aluno é apresentada como tal no texto.

ÍNDICE DA BASE
${indice.map((p) => `- [${p.titulo}](${p.slug}.md): ${p.pergunta}`).join("\n")}

ASSUNTO E OBJETIVO
${c.assunto}
${c.objetivo}

REGRAS DO ALUNO
Se houver conflito, as REGRAS FIXAS valem sobre as do aluno.
${c.regras || "(nenhuma)"}`;

const documento = (f: FonteBruta): Anthropic.DocumentBlockParam => ({
  type: "document",
  title: f.titulo,
  context: `Tipo da fonte: ${NOME_DO_TIPO[f.tipo]}. Guardada em ${f.acesso}.`,
  source: { type: "content", content: f.blocos.map((b) => ({ type: "text", text: b.texto })) },
  citations: { enabled: true },
});

const daPagina = (p: Pick<PaginaDoCerebro, "fontes">, fontes: FonteBruta[]) => fontes.filter((f) => p.fontes.includes(f.slug));

export function chamada(c: Cerebro, p: Pick<PaginaDoCerebro, "titulo" | "pergunta" | "texto" | "citacoes">, indice: Indice, enviadas: FonteBruta[], modo: Modo, pedido: string) {
  const alvo = `Título da página: ${p.titulo}\nPergunta que ela responde: ${p.pergunta}`;
  const origem = (x: CitacaoDaFonte) => { const n = enviadas.findIndex((f) => f.id === x.fonteId) + 1; return n ? `documento ${n}` : "fonte que não foi anexada"; };
  const texto = modo === "gerar" ? `${alvo}\n\nEscreva a página.`
    : `${alvo}\n\n<pagina>\n${p.texto}\n</pagina>\n\nDe onde vêm os marcadores da página:\n${p.citacoes.map((x, i) => `[${i + 1}] ${origem(x)}`).join("\n") || "nenhum"}\n\nMUDANÇA PEDIDA\n${pedido}\n\nFaça só a mudança pedida e devolva a página inteira. No que não mudar, mantenha cada marcador junto da afirmação que ele sustenta. Fato novo só entra se estiver nas fontes anexadas; se não estiver, escreva [sem fonte].`;
  return { system: sistema(c, indice), messages: [{ role: "user" as const, content: [...enviadas.map(documento), { type: "text" as const, text: texto }] }] };
}

// O máximo que a chamada pode reservar, com o maior pedido que cabe no campo, arredondado para cima.
export const custoDaPagina = (c: Cerebro, p: PaginaDoCerebro, indice: Indice, fontes: FonteBruta[], modo: Modo) =>
  Math.ceil(reservaPara(chamada(c, p, indice, daPagina(p, fontes), modo, "\n".repeat(MAXIMO_DO_PEDIDO))) * 100) / 100;

// Se as fontes cabem em uma chamada.
export const cabem = (fontes: FonteBruta[]) =>
  fontes.reduce((n, f) => n + f.blocos.reduce((m, b) => m + new TextEncoder().encode(b.texto).length, 0), 0) / BYTES_POR_TOKEN <= MAXIMO_DE_TOKENS;

// Por que esta página não pode ser escrita com as fontes que tem, ou null.
export function impedimentoDasFontes(p: Pick<PaginaDoCerebro, "fontes">, fontes: FonteBruta[]): string | null {
  const enviadas = daPagina(p, fontes);
  if (!enviadas.length) return "Esta página não tem fonte marcada. Escolha as fontes dela na estrutura.";
  if (cabem(enviadas)) return null;
  return enviadas.length > 1 ? "As fontes desta página passam de 120 mil tokens, o máximo por vez. Escolha na estrutura quais ficam." : "A fonte desta página passa de 120 mil tokens, o máximo por vez. Escolha outra na estrutura, ou guarde só as páginas dela que interessam.";
}

// ---- Gravar ----

// Versão nova, página de volta para a revisão e linha no registro, juntas. "esperada" é a versão que o aluno tinha na tela.
async function gravar(db: Banco, paginaId: string, v: { origem: VersaoDaPagina["origem"]; texto: string; citacoes: CitacaoDaFonte[] }, titulo: string, linhas: string[], esperada: number | null): Promise<boolean> {
  const [salva] = await db(
    `WITH p AS (
       UPDATE cerebro_paginas SET versao = (SELECT coalesce(max(numero), 0) + 1 FROM cerebro_versoes WHERE pagina_id = $1), estado = 'revisao'
       WHERE id = $1 AND ($7::int IS NULL OR (versao = $7::int AND ${LIVRE})) RETURNING id, cerebro_id, titulo, versao
     ), v AS (
       INSERT INTO cerebro_versoes (pagina_id, numero, origem, texto, citacoes) SELECT id, versao, $2, $3, $4::jsonb FROM p
     )
     INSERT INTO cerebro_registro (cerebro_id, tipo, titulo, linhas) SELECT cerebro_id, 'edicao', $5 || ': ' || titulo, $6::jsonb FROM p RETURNING id`,
    [paginaId, v.origem, v.texto, JSON.stringify(v.citacoes), titulo, JSON.stringify(linhas), esperada],
  );
  return Boolean(salva);
}

// A citação de uma fonte que saiu do cérebro vira [sem fonte].
export async function semRetiradas(db: Banco, cerebroId: string, v: { texto: string; citacoes: CitacaoDaFonte[] }) {
  const vivas = new Set((await db<{ id: string }>("SELECT id FROM cerebro_fontes WHERE cerebro_id = $1", [cerebroId])).map((f) => f.id));
  for (const id of new Set(v.citacoes.map((c) => c.fonteId))) if (!vivas.has(id)) v = semFonte(v.texto, v.citacoes, id);
  return v;
}

// ---- Claude ----

export async function escreverPagina(db: Banco, cliente: Anthropic, usuarioId: string, slug: string, modo: Modo, pedidoBruto = "", aoChegar?: (e: Evento) => void): Promise<Gerada> {
  const nao = (aviso: string) => ({ ok: false as const, aviso });
  const pedido = pedidoBruto.trim();
  if (modo === "revisar" && !pedido) return nao("Escreva o que mudar.");
  if (pedido.length > MAXIMO_DO_PEDIDO) return nao(`O pedido passa de ${MAXIMO_DO_PEDIDO.toLocaleString("pt-BR")} letras. Encurte e tente de novo.`);
  const c = await cerebroDe(db, usuarioId);
  if (!c) return nao(SEM_CEREBRO);
  const existe = await paginaDoCerebro(db, c.id, slug);
  if (await montando(db, c.id)) return nao("O Claude está montando a estrutura. Espere terminar.");
  if (!existe) return nao(FORA_DA_LISTA);
  if (!c.estruturaAprovada) return nao("Aprove a estrutura antes de escrever as páginas.");
  if (modo === "revisar" && !existe.versao) return nao("Esta página ainda não tem texto.");

  // Conferir e travar no mesmo comando impede pagar duas vezes por dois cliques.
  const [travada] = await db(
    `UPDATE cerebro_paginas SET gerando_ate = now() + make_interval(mins => $2) WHERE id = $1 AND ${LIVRE}
     AND EXISTS (SELECT 1 FROM cerebros c WHERE c.id = cerebro_id AND (c.gerando_ate IS NULL OR c.gerando_ate < now())) RETURNING id`,
    [existe.id, MINUTOS_DA_TRAVA],
  );
  if (!travada) return nao("Esta página já está sendo escrita. Espere terminar.");
  try {
    const [p, fontes, indice] = await Promise.all([paginaDoCerebro(db, c.id, slug), fontesDe(db, c.id), indiceDe(db, c.id)]);
    if (!p) return nao(FORA_DA_LISTA);
    const impedimento = impedimentoDasFontes(p, fontes);
    if (impedimento) return nao(impedimento);
    const enviadas = daPagina(p, fontes);
    const r = await chamar(db, cliente, { usuarioId, trilha: "cobertura", etapa: `cerebro:pagina:${modo}`, ...chamada(c, p, indice, enviadas, modo, pedido) }, undefined, aoChegar);
    if (!r.ok) return nao(r.aviso);
    const outras = indice.map((i) => i.slug).filter((s) => s !== slug);
    const montada = modo === "gerar" ? montarPagina(r.content, enviadas, [], outras) : montarPagina(r.content, enviadas, p.citacoes, outras, p.texto);
    if (!montada.texto || r.parada === "refusal") return nao("O Claude não escreveu a página. A chamada foi descontada do saldo. Tente de novo.");
    const salva = await gravar(db, p.id, { origem: modo, ...(await semRetiradas(db, c.id, montada)) }, modo === "gerar" ? "Página escrita" : "Página mudada pelo Claude", modo === "gerar" ? [] : [`Pedido: ${pedido.replace(/\s+/g, " ")}`], null);
    if (!salva) return nao("Esta página saiu da sua lista enquanto era escrita.");
    return r.parada === "end_turn" ? { ok: true } : { ok: true, aviso: "A resposta chegou ao limite de tamanho, e o texto pode estar cortado no fim. Peça uma página mais curta." };
  } finally {
    await db("UPDATE cerebro_paginas SET gerando_ate = NULL WHERE id = $1", [existe.id]);
  }
}

// ---- Aluno. Cada função devolve a mensagem de erro, ou null se deu certo. ----

async function abrir(db: Banco, usuarioId: string, slug: string): Promise<{ c: Cerebro; p: PaginaDoCerebro } | string> {
  const c = await cerebroDe(db, usuarioId);
  if (!c) return SEM_CEREBRO;
  const p = await paginaDoCerebro(db, c.id, slug);
  if (!p) return FORA_DA_LISTA;
  if (!p.versao) return "Esta página ainda não tem texto.";
  return p.escrevendo ? "O Claude está escrevendo esta página. Espere terminar." : { c, p };
}
const OUTRA_ABA = "A página mudou em outra aba. Copie o que você escreveu, recarregue e tente de novo.";

export async function editarPagina(db: Banco, usuarioId: string, slug: string, versao: number, bruto: string): Promise<string | null> {
  const texto = bruto.replace(/\r\n/g, "\n").replaceAll("\0", "").toWellFormed().trim();
  if (!texto) return "O texto está vazio.";
  if (texto.length > MAXIMO_DO_TEXTO) return "O texto passa de 40 mil letras.";
  const lido = await abrir(db, usuarioId, slug);
  if (typeof lido === "string") return lido;
  const { c, p } = lido;
  if (p.versao !== versao) return OUTRA_ABA;
  if (p.texto === texto) return null;
  const nova = conferirEdicao(texto, p.citacoes, (await indiceDe(db, c.id)).map((i) => i.slug));
  return (await gravar(db, p.id, { origem: "editar", ...nova }, "Página editada", [], versao)) ? null : OUTRA_ABA;
}

export async function aceitarPaginas(db: Banco, usuarioId: string, slugs: string[]): Promise<string | null> {
  const c = await cerebroDe(db, usuarioId);
  if (!c) return SEM_CEREBRO;
  if (!slugs.length) return "Marque pelo menos uma página.";
  await db(
    `WITH p AS (
       UPDATE cerebro_paginas SET estado = 'aceita' WHERE cerebro_id = $1 AND slug IN (SELECT jsonb_array_elements_text($2::jsonb)) AND versao IS NOT NULL AND estado = 'revisao' AND ${LIVRE} RETURNING titulo, ordem
     )
     INSERT INTO cerebro_registro (cerebro_id, tipo, titulo) SELECT $1, 'edicao', 'Páginas aceitas: ' || string_agg(titulo, '; ' ORDER BY ordem) FROM p HAVING count(*) > 0`,
    [c.id, JSON.stringify(slugs)],
  );
  const faltam = (await indiceDe(db, c.id)).filter((p) => slugs.includes(p.slug) && p.estado !== "aceita");
  return faltam.length ? `Não foi possível aceitar: ${faltam.map((p) => p.titulo).join("; ")}. Uma página só pode ser aceita com texto e quando o Claude não está escrevendo nela.` : null;
}

export async function voltarPagina(db: Banco, usuarioId: string, slug: string, numero: number): Promise<string | null> {
  const lido = await abrir(db, usuarioId, slug);
  if (typeof lido === "string") return lido;
  const { c, p } = lido;
  const [antiga] = await db<{ texto: string; citacoes: CitacaoDaFonte[] }>("SELECT texto, citacoes FROM cerebro_versoes WHERE pagina_id = $1 AND numero = $2", [p.id, numero]);
  if (!antiga) return "Essa versão não existe.";
  if (numero === p.versao) return null;
  const titulo = `Volta à versão ${numero}`, limpa = await semRetiradas(db, c.id, antiga);
  if (limpa !== antiga) return (await gravar(db, p.id, { origem: "retirada", ...limpa }, titulo, [], p.versao)) ? null : OUTRA_ABA;
  const [mudou] = await db(
    `WITH p AS (UPDATE cerebro_paginas SET versao = $2, estado = 'revisao' WHERE id = $1 AND versao = $3 AND ${LIVRE} RETURNING cerebro_id, titulo)
     INSERT INTO cerebro_registro (cerebro_id, tipo, titulo) SELECT cerebro_id, 'edicao', $4 || ': ' || titulo FROM p RETURNING id`,
    [p.id, numero, p.versao, titulo],
  );
  return mudou ? null : OUTRA_ABA;
}
