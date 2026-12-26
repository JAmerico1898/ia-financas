// A lista de páginas e as regras do cérebro: o Claude propõe, o aluno edita e aprova.
import type Anthropic from "@anthropic-ai/sdk";
import type { Banco } from "./banco.ts";
import { cerebroDe, FONTES_PARA_COMECAR, MAXIMO_DAS_REGRAS, SEM_CEREBRO, type Cerebro } from "./cerebro.ts";
import { MODELOS, REGRAS_FIXAS } from "./cerebro-modelos.ts";
import { chamar } from "./claude.ts";
import { coberturaDe } from "./cobertura.ts";
import { fontesDe, listaDeFontes, NOME_DO_TIPO, parteDoMaximo, slugLivre, type FonteDaLista } from "./fontes.ts";
import { fonteDaCvm, mesmosBlocos } from "./guardar-na-wiki.ts";
import { simples } from "./formato.ts";
import { reservaPara } from "./gasto.ts";
import { perguntasDaCobertura } from "./paginas.ts";

export type PaginaDaLista = { id: string; slug: string; titulo: string; pergunta: string; fontes: string[]; estado: "revisao" | "aceita"; temTexto: boolean };

export const MAXIMO_DO_TITULO = 120;
export const MAXIMO_DA_PERGUNTA = 500;
const MAXIMO_DE_PAGINAS = 10; // por proposta; o aluno pode acrescentar
const MAXIMO_NA_COBERTURA = 20; // as do modelo, mais uma ficha por empresa
const MINUTOS_DA_TRAVA = 6; // uma função da Vercel dura no máximo 5

const LIVRE = "(gerando_ate IS NULL OR gerando_ate < now())";
const MONTANDO = "O Claude está montando a estrutura. Espere terminar.";
const FORA_DA_LISTA = "Esta página não está na sua lista. Recarregue.";
const OUTRA_ABA = "A lista mudou em outra aba. Recarregue e tente de novo.";
const POUCAS_FONTES = `Guarde pelo menos ${FONTES_PARA_COMECAR} fontes antes de montar a estrutura.`;

const emUmaLinha = (v: unknown) => (typeof v === "string" ? v.replaceAll("\0", "").toWellFormed().replace(/\s+/g, " ").trim() : "");
const doAluno = (fontes: FonteDaLista[]) => fontes.filter((f) => f.tipo !== "cvm").length;

export const listaDePaginas = (db: Banco, cerebroId: string) => db<PaginaDaLista>(
  `SELECT id, slug, titulo, pergunta, fontes, estado, versao IS NOT NULL AS "temTexto" FROM cerebro_paginas WHERE cerebro_id = $1 ORDER BY ordem, titulo`,
  [cerebroId],
);

// O índice que o Claude recebe e que vai na pasta do aluno.
export const indiceDe = async (db: Banco, cerebroId: string) => (await listaDePaginas(db, cerebroId)).map(({ slug, titulo, pergunta, estado }) => ({ slug, titulo, pergunta, estado: estado as string }));

export const montando = async (db: Banco, cerebroId: string) => (await db(`SELECT 1 FROM cerebros WHERE id = $1 AND NOT ${LIVRE}`, [cerebroId])).length > 0;

// ---- Links para uma página que mudou de nome ou saiu ----

// Vale para todas as versões e para as propostas em espera: voltar a uma versão antiga não traz de volta um link quebrado.
const mudarTextos = (novo: string, onde: string) => `
  v AS (UPDATE cerebro_versoes v SET texto = ${novo} FROM cerebro_paginas q WHERE q.id = v.pagina_id AND q.cerebro_id = $1 AND ${onde}),
  e AS (UPDATE cerebro_propostas e SET texto = ${novo} FROM cerebro_mudancas m WHERE m.id = e.mudanca_id AND m.cerebro_id = $1 AND e.situacao = 'espera' AND ${onde})`;

// O nome do arquivo só tem letras, números e hífen: não precisa de escape. null: nenhum link a tirar.
const linksPara = (slugs: string[]) => (slugs.length ? `\\[((?:[^\\[\\]]|\\[[^\\[\\]]*\\])*)\\]\\((?:${slugs.join("|")})\\.md\\)` : null);

// ---- Proposta do Claude ----

const FORMATO = {
  type: "object", additionalProperties: false, required: ["regras", "paginas"],
  properties: {
    regras: { type: "string" },
    paginas: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["titulo", "pergunta", "fontes"], properties: { titulo: { type: "string" }, pergunta: { type: "string" }, fontes: { type: "array", items: { type: "string" } } } },
    },
  },
};

const SISTEMA = `Você monta a estrutura de uma base de conhecimento de um aluno, em português do Brasil: as regras de escrita e a lista de páginas. Não escreve as páginas.

As fontes que o aluno guardou vêm no documento anexado: nome do arquivo, título, tipo, tamanho e resumo de cada uma.

REGRAS FIXAS DA BASE
${REGRAS_FIXAS}

LISTA DE PÁGINAS
1. De 5 a ${MAXIMO_DE_PAGINAS} páginas, um assunto por página, da mais geral à mais específica.
2. Cada página tem um título curto, a pergunta que ela responde, em uma frase, e as fontes que a alimentam, pelo nome do arquivo, copiado sem mudar nada.
3. Só proponha página que as fontes consigam alimentar. Toda fonte alimenta pelo menos uma página.
4. O rascunho do modelo é um ponto de partida: adapte ao assunto, ao objetivo e às fontes.
5. Não repita página que já tem texto.
6. A soma dos tamanhos das fontes de uma página não passa de 100%. Se passar, escolha as que mais ajudam a responder à pergunta dela.

REGRAS DO ALUNO
Em Markdown, com estes cinco títulos de nível 2: Objetivo; Tipos de página; Nomes; Estilo; O que observar em cada fonte nova. Adapte o rascunho ao assunto, com até 2.500 letras. Não repita nem contrarie as regras fixas.`;

// Na cobertura, as perguntas da aula na versão do setor, e uma ficha por empresa, que sempre recebe os números da CVM.
async function modeloDe(db: Banco, usuarioId: string, c: Cerebro, fontes: FonteDaLista[]): Promise<Rascunho[]> {
  const doModelo = MODELOS[c.modelo].paginas.map((p) => ({ ...p, fontes: [] }));
  const cobertura = c.modelo === "cobertura" ? await coberturaDe(db, usuarioId) : null;
  if (!cobertura) return doModelo;
  // A tabela destas empresas, que pode não ser a última guardada.
  const cvm = (await fontesDe(db, c.id)).filter((f) => f.tipo === "cvm" && mesmosBlocos(f.blocos, fonteDaCvm(cobertura))).map((f) => f.slug);
  const daAula: Rascunho[] = perguntasDaCobertura(cobertura).map((p) => ({ ...p, fontes: cobertura.empresas.some((e) => e.nome === p.titulo) ? cvm : [] }));
  return [...daAula, ...doModelo.filter((p) => !daAula.some((a) => a.titulo === p.titulo))];
}

function pedidoDe(c: Cerebro, modelo: Rascunho[], fontes: FonteDaLista[], comTexto: PaginaDaLista[]) {
  const documento = fontes.map((f) => `Arquivo: ${f.slug}\nTítulo: ${f.titulo}\nTipo: ${NOME_DO_TIPO[f.tipo]}\nTamanho: ${Math.ceil(parteDoMaximo(f.bytes) * 100)}%\nResumo: ${f.resumo || f.comeco}`).join("\n\n");
  const rascunho = modelo.map((p) => `- ${p.titulo}: ${p.pergunta}`).join("\n");
  const partes = [
    `Assunto: ${c.assunto}\nPara que vai servir: ${c.objetivo}`,
    `Páginas do modelo "${MODELOS[c.modelo].nome}":\n${rascunho || "nenhuma: proponha a partir do assunto e das fontes"}`,
    ...(c.modelo === "cobertura" ? ["Neste modelo, a lista tem todas as páginas do modelo, com os mesmos títulos, e pode passar de 10: acrescente uma ficha para cada empresa de que as fontes tratam."] : []),
    ...(comTexto.length ? [`Páginas que já têm texto e ficam como estão:\n${comTexto.map((p) => `- ${p.titulo}: ${p.pergunta}`).join("\n")}`] : []),
    `Rascunho das regras do aluno:\n${c.regras}`,
    "Proponha as regras e a lista de páginas.",
  ];
  return {
    system: SISTEMA, formato: FORMATO,
    messages: [{ role: "user" as const, content: [
      { type: "document" as const, title: "Fontes guardadas", source: { type: "text" as const, media_type: "text/plain" as const, data: documento } },
      { type: "text" as const, text: partes.join("\n\n") },
    ] }],
  };
}

// O máximo que a proposta pode reservar.
export async function custoDaProposta(db: Banco, usuarioId: string, c: Cerebro): Promise<number> {
  const [fontes, paginas] = await Promise.all([listaDeFontes(db, c.id), listaDePaginas(db, c.id)]);
  return Math.ceil(reservaPara(pedidoDe(c, await modeloDe(db, usuarioId, c, fontes), fontes, paginas.filter((p) => p.temTexto))) * 100) / 100;
}

type Rascunho = { titulo: string; pergunta: string; fontes: string[] };

// Confere o que o Claude devolveu. null se não der para aproveitar.
function lerProposta(texto: string, c: Cerebro, modelo: Rascunho[], slugs: string[], jaExistem: string[]): { regras: string; paginas: Rascunho[] } | null {
  let bruto: { regras?: unknown; paginas?: unknown };
  try { bruto = JSON.parse(texto); } catch { return null; }
  if (!Array.isArray(bruto?.paginas)) return null;
  const vistas = new Set(jaExistem.map(simples));
  const novas: Rascunho[] = [];
  for (const p of bruto.paginas) {
    const titulo = emUmaLinha(p?.titulo).slice(0, MAXIMO_DO_TITULO), pergunta = emUmaLinha(p?.pergunta).slice(0, MAXIMO_DA_PERGUNTA);
    if (!titulo || !pergunta || vistas.has(simples(titulo))) continue;
    vistas.add(simples(titulo));
    novas.push({ titulo, pergunta, fontes: slugs.filter((s) => Array.isArray(p.fontes) && p.fontes.includes(s)) });
  }
  if (!novas.length) return null;
  const regras = typeof bruto.regras === "string" ? bruto.regras.replaceAll("\0", "").toWellFormed().trim() : "";
  const cobertura = c.modelo === "cobertura";
  const doModelo = cobertura ? modelo.filter((m) => !jaExistem.some((t) => simples(t) === simples(m.titulo))) : [];
  const fixas = doModelo.map((m) => { const lidas = novas.find((n) => simples(n.titulo) === simples(m.titulo))?.fontes ?? []; return { ...m, fontes: slugs.filter((s) => m.fontes.includes(s) || lidas.includes(s)) }; });
  const outras = novas.filter((n) => !doModelo.some((m) => simples(m.titulo) === simples(n.titulo)));
  return {
    regras: regras && regras.length <= MAXIMO_DAS_REGRAS ? regras : c.regras,
    paginas: [...fixas, ...outras].slice(0, cobertura ? MAXIMO_NA_COBERTURA : MAXIMO_DE_PAGINAS),
  };
}

// O Claude pode errar a conta dos tamanhos: ficam as menores que cabem juntas. Sozinha, a fonte fica, e a tela da página diz o que fazer.
function asQueCabem(slugs: string[], fontes: FonteDaLista[]): string[] {
  let bytes = 0;
  const cabem = fontes.filter((f) => slugs.includes(f.slug)).sort((a, b) => a.bytes - b.bytes).filter((f, i) => parteDoMaximo((bytes += f.bytes)) <= 1 || i === 0);
  return slugs.filter((s) => cabem.some((f) => f.slug === s));
}

// Troca as regras e as páginas sem texto. As que já têm texto ficam, e a lista volta a pedir aprovação.
export async function proporEstrutura(db: Banco, cliente: Anthropic, usuarioId: string): Promise<{ ok: true } | { ok: false; aviso: string }> {
  const nao = (aviso: string) => ({ ok: false as const, aviso });
  const existe = await cerebroDe(db, usuarioId);
  if (!existe) return nao(SEM_CEREBRO);
  const fontes = await listaDeFontes(db, existe.id);
  if (doAluno(fontes) < FONTES_PARA_COMECAR) return nao(POUCAS_FONTES);
  const espere = await escrevendo(db, existe.id);
  if (espere) return nao(espere);

  // Conferir e travar no mesmo comando impede pagar duas vezes por dois cliques.
  const [travado] = await db(`UPDATE cerebros SET gerando_ate = now() + make_interval(mins => $2) WHERE id = $1 AND ${LIVRE} RETURNING id`, [existe.id, MINUTOS_DA_TRAVA]);
  if (!travado) return nao(MONTANDO);
  try {
    const cerebro = (await cerebroDe(db, usuarioId))!;
    const paginas = await listaDePaginas(db, cerebro.id);
    const ficam = paginas.filter((p) => p.temTexto), saem = paginas.filter((p) => !p.temTexto);
    const modelo = await modeloDe(db, usuarioId, cerebro, fontes);
    const r = await chamar(db, cliente, { usuarioId, trilha: "cobertura", etapa: "cerebro:estrutura", ...pedidoDe(cerebro, modelo, fontes, ficam) });
    if (!r.ok) return nao(r.aviso);
    const proposta = lerProposta(r.content.map((b) => (b.type === "text" ? b.text : "")).join(""), cerebro, modelo, fontes.map((f) => f.slug), ficam.map((p) => p.titulo));
    if (!proposta) return nao("O Claude não trouxe uma lista que sirva. A chamada foi descontada do saldo. Tente de novo, ou monte a lista você mesmo.");

    const usados = ficam.map((p) => p.slug);
    const novas = proposta.paginas.map((p, i) => {
      const slug = slugLivre(p.titulo, usados);
      usados.push(slug);
      return { ...p, fontes: asQueCabem(p.fontes, fontes), slug, ordem: ficam.length + i + 1 };
    });
    const [salva] = await db(
      `WITH c AS (
         UPDATE cerebros SET regras = $2, estrutura_aprovada = false WHERE id = $1 RETURNING id
       ), d AS (
         DELETE FROM cerebro_paginas p USING c WHERE p.cerebro_id = c.id AND p.versao IS NULL RETURNING p.id
       ), o AS (
         UPDATE cerebro_paginas p SET ordem = f.ordem FROM jsonb_to_recordset($5::jsonb) AS f(id uuid, ordem int) WHERE p.id = f.id AND p.cerebro_id = $1
       ), ${mudarTextos("regexp_replace(texto, $4, '\\1', 'g')", "$4::text IS NOT NULL AND texto ~ $4")}
       INSERT INTO cerebro_paginas (cerebro_id, slug, titulo, pergunta, fontes, ordem)
       SELECT c.id, n.slug, n.titulo, n.pergunta, n.fontes, n.ordem FROM c, (SELECT count(*) FROM d) antes, jsonb_to_recordset($3::jsonb) AS n(slug text, titulo text, pergunta text, fontes jsonb, ordem int) RETURNING id`,
      [cerebro.id, proposta.regras, JSON.stringify(novas), linksPara(saem.map((p) => p.slug).filter((s) => !usados.includes(s))), JSON.stringify(ficam.map((p, i) => ({ id: p.id, ordem: i + 1 })))],
    );
    return salva ? { ok: true } : nao(SEM_CEREBRO);
  } finally {
    await db("UPDATE cerebros SET gerando_ate = NULL WHERE id = $1", [existe.id]);
  }
}

// ---- Aluno. Cada função devolve a mensagem de erro, ou null se deu certo. ----

async function abrir(db: Banco, usuarioId: string): Promise<{ c: Cerebro; paginas: PaginaDaLista[] } | string> {
  const c = await cerebroDe(db, usuarioId);
  if (!c) return SEM_CEREBRO;
  return (await montando(db, c.id)) ? MONTANDO : { c, paginas: await listaDePaginas(db, c.id) };
}

// Uma página ou uma proposta em escrita usa o índice: os nomes não mudam enquanto isso.
const escrevendo = async (db: Banco, cerebroId: string) => ((await db("SELECT 1 FROM cerebro_paginas WHERE cerebro_id = $1 AND gerando_ate > now() UNION ALL SELECT 1 FROM cerebro_mudancas WHERE cerebro_id = $1 AND gerando_ate > now()", [cerebroId])).length ? "O Claude está escrevendo uma página. Espere terminar." : null);

// Duas abas escolheram o mesmo nome de arquivo ao mesmo tempo: o banco recusa a segunda.
const repetido = (erro: unknown) => { if ((erro as { code?: string })?.code === "23505") return []; throw erro; };

// Sem "id", acrescenta no fim. "ordem" é a posição nova, a partir de 1.
export async function salvarPagina(db: Banco, usuarioId: string, p: { id?: string; titulo: string; pergunta: string; fontes: string[]; ordem?: number }): Promise<string | null> {
  const titulo = emUmaLinha(p.titulo), pergunta = emUmaLinha(p.pergunta);
  if (!titulo) return "Dê um título à página.";
  if (!pergunta) return "Escreva a pergunta que a página responde.";
  if (titulo.length > MAXIMO_DO_TITULO) return `O título passa de ${MAXIMO_DO_TITULO} letras.`;
  if (pergunta.length > MAXIMO_DA_PERGUNTA) return `A pergunta passa de ${MAXIMO_DA_PERGUNTA} letras.`;
  const lido = await abrir(db, usuarioId);
  if (typeof lido === "string") return lido;
  const { c, paginas } = lido;
  const fontes = JSON.stringify((await listaDeFontes(db, c.id)).map((f) => f.slug).filter((s) => p.fontes.includes(s)));

  if (p.id === undefined) {
    const [nova] = await db(
      `WITH p AS (
         INSERT INTO cerebro_paginas (cerebro_id, slug, titulo, pergunta, fontes, ordem, inicial)
         SELECT id, $2, $3, $4, $5::jsonb, (SELECT coalesce(max(ordem), 0) + 1 FROM cerebro_paginas WHERE cerebro_id = $1), NOT estrutura_aprovada FROM cerebros WHERE id = $1 RETURNING cerebro_id, titulo, inicial
       ), r AS (
         INSERT INTO cerebro_registro (cerebro_id, tipo, titulo) SELECT cerebro_id, 'edicao', 'Página incluída na lista: ' || titulo FROM p WHERE NOT inicial
       )
       SELECT titulo FROM p`,
      [c.id, slugLivre(titulo, paginas.map((x) => x.slug)), titulo, pergunta, fontes],
    ).catch(repetido);
    return nova ? null : OUTRA_ABA;
  }

  const atual = paginas.find((x) => x.id === p.id);
  if (!atual) return FORA_DA_LISTA;
  const outras = paginas.filter((x) => x !== atual), mudouNome = titulo !== atual.titulo;
  const espere = mudouNome ? await escrevendo(db, c.id) : null;
  if (espere) return espere;
  const slug = mudouNome ? slugLivre(titulo, outras.map((x) => x.slug)) : atual.slug;
  const ordem = outras.map((x) => x.id);
  ordem.splice(p.ordem === undefined ? paginas.indexOf(atual) : Math.max(0, p.ordem - 1), 0, atual.id);
  const [salva] = await db(
    `WITH p AS (
       UPDATE cerebro_paginas p SET ordem = n.ordem,
         slug = CASE WHEN p.id = $2::uuid THEN $3 ELSE p.slug END, titulo = CASE WHEN p.id = $2::uuid THEN $4 ELSE p.titulo END,
         pergunta = CASE WHEN p.id = $2::uuid THEN $5 ELSE p.pergunta END, fontes = CASE WHEN p.id = $2::uuid THEN $6::jsonb ELSE p.fontes END
       FROM jsonb_to_recordset($7::jsonb) AS n(id uuid, ordem int) WHERE p.id = n.id AND p.cerebro_id = $1 RETURNING p.id
     ), ${mudarTextos("replace(replace(texto, $8, $9), $10, $11)", "$12::boolean AND position($10 IN texto) > 0")}, r AS (
       INSERT INTO cerebro_registro (cerebro_id, tipo, titulo, linhas) SELECT id, 'edicao', 'Página renomeada: ' || $4, jsonb_build_array('Antes: ' || $13::text) FROM cerebros WHERE id = $1 AND estrutura_aprovada AND $12::boolean
     )
     SELECT id FROM p WHERE id = $2::uuid`,
    [c.id, atual.id, slug, titulo, pergunta, fontes, JSON.stringify(ordem.map((id, i) => ({ id, ordem: i + 1 }))),
      `[${atual.titulo}](${atual.slug}.md)`, `[${titulo}](${slug}.md)`, `](${atual.slug}.md)`, `](${slug}.md)`, mudouNome, atual.titulo],
  ).catch(repetido);
  return salva ? null : OUTRA_ABA;
}

export async function retirarPagina(db: Banco, usuarioId: string, id: string): Promise<string | null> {
  const lido = await abrir(db, usuarioId);
  if (typeof lido === "string") return lido;
  const { c, paginas } = lido;
  const pagina = paginas.find((p) => p.id === id);
  if (!pagina) return FORA_DA_LISTA;
  const espere = await escrevendo(db, c.id);
  if (espere) return espere;
  const [retirada] = await db(
    `WITH d AS (
       DELETE FROM cerebro_paginas WHERE id = $2::uuid AND cerebro_id = $1 RETURNING cerebro_id, titulo
     ), ${mudarTextos("regexp_replace(texto, $3, '\\1', 'g')", "texto ~ $3")}, r AS (
       INSERT INTO cerebro_registro (cerebro_id, tipo, titulo) SELECT d.cerebro_id, 'edicao', 'Página retirada: ' || d.titulo FROM d JOIN cerebros c ON c.id = d.cerebro_id WHERE c.estrutura_aprovada
     )
     SELECT titulo FROM d`,
    [c.id, id, linksPara([pagina.slug])],
  );
  return retirada ? null : FORA_DA_LISTA;
}

export async function aprovarEstrutura(db: Banco, usuarioId: string): Promise<string | null> {
  const lido = await abrir(db, usuarioId);
  if (typeof lido === "string") return lido;
  const { c, paginas } = lido;
  if (doAluno(await listaDeFontes(db, c.id)) < FONTES_PARA_COMECAR) return POUCAS_FONTES;
  if (!paginas.length) return "A lista ainda não tem páginas.";
  await db(
    `WITH c AS (UPDATE cerebros SET estrutura_aprovada = true WHERE id = $1 AND NOT estrutura_aprovada RETURNING id)
     INSERT INTO cerebro_registro (cerebro_id, tipo, titulo, linhas) SELECT id, 'criacao', 'Estrutura aprovada', $2::jsonb FROM c`,
    [c.id, JSON.stringify([`Páginas: ${paginas.map((p) => p.titulo).join("; ")}`])],
  );
  return null;
}
