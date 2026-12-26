// O exemplo da aula: um cérebro sem dono, que ninguém altera pelo app. Quem monta é scripts/exemplo.ts.
import type { Usuario } from "./acesso.ts";
import type { Banco } from "./banco.ts";
import type { Cerebro, Entrada } from "./cerebro.ts";
import type { Modelo } from "./cerebro-modelos.ts";
import type { FonteBruta } from "./fontes.ts";
import type { Contradicao, Plano } from "./nova-fonte.ts";
import { linksDe } from "./texto.ts";

// "fonte" é o nome do arquivo em raw/. A página com duas versões é a que a fonte nova mudou.
export type VersaoDoExemplo = { texto: string; citacoes: { fonte: string; bloco: number }[] };
export type Exemplo = {
  modelo: Modelo; assunto: string; objetivo: string; regras: string;
  fontes: Omit<FonteBruta, "id">[];
  paginas: { slug: string; titulo: string; pergunta: string; versoes: VersaoDoExemplo[] }[];
  mudanca: { fonte: string; comentario: string; paginas: { slug: string; porque: string }[]; contradicoes: Omit<Contradicao, "titulo">[] };
  registro: (Omit<Entrada, "criadaEm"> & { data: string })[]; // AAAA-MM-DD
};

export async function exemploDe(db: Banco): Promise<Cerebro | null> {
  const [c] = await db<Cerebro>(`SELECT id, modelo, assunto, objetivo, regras, estrutura_aprovada AS "estruturaAprovada", exemplo FROM cerebros WHERE exemplo`);
  return c ?? null;
}

export const exemploLiberado = () => process.env.EXEMPLO_LIBERADO === "1";

// O professor vê antes de liberar, para conferir.
export const exemploVisivel = async (db: Banco, usuario: Pick<Usuario, "papel">): Promise<Cerebro | null> => (exemploLiberado() || usuario.papel === "professor" ? exemploDe(db) : null);

// Todo link e toda citação precisam existir.
function conferir(e: Exemplo) {
  const erros: string[] = [], paginas = new Set(e.paginas.map((p) => p.slug)), fontes = new Map(e.fontes.map((f) => [f.slug, f]));
  if (paginas.size < e.paginas.length || fontes.size < e.fontes.length) erros.push("nome repetido em páginas ou fontes");
  for (const p of e.paginas) for (const v of p.versoes) {
    for (const l of linksDe(v.texto)) if (!l.url.endsWith(".md") || !paginas.has(l.url.slice(0, -3))) erros.push(`${p.slug}: o link ${l.url} não existe`);
    for (const m of v.texto.matchAll(/\[(\d+)\](?!\()/g)) if (!v.citacoes[+m[1] - 1]) erros.push(`${p.slug}: a citação ${m[0]} não existe`);
    for (const c of v.citacoes) if (!fontes.get(c.fonte)?.blocos[c.bloco]) erros.push(`${p.slug}: a fonte ${c.fonte} não tem o bloco ${c.bloco}`);
  }
  for (const f of [e.mudanca.fonte, ...e.mudanca.contradicoes.flatMap((c) => c.fontes)]) if (!fontes.has(f)) erros.push(`mudança: a fonte ${f} não existe`);
  for (const { slug } of [...e.mudanca.paginas, ...e.mudanca.contradicoes]) if ((e.paginas.find((p) => p.slug === slug)?.versoes.length ?? 0) < 2) erros.push(`mudança: a página ${slug} não tem antes e depois`);
  if (erros.length) throw new Error(`O exemplo não foi gravado:\n${erros.join("\n")}`);
}

// Tudo em um comando: o exemplo anterior só sai se o novo entrar inteiro.
export async function gravarExemplo(db: Banco, e: Exemplo): Promise<void> {
  conferir(e);
  const fontes = e.fontes.map((f, i) => ({ ...f, id: crypto.randomUUID(), ordem: i }));
  const paginas = e.paginas.map((p, i) => ({ ...p, id: crypto.randomUUID(), ordem: i + 1 }));
  const daFonte = (slug: string) => fontes.find((f) => f.slug === slug)!.id, daPagina = (slug: string) => paginas.find((p) => p.slug === slug)!;
  const citacoes = (v: VersaoDoExemplo) => v.citacoes.map((c) => ({ fonteId: daFonte(c.fonte), bloco: c.bloco }));
  const mudanca = crypto.randomUUID();
  const plano: Plano = {
    paginas: e.mudanca.paginas.map((p) => ({ id: daPagina(p.slug).id, porque: p.porque })), novas: [], fora: [],
    contradicoes: e.mudanca.contradicoes.map((c) => ({ id: daPagina(c.slug).id, trecho: c.trecho, novo: c.novo, fontes: c.fontes.map(daFonte) })),
  };
  await db(
    `WITH x AS (DELETE FROM cerebros WHERE exemplo), c AS (
       INSERT INTO cerebros (id, modelo, assunto, objetivo, regras, estrutura_aprovada, exemplo) VALUES ($1, $2, $3, $4, $5, true, true)
     ), f AS (
       INSERT INTO cerebro_fontes (id, cerebro_id, slug, titulo, url, tipo, acesso, resumo, blocos, cortada, criada_em)
       SELECT id, $1, slug, titulo, url, tipo, acesso, resumo, blocos, cortada, now() + ordem * interval '1 millisecond'
       FROM jsonb_to_recordset($6::jsonb) AS f(id uuid, slug text, titulo text, url text, tipo text, acesso date, resumo text, blocos jsonb, cortada boolean, ordem int)
     ), p AS (
       INSERT INTO cerebro_paginas (id, cerebro_id, slug, titulo, pergunta, ordem, fontes, versao, estado)
       SELECT id, $1, slug, titulo, pergunta, ordem, fontes, versao, 'aceita' FROM jsonb_to_recordset($7::jsonb) AS p(id uuid, slug text, titulo text, pergunta text, ordem int, fontes jsonb, versao int)
     ), v AS (
       INSERT INTO cerebro_versoes (pagina_id, numero, origem, texto, citacoes)
       SELECT pagina, numero, origem, texto, citacoes FROM jsonb_to_recordset($8::jsonb) AS v(pagina uuid, numero int, origem text, texto text, citacoes jsonb)
     ), m AS (
       INSERT INTO cerebro_mudancas (id, cerebro_id, fonte_id, tipo, plano, comentario, situacao) VALUES ($9, $1, $10, 'fonte', $11::jsonb, $12, 'decidida')
     ), e AS (
       INSERT INTO cerebro_propostas (mudanca_id, pagina_id, titulo, versao_de_partida, texto, citacoes, situacao)
       SELECT $9, pagina, titulo, 1, texto, citacoes, 'aceita' FROM jsonb_to_recordset($8::jsonb) AS e(pagina uuid, numero int, titulo text, texto text, citacoes jsonb) WHERE numero = 2
     )
     INSERT INTO cerebro_registro (cerebro_id, tipo, titulo, linhas, comentario, criada_em)
     SELECT $1, tipo, titulo, linhas, comentario, (data || ' 12:00-03')::timestamptz FROM ROWS FROM (jsonb_to_recordset($13::jsonb) AS (tipo text, titulo text, linhas jsonb, comentario text, data text)) WITH ORDINALITY AS r(tipo, titulo, linhas, comentario, data, i) ORDER BY i`,
    [
      crypto.randomUUID(), e.modelo, e.assunto, e.objetivo, e.regras, JSON.stringify(fontes),
      JSON.stringify(paginas.map(({ versoes, ...p }) => { const citadas = new Set(versoes.flatMap((v) => v.citacoes.map((c) => c.fonte))); return { ...p, versao: versoes.length, fontes: e.fontes.map((f) => f.slug).filter((s) => citadas.has(s)) }; })),
      JSON.stringify(paginas.flatMap((p) => p.versoes.map((v, i) => ({ pagina: p.id, titulo: p.titulo, numero: i + 1, origem: i ? "mudanca" : "gerar", texto: v.texto, citacoes: citacoes(v) })))),
      mudanca, daFonte(e.mudanca.fonte), JSON.stringify(plano), e.mudanca.comentario, JSON.stringify(e.registro),
    ],
  );
}

// A mudança já decidida, para abrir na tela.
export async function mudancaDoExemploId(db: Banco, c: Cerebro): Promise<string | null> {
  const [m] = await db<{ id: string }>("SELECT id FROM cerebro_mudancas WHERE cerebro_id = $1 AND situacao = 'decidida' ORDER BY criada_em DESC LIMIT 1", [c.id]);
  return m?.id ?? null;
}
