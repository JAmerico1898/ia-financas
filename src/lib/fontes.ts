// As fontes do cérebro. Depois de guardado, o texto não muda: só existem guardar, ler e retirar.
import type { Banco } from "./banco.ts";
import { cerebroDe, SEM_CEREBRO } from "./cerebro.ts";
import type { CitacaoDaFonte } from "./cerebro-texto.ts";
import { simples } from "./formato.ts";

export const TIPOS_DE_FONTE = ["oficial", "empresa", "artigo", "noticia", "anotacao", "cvm"] as const;
export type TipoDeFonte = (typeof TIPOS_DE_FONTE)[number];
export const TIPOS_DO_ALUNO = TIPOS_DE_FONTE.filter((t) => t !== "cvm") as TipoDeFonte[]; // o da CVM é só do app
export const NOME_DO_TIPO: Record<TipoDeFonte, string> = { oficial: "Documento oficial", empresa: "Empresa", artigo: "Artigo", noticia: "Notícia", anotacao: "Anotação minha", cvm: "Dados da CVM" };
export type Bloco = { rotulo: string; texto: string }; // rotulo: "página 3" ou "trecho 7"
export type FonteBruta = { id: string; slug: string; titulo: string; url: string | null; tipo: TipoDeFonte; acesso: string; resumo: string; blocos: Bloco[]; cortada: boolean };
export type Guardada = { ok: true; id: string; aviso?: string } | { ok: false; aviso: string };

export const MAXIMO_DE_FONTES = 40; // sem contar a da CVM
export const MAXIMO_DA_FONTE = 600_000; // letras
const MINIMO_DE_TEXTO = 1500; // letras; abaixo disso, a página costuma ser só menu ou aviso
const LETRAS_POR_BLOCO = 1200;
const MAXIMO_DO_TITULO = 200;
const MAXIMO_DO_RESUMO = 600;
const COMECO = 400; // letras do texto que servem de resumo quando o Claude não leu a fonte
const TENTATIVAS = 10; // quando várias fontes entram ao mesmo tempo

// ---- Texto ----

// O texto vem de qualquer site: toda repetição de espaço tem limite, para um texto malformado não travar o servidor.
const IMAGEM = /!\[[^\]]{0,500}\]\((?:[^()\s]|\([^()\s]*\))*(?:[ \t]{1,9}(?:"[^"]{0,500}"|'[^']{0,500}'))?[ \t]{0,9}\)/g;
// Só o que parece endereço: "[anexo](art. 5)" e "[1](2020)" são texto.
const LINK = /\[((?:\\.|[^[\]\\]|\[[^[\]]{0,200}\]){0,1000})\]\([ \t]{0,9}(?:(?:https?:|mailto:|tel:|javascript:|data:|www\.|[/#.?<])(?:[^()\s]|\([^()\s]*\))*)?(?:[ \t]{1,9}(?:"[^"]{0,500}"|'[^']{0,500}'))?[ \t]{0,9}\)/gi;
const DEFINICAO = /^[ \t]{0,3}\[[^\]\n]{1,200}\]:[ \t]*(?:<|https?:|www\.|\/)\S*.*$/gim;
const SOLTO = /<?(?:https?:\/\/|www\.)[^\s<>()[\]"]*[^\s<>()[\]".,;:!?'*_]>?/gi;

export const limparTexto = (bruto: string) =>
  bruto.replace(/\r\n?/g, "\n").replace(IMAGEM, "").replace(LINK, "$1").replace(DEFINICAO, "").replace(SOLTO, "")
    .split("\n").map((l) => l.trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim();

// Parágrafos inteiros até encher o bloco. Só o parágrafo que não cabe é dividido, no fim de linha ou de frase.
// Os blocos guardam as quebras de linha: juntos, devolvem o texto igual.
export function emBlocos(texto: string): Bloco[] {
  const partes = texto.split(/(?<=\n\n)/).flatMap((p) => (p.length > LETRAS_POR_BLOCO ? p.split(/(?<=\n)|(?<=[.!?…]["”’)]?\s)(?=["“‘(]?\p{Lu})/u) : p));
  const blocos: string[] = [];
  for (const p of partes) {
    if (!p) continue;
    if (blocos.length && blocos.at(-1)!.length + p.length <= LETRAS_POR_BLOCO) blocos[blocos.length - 1] += p;
    else blocos.push(p);
  }
  return blocos.map((t, i) => ({ rotulo: `trecho ${i + 1}`, texto: t }));
}

// O nome do arquivo em raw/ e em wiki/: só letras sem acento, números e hífen.
export function slugLivre(titulo: string, usados: string[]): string {
  const base = simples(titulo).replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-+|-+$/g, "") || "sem-nome";
  let slug = base;
  for (let n = 2; usados.includes(slug); n++) slug = `${base}-${n}`;
  return slug;
}

// O banco recusa o caractere nulo e meio par de emoji, que aparecem em texto de PDF.
const gravavel = (t: string) => t.replaceAll("\0", "").toWellFormed();
const emUmaLinha = (t: string, maximo: number) => { const l = gravavel(t).replace(/\s+/g, " ").trim(); return l.length > maximo ? `${l.slice(0, maximo - 1).toWellFormed()}…` : l; };

// ---- Guardar ----

// O endereço sem a parte depois de "#", que aponta para o mesmo documento. null se não for da web.
export function enderecoDaWeb(url: string): string | null {
  const u = URL.parse(url.trim());
  if (!u || !/^https?:$/.test(u.protocol)) return null;
  u.hash = "";
  return u.href;
}

// Por que esta fonte não cabe no cérebro, ou null. Serve também para não pagar a leitura de uma página que seria recusada.
export async function impedimento(db: Banco, cerebroId: string, url: string | null, tipo: TipoDeFonte): Promise<string | null> {
  const [r] = await db<{ total: number; repetida: string | null }>(
    "SELECT (count(*) FILTER (WHERE tipo <> 'cvm'))::int AS total, max(titulo) FILTER (WHERE url = $2) AS repetida FROM cerebro_fontes WHERE cerebro_id = $1",
    [cerebroId, url],
  );
  if (r.repetida !== null) return `Este endereço já está nas suas fontes, como "${r.repetida}".`;
  if (tipo !== "cvm" && r.total >= MAXIMO_DE_FONTES) return `Seu cérebro já tem ${MAXIMO_DE_FONTES} fontes, o máximo. Retire uma para incluir outra.`;
  return null;
}

// Conta, escolhe o nome e guarda só se nenhuma outra fonte entrou no meio; se entrou, começa de novo.
// "doApp" libera o tipo da CVM, que não conta no limite. Nunca vem do navegador.
export async function guardarFonte(db: Banco, usuarioId: string, f: { titulo: string; url?: string; tipo: TipoDeFonte; blocos: Bloco[]; cortada?: boolean; resumo?: string }, confirmou: boolean, doApp = false): Promise<Guardada> {
  const nao = (aviso: string) => ({ ok: false as const, aviso });
  const titulo = emUmaLinha(f.titulo, MAXIMO_DO_TITULO);
  const url = f.url ? enderecoDaWeb(f.url) : null;
  const blocos = f.blocos.map((b) => ({ rotulo: b.rotulo, texto: gravavel(b.texto) })).filter((b) => b.texto.trim());
  const letras = blocos.reduce((n, b) => n + b.texto.length, 0);
  if (!confirmou) return nao("Marque que não há dados confidenciais, de cliente, de empregador, de saúde nem dados pessoais de terceiros.");
  if (!titulo) return nao("Dê um título à fonte.");
  if (!TIPOS_DE_FONTE.includes(f.tipo) || (f.tipo === "cvm" && !doApp)) return nao("Escolha o tipo da fonte.");
  if (f.url && !url) return nao("Este endereço não é de uma página da web. Ele precisa começar com https://.");
  if (!letras) return nao("Esta fonte não tem texto.");
  if (letras > MAXIMO_DA_FONTE) return nao("Esta fonte passa de 600 mil letras. Escolha uma parte dela.");
  const cerebro = await cerebroDe(db, usuarioId);
  if (!cerebro) return nao(SEM_CEREBRO);

  const resumo = emUmaLinha(f.resumo ?? "", MAXIMO_DO_RESUMO) || emUmaLinha(blocos.map((b) => b.texto).join(" ").slice(0, COMECO * 3), COMECO);
  const acesso = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }); // AAAA-MM-DD
  const dia = f.tipo === "cvm" ? "" : `${acesso}_`;
  for (let i = 0; i < TENTATIVAS; i++) {
    const [lido] = await db<{ revisao: number }>("SELECT fontes_revisao AS revisao FROM cerebros WHERE id = $1", [cerebro.id]);
    if (!lido) return nao(SEM_CEREBRO);
    const motivo = await impedimento(db, cerebro.id, url, f.tipo);
    if (motivo) return nao(motivo);
    const usados = await db<{ slug: string }>("SELECT slug FROM cerebro_fontes WHERE cerebro_id = $1 AND starts_with(slug, $2)", [cerebro.id, dia]);
    // A da CVM não leva data no nome: é a mesma tabela em qualquer dia.
    const slug = `${dia}${slugLivre(titulo, usados.map((u) => u.slug.slice(dia.length)))}`;
    const [salva] = await db<{ id: string }>(
      `WITH c AS (
         UPDATE cerebros SET fontes_revisao = fontes_revisao + 1 WHERE id = $1 AND fontes_revisao = $10 RETURNING id
       ), f AS (
         INSERT INTO cerebro_fontes (cerebro_id, slug, titulo, url, tipo, acesso, resumo, blocos, cortada) SELECT id, $2, $3, $4, $5, $6::date, $7, $8::jsonb, $9::boolean FROM c
         ON CONFLICT DO NOTHING RETURNING id, cerebro_id, slug, titulo
       ), r AS (
         INSERT INTO cerebro_registro (cerebro_id, tipo, titulo, linhas) SELECT cerebro_id, 'fonte', titulo, jsonb_build_array('Fonte guardada: raw/' || slug || '.md') FROM f
       )
       SELECT id FROM f`,
      [cerebro.id, slug, titulo, url, f.tipo, acesso, resumo, JSON.stringify(blocos), f.cortada ?? false, lido.revisao],
    );
    if (salva) return { ok: true, id: salva.id, ...(letras < MINIMO_DE_TEXTO ? { aviso: "Esta fonte ficou quase sem texto. Confira se o conteúdo está aí; se não estiver, cole o texto ou envie o PDF." } : {}) };
  }
  return nao("Não foi possível guardar agora. Tente de novo.");
}

export const fontesDe = (db: Banco, cerebroId: string) =>
  db<FonteBruta>("SELECT id, slug, titulo, url, tipo, to_char(acesso, 'YYYY-MM-DD') AS acesso, resumo, blocos, cortada FROM cerebro_fontes WHERE cerebro_id = $1 ORDER BY criada_em, slug", [cerebroId]);

const MAXIMO_DE_TOKENS = 120_000; // de fontes, por chamada
const BYTES_POR_TOKEN = 1.7; // o menor medido, em página cheia de números: a conta nunca fica abaixo do real

// Quanto do máximo de uma chamada este texto ocupa: 1 é o limite.
export const parteDoMaximo = (bytes: number) => bytes / BYTES_POR_TOKEN / MAXIMO_DE_TOKENS;

export type FonteDaLista = Omit<FonteBruta, "blocos"> & { letras: number; bytes: number; quaseSemTexto: boolean; comeco: string };

// Para a tela: tudo, menos o texto inteiro. "resumo" vem vazio se for só o começo do texto, que a tela já mostra.
export async function listaDeFontes(db: Banco, cerebroId: string): Promise<FonteDaLista[]> {
  const fontes = await db<Omit<FonteBruta, "blocos"> & { letras: number; bytes: number; inicio: string }>(
    `SELECT id, slug, titulo, url, tipo, to_char(acesso, 'YYYY-MM-DD') AS acesso, resumo, cortada, t.letras, t.bytes, coalesce(t.inicio, '') AS inicio
     FROM cerebro_fontes, LATERAL (
       SELECT coalesce(sum(length(b ->> 'texto')), 0)::int AS letras, coalesce(sum(octet_length(b ->> 'texto')), 0)::int AS bytes, left(string_agg(b ->> 'texto', ' ' ORDER BY i), $2) AS inicio FROM jsonb_array_elements(blocos) WITH ORDINALITY AS x(b, i)
     ) t WHERE cerebro_id = $1 ORDER BY criada_em, slug`,
    [cerebroId, COMECO * 3],
  );
  return fontes.map(({ inicio, ...f }) => {
    const comeco = emUmaLinha(inicio, COMECO);
    return { ...f, resumo: f.resumo === comeco ? "" : f.resumo, quaseSemTexto: f.letras < MINIMO_DE_TEXTO, comeco };
  });
}

// ---- Retirar ----

type Citante = { id: string; titulo: string; versao: number; texto: string; citacoes: CitacaoDaFonte[] };
const citantes = (db: Banco, cerebroId: string, fonteId: string) => db<Citante>(
  `SELECT p.id, p.titulo, p.versao, v.texto, v.citacoes FROM cerebro_paginas p JOIN cerebro_versoes v ON v.pagina_id = p.id AND v.numero = p.versao
   WHERE p.cerebro_id = $1 AND v.citacoes @> $2::jsonb ORDER BY p.ordem, p.titulo`,
  [cerebroId, JSON.stringify([{ fonteId }])],
);

// Os títulos, para o aluno ver antes de retirar.
export const paginasQueCitam = async (db: Banco, cerebroId: string, fonteId: string) => (await citantes(db, cerebroId, fonteId)).map((p) => p.titulo);

// Tira as citações da fonte e renumera as outras. A frase que tinha mais de uma fonte continua com as que sobraram.
export function semFonte(texto: string, citacoes: CitacaoDaFonte[], fonteId: string): { texto: string; citacoes: CitacaoDaFonte[] } {
  const ficam = citacoes.filter((c) => c.fonteId !== fonteId);
  const novo = new Map(citacoes.map((c, i) => [i + 1, ficam.indexOf(c) + 1])); // 0: era da fonte retirada
  return {
    citacoes: ficam,
    texto: texto.replace(/\[\d+\](?!\()(?:[ \t]*\[\d+\](?!\())*/g, (grupo) => {
      const sobram = [...grupo.matchAll(/\d+/g)].map((m) => novo.get(+m[0]) ?? +m[0]).filter(Boolean);
      return sobram.length ? sobram.map((n) => `[${n}]`).join(/\s/.test(grupo) ? " " : "") : "[sem fonte]";
    }),
  };
}

// Apagar a fonte apagaria a mudança e as propostas pagas. A que o servidor largou no meio do plano não conta.
const EM_COMPARACAO = "m.situacao = 'aberta' AND NOT (m.plano = '{}' AND m.gerando_ate < now())";

// Tudo em um comando: ou a fonte sai e as páginas mudam juntas, ou nada muda.
export async function retirarFonte(db: Banco, usuarioId: string, fonteId: string): Promise<string | null> {
  const cerebro = await cerebroDe(db, usuarioId);
  const [fonte] = cerebro ? await db<{ slug: string }>("SELECT slug FROM cerebro_fontes WHERE cerebro_id = $1 AND id::text = $2", [cerebro.id, fonteId]) : [];
  if (!cerebro || !fonte) return "Esta fonte não está no seu cérebro.";
  const paginas = await citantes(db, cerebro.id, fonteId);
  const novas = paginas.map((p) => ({ id: p.id, versao: p.versao, ...semFonte(p.texto, p.citacoes, fonteId) }));
  const linhas = [paginas.length ? `Páginas que perderam a citação: ${paginas.map((p) => p.titulo).join("; ")}` : "Nenhuma página citava esta fonte"];
  const [retirada] = await db(
    `WITH novas AS (
       SELECT * FROM jsonb_to_recordset($3::jsonb) AS n(id uuid, versao int, texto text, citacoes jsonb)
     ), f AS (
       DELETE FROM cerebro_fontes f WHERE f.cerebro_id = $1 AND f.id::text = $2
         AND NOT EXISTS (SELECT 1 FROM cerebro_paginas p WHERE p.cerebro_id = $1 AND p.gerando_ate > now() AND (p.fontes ? f.slug OR p.id IN (SELECT id FROM novas)))
         AND NOT EXISTS (SELECT 1 FROM cerebro_paginas p JOIN novas n ON n.id = p.id WHERE p.versao <> n.versao)
         AND NOT EXISTS (SELECT 1 FROM cerebro_mudancas m WHERE m.fonte_id = f.id AND ${EM_COMPARACAO})
       RETURNING f.id, f.cerebro_id, f.slug, f.titulo
     ), p AS (
       UPDATE cerebro_paginas p SET fontes = p.fontes - x.slug,
         versao = CASE WHEN x.texto IS NULL THEN p.versao ELSE (SELECT max(numero) + 1 FROM cerebro_versoes WHERE pagina_id = p.id) END,
         estado = CASE WHEN x.texto IS NULL THEN p.estado ELSE 'revisao' END
       FROM (SELECT q.id, f.slug, n.texto, n.citacoes FROM f JOIN cerebro_paginas q ON q.cerebro_id = f.cerebro_id LEFT JOIN novas n ON n.id = q.id) x
       WHERE p.id = x.id RETURNING p.id, p.versao, x.texto, x.citacoes
     ), v AS (
       INSERT INTO cerebro_versoes (pagina_id, numero, origem, texto, citacoes) SELECT id, versao, 'retirada', texto, citacoes FROM p WHERE texto IS NOT NULL
     ), e AS (
       UPDATE cerebro_propostas e SET situacao = 'vencida' FROM f WHERE e.situacao = 'espera' AND e.citacoes @> jsonb_build_array(jsonb_build_object('fonteId', f.id))
     )
     INSERT INTO cerebro_registro (cerebro_id, tipo, titulo, linhas) SELECT cerebro_id, 'fonte', 'Fonte retirada: ' || titulo, $4::jsonb FROM f RETURNING id`,
    [cerebro.id, fonteId, JSON.stringify(novas), JSON.stringify(linhas)],
  );
  if (retirada) return null;
  if ((await db(`SELECT 1 FROM cerebro_mudancas m WHERE m.fonte_id::text = $1 AND ${EM_COMPARACAO}`, [fonteId])).length) return "Termine antes a mudança desta fonte, na tela de mudanças.";
  const [escrevendo] = await db("SELECT 1 FROM cerebro_paginas WHERE cerebro_id = $1 AND gerando_ate > now()", [cerebro.id]);
  return escrevendo ? "O Claude está escrevendo uma página com esta fonte. Espere terminar." : "Uma página mudou em outra aba. Recarregue e tente de novo.";
}
