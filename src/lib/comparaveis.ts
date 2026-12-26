import type Anthropic from "@anthropic-ai/sdk";
import type { Banco } from "./banco.ts";
import type { PaginaDePdf } from "./citacoes.ts";
import { chamar, type Evento } from "./claude.ts";
import { coberturaDe, type Cobertura } from "./cobertura.ts";
import { indicadoresDe } from "./comparaveis-indicadores.ts";
import { converter, instrucao, interpretar, limpar, MAXIMO_DE_LETRAS, MAXIMO_DE_PAGINAS, pedidoDe } from "./comparaveis-leitura.ts";

export type Situacao = "pendente" | "confirmado" | "corrigido" | "descartado" | "ausente";
export type Numero = { indicador: string; situacao: Situacao; lido: string; pagina_lida: number | null; trecho: string; valor: number | null; pagina: number | null; criterio: string; conferido_em: Date | null };
export type Release = { empresa: string; leitura: number; arquivo: string; endereco: string; paginas: number; pedido: string; lido_em: Date | null; lendo: boolean; numeros: Record<string, Numero> };
export type Anexo = { empresa: string; arquivo: string; endereco: string; paginas: PaginaDePdf[] };

const MINUTOS_DA_TRAVA = 6; // uma função da Vercel dura no máximo 5
const LIVRE = "(lendo_ate IS NULL OR lendo_ate < now())";

const chaves = (c: Cobertura) => [c.empresas.map((e) => e.codigo), indicadoresDe(c.setor.id).map((i) => i.id)];

// Só as empresas e os indicadores da cobertura de hoje. O que foi lido antes de uma troca fica guardado.
export async function releasesDe(db: Banco, usuarioId: string, c: Cobertura): Promise<Release[]> {
  const [empresas, indicadores] = chaves(c);
  const [releases, numeros] = await Promise.all([
    db<Omit<Release, "numeros">>(`SELECT empresa, leitura, arquivo, endereco, paginas, pedido, lido_em, NOT ${LIVRE} AS lendo FROM comparaveis_releases WHERE usuario_id = $1 AND empresa = ANY($2::text[])`, [usuarioId, empresas]),
    db<Numero & { empresa: string }>("SELECT empresa, indicador, situacao, lido, pagina_lida, trecho, valor, pagina, criterio, conferido_em FROM comparaveis_numeros WHERE usuario_id = $1 AND empresa = ANY($2::text[]) AND indicador = ANY($3::text[])", [usuarioId, empresas, indicadores]),
  ]);
  return releases.map((r) => ({ ...r, numeros: Object.fromEntries(numeros.filter((n) => n.empresa === r.empresa).map(({ empresa: _, ...n }) => [n.indicador, n])) }));
}

export const pendentesDe = (releases: Release[]) => releases.flatMap((r) => Object.values(r.numeros)).filter((n) => n.situacao === "pendente").length;

// ---- Claude ----

// Confere tudo o que veio do navegador. Devolve a mensagem de erro se algo não serve.
export function lerAnexo(corpo: unknown): Anexo | string {
  const { empresa, arquivo, endereco, paginas } = (corpo ?? {}) as Record<string, unknown>;
  if (typeof empresa !== "string" || typeof arquivo !== "string" || typeof endereco !== "string" || !Array.isArray(paginas)) return "Pedido inválido.";
  if (!arquivo.trim() || arquivo.length > 200) return "O nome do arquivo está vazio ou longo demais.";
  const link = limpar(endereco).trim();
  if (link && (link.length > 1000 || !/^https?:\/\/[^\s/]+\.\S+$/i.test(link))) return "O endereço do release precisa começar com http:// ou https://.";
  if (!paginas.length || paginas.length > MAXIMO_DE_PAGINAS) return `Escolha de 1 a ${MAXIMO_DE_PAGINAS} páginas.`;
  const vistas = new Set<number>();
  let letras = 0;
  const limpas: PaginaDePdf[] = [];
  for (const p of paginas as (Partial<PaginaDePdf> | null)[]) {
    if (!p || !Number.isInteger(p.numero) || p.numero! < 1 || p.numero! > 9999 || typeof p.texto !== "string" || vistas.has(p.numero!)) return "Pedido inválido.";
    vistas.add(p.numero!);
    letras += p.texto.length;
    limpas.push({ numero: p.numero!, texto: limpar(p.texto) });
  }
  if (letras > MAXIMO_DE_LETRAS) return "As páginas escolhidas têm texto demais. Escolha menos páginas.";
  if (!limpas.some((p) => p.texto.trim())) return "As páginas escolhidas não têm texto: podem ser imagens. Escolha outras.";
  return { empresa, arquivo: limpar(arquivo).trim(), endereco: link, paginas: limpas };
}

export type Leitura = { ok: true; aviso?: string } | { ok: false; aviso: string };

export async function lerRelease(db: Banco, cliente: Anthropic, usuarioId: string, c: Cobertura, corpo: unknown, aoChegar?: (e: Evento) => void): Promise<Leitura> {
  const anexo = lerAnexo(corpo);
  if (typeof anexo === "string") return { ok: false, aviso: anexo };
  const empresa = c.empresas.find((e) => e.codigo === anexo.empresa);
  if (!empresa) return { ok: false, aviso: "Esta empresa não faz parte da sua cobertura." };
  const indicadores = indicadoresDe(c.setor.id), qual = [usuarioId, empresa.codigo];

  // Conferir e travar no mesmo comando impede pagar duas vezes por dois cliques.
  const [travado] = await db(
    `INSERT INTO comparaveis_releases (usuario_id, empresa, lendo_ate) VALUES ($1, $2, now() + make_interval(mins => $3))
     ON CONFLICT (usuario_id, empresa) DO UPDATE SET lendo_ate = excluded.lendo_ate
     WHERE comparaveis_releases.lendo_ate IS NULL OR comparaveis_releases.lendo_ate < now() RETURNING empresa`,
    [...qual, MINUTOS_DA_TRAVA],
  );
  if (!travado) return { ok: false, aviso: "O release desta empresa já está sendo lido. Espere terminar." };
  try {
    const r = await chamar(db, cliente, { usuarioId, trilha: "cobertura", etapa: `comparaveis:${empresa.codigo}`, ...pedidoDe(empresa, indicadores, anexo.arquivo, anexo.paginas) }, undefined, aoChegar);
    if (!r.ok) return { ok: false, aviso: r.aviso };
    const cortada = r.parada !== "end_turn";
    const lidos = r.parada === "refusal" ? null : interpretar(r.content, anexo.paginas, indicadores, cortada);
    if (!lidos) return { ok: false, aviso: "O Claude não devolveu os números pedidos. Confira as páginas e tente de novo. A chamada foi descontada do saldo." };
    await db(
      `WITH r AS (
         UPDATE comparaveis_releases SET leitura = leitura + 1, arquivo = $3, endereco = $4, paginas = $5, pedido = $6, textos = $9::jsonb, lido_em = now()
         WHERE usuario_id = $1 AND empresa = $2 RETURNING usuario_id, empresa
       ), antigos AS (
         DELETE FROM comparaveis_numeros WHERE usuario_id = $1 AND empresa = $2 AND indicador <> ALL($7::text[])
       ), e AS (DELETE FROM comparaveis_exportacoes WHERE usuario_id = $1)
       INSERT INTO comparaveis_numeros (usuario_id, empresa, indicador, situacao, lido, pagina_lida, trecho, valor, pagina, criterio)
       SELECT r.usuario_id, r.empresa, n.indicador, n.situacao, n.lido, n.pagina, n.trecho, n.valor, n.pagina, n.criterio
       FROM r, jsonb_to_recordset($8::jsonb) AS n(indicador text, situacao text, lido text, pagina int, trecho text, valor float8, criterio text)
       ON CONFLICT (usuario_id, empresa, indicador) DO UPDATE SET situacao = excluded.situacao, lido = excluded.lido, pagina_lida = excluded.pagina_lida,
         trecho = excluded.trecho, valor = excluded.valor, pagina = excluded.pagina, criterio = excluded.criterio, conferido_em = NULL`,
      [...qual, anexo.arquivo, anexo.endereco, anexo.paginas.length, instrucao(empresa, indicadores), indicadores.map((i) => i.id), JSON.stringify(lidos),
        JSON.stringify(Object.fromEntries(anexo.paginas.filter((p) => lidos.some((l) => l.pagina === p.numero)).map((p) => [p.numero, p.texto])))],
    );
    return cortada ? { ok: true, aviso: "A resposta parou antes do fim, e podem faltar números. Confira os que ficaram sem valor." } : { ok: true };
  } finally {
    await db("UPDATE comparaveis_releases SET lendo_ate = NULL WHERE usuario_id = $1 AND empresa = $2", qual);
  }
}

// ---- Aluno. Cada função devolve a mensagem de erro, ou null se deu certo. ----

export type Qual = { empresa: string; indicador: string; leitura: number }; // leitura: a que o aluno viu na tela
export type Correcao = { valor: string; unidade: string; pagina: number; criterio: string };

async function mudar(db: Banco, usuarioId: string, c: Cobertura, q: Qual, mudanca: string, condicao: string, valores: unknown[] = []): Promise<string | null> {
  const [empresas, indicadores] = chaves(c);
  if (!empresas.includes(q.empresa) || !indicadores.includes(q.indicador)) return "Este número não faz parte da sua cobertura.";
  // Mudar um número desfaz a exportação: o Excel baixado deixou de ser o atual.
  const [mudou] = await db(
    `WITH n AS (
       UPDATE comparaveis_numeros n SET ${mudanca}, conferido_em = now() FROM comparaveis_releases r
       WHERE n.usuario_id = $1 AND n.empresa = $2 AND n.indicador = $3 AND r.usuario_id = $1 AND r.empresa = $2 AND r.leitura = $4 AND ${LIVRE} AND ${condicao}
       RETURNING n.indicador
     ), e AS (DELETE FROM comparaveis_exportacoes WHERE usuario_id = $1 AND EXISTS (SELECT 1 FROM n))
     SELECT indicador FROM n`,
    [usuarioId, q.empresa, q.indicador, q.leitura, ...valores],
  );
  return mudou ? null : "Este número mudou ou está sendo lido de novo. Recarregue a página e confira.";
}

export const confirmar = (db: Banco, usuarioId: string, c: Cobertura, q: Qual) =>
  mudar(db, usuarioId, c, q, "situacao = 'confirmado'", "n.situacao = 'pendente' AND n.valor IS NOT NULL AND n.pagina IS NOT NULL");

export const descartar = (db: Banco, usuarioId: string, c: Cobertura, q: Qual) =>
  mudar(db, usuarioId, c, q, "situacao = 'descartado'", "n.situacao IN ('pendente', 'confirmado', 'corrigido')");

export async function corrigir(db: Banco, usuarioId: string, c: Cobertura, q: Qual, correcao: Correcao): Promise<string | null> {
  const indicador = indicadoresDe(c.setor.id).find((i) => i.id === q.indicador);
  if (!indicador) return "Este número não faz parte da sua cobertura.";
  if (correcao.valor.length > 40 || correcao.unidade.length > 40) return "O valor está longo demais.";
  const valor = converter(indicador, correcao.valor, correcao.unidade);
  if (valor === null) return "Não entendi o valor. Escreva só o número, como em 12.190,5.";
  if (!Number.isInteger(correcao.pagina) || correcao.pagina < 1 || correcao.pagina > 9999) return "Diga em que página do release está o número.";
  const criterio = limpar(correcao.criterio).replace(/\s+/g, " ").trim();
  if (criterio.length > 200) return "O critério passa de 200 caracteres.";
  return mudar(db, usuarioId, c, q, "situacao = 'corrigido', valor = $5, pagina = $6, criterio = $7", "true", [valor, correcao.pagina, criterio]);
}

// ---- Exportação e progresso ----

// Só conta quando nenhum número da cobertura está por confirmar. Chame antes de ler os dados:
// se algo mudar entre as duas coisas, a mudança apaga o registro.
export async function registrarExportacao(db: Banco, usuarioId: string, c: Cobertura) {
  const [empresas, indicadores] = chaves(c);
  await db(
    `INSERT INTO comparaveis_exportacoes (usuario_id, setor, empresas) SELECT $1, $2, $3::text[]
     WHERE NOT EXISTS (SELECT 1 FROM comparaveis_numeros WHERE usuario_id = $1 AND empresa = ANY($3::text[]) AND indicador = ANY($4::text[]) AND situacao = 'pendente')
     ON CONFLICT (usuario_id) DO UPDATE SET setor = excluded.setor, empresas = excluded.empresas, exportado_em = now()`,
    [usuarioId, c.setor.id, empresas, indicadores],
  );
}

export async function exportadoEm(db: Banco, usuarioId: string, c: Cobertura): Promise<Date | null> {
  const [e] = await db<{ exportado_em: Date }>(
    "SELECT exportado_em FROM comparaveis_exportacoes WHERE usuario_id = $1 AND setor = $2 AND empresas @> $3::text[] AND empresas <@ $3::text[]",
    [usuarioId, c.setor.id, chaves(c)[0]],
  );
  return e?.exportado_em ?? null;
}

// Três passos: tabela montada, números do release confirmados e Excel exportado com tudo confirmado.
// O release é opcional: sem ele, o segundo passo vale quando o Excel é exportado.
export async function progressoComparaveis(db: Banco, usuarioId: string): Promise<{ feitos: number; total: number }> {
  const c = await coberturaDe(db, usuarioId);
  if (!c) return { feitos: 0, total: 3 };
  const [releases, exportado] = await Promise.all([releasesDe(db, usuarioId, c), exportadoEm(db, usuarioId, c)]);
  if (pendentesDe(releases)) return { feitos: 1, total: 3 };
  return { feitos: exportado ? 3 : releases.some((r) => r.leitura) ? 2 : 1, total: 3 };
}
