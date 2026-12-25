import type { Banco } from "./banco.ts";
import { MODELOS, type Modelo } from "./cerebro-modelos.ts";

export type Cerebro = { id: string; modelo: Modelo; assunto: string; objetivo: string; regras: string; estruturaAprovada: boolean; exemplo: boolean };
export type TipoDeRegistro = "criacao" | "fonte" | "pergunta" | "revisao" | "edicao" | "regras";
export type Entrada = { tipo: TipoDeRegistro; titulo: string; linhas: string[]; comentario: string; criadaEm: Date };

export const MAXIMO_DO_ASSUNTO = 200;
export const MAXIMO_DO_OBJETIVO = 1000;
export const MAXIMO_DAS_REGRAS = 8000;
export const SEM_CEREBRO = "Você ainda não tem um cérebro.";

const emUmaLinha = (t: string) => t.replace(/\s+/g, " ").trim();

export async function cerebroDe(db: Banco, usuarioId: string): Promise<Cerebro | null> {
  const [c] = await db<Cerebro>(`SELECT id, modelo, assunto, objetivo, regras, estrutura_aprovada AS "estruturaAprovada", exemplo FROM cerebros WHERE usuario_id = $1`, [usuarioId]);
  return c ?? null;
}

// ---- Aluno. Cada função devolve a mensagem de erro, ou null se deu certo. ----

export async function criarCerebro(db: Banco, usuarioId: string, p: { modelo: Modelo; assunto: string; objetivo: string }): Promise<string | null> {
  const assunto = emUmaLinha(p.assunto), objetivo = emUmaLinha(p.objetivo);
  if (!Object.hasOwn(MODELOS, p.modelo)) return "Escolha um ponto de partida.";
  if (!assunto) return "Escreva sobre o que é.";
  if (!objetivo) return "Escreva para que você vai usar.";
  if (assunto.length > MAXIMO_DO_ASSUNTO) return `O assunto passa de ${MAXIMO_DO_ASSUNTO} letras.`;
  if (objetivo.length > MAXIMO_DO_OBJETIVO) return `O objetivo passa de ${MAXIMO_DO_OBJETIVO.toLocaleString("pt-BR")} letras.`;
  const [criado] = await db(
    `WITH c AS (INSERT INTO cerebros (usuario_id, modelo, assunto, objetivo, regras) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (usuario_id) DO NOTHING RETURNING id)
     INSERT INTO cerebro_registro (cerebro_id, tipo, titulo, linhas) SELECT id, 'criacao', $3, $6::jsonb FROM c RETURNING id`,
    [usuarioId, p.modelo, assunto, objetivo, MODELOS[p.modelo].regras, JSON.stringify([`Modelo: ${MODELOS[p.modelo].nome}`, `Objetivo: ${objetivo}`])],
  );
  return criado ? null : "Você já tem um cérebro. Baixe e apague antes de começar outro.";
}

// O gasto fica: ele está em "chamadas", que não depende do cérebro.
export async function apagarCerebro(db: Banco, usuarioId: string): Promise<string | null> {
  const [apagado] = await db("DELETE FROM cerebros WHERE usuario_id = $1 RETURNING id", [usuarioId]);
  return apagado ? null : SEM_CEREBRO;
}

export async function salvarRegras(db: Banco, usuarioId: string, brutas: string): Promise<string | null> {
  const regras = brutas.replace(/\r\n/g, "\n").trim();
  if (regras.length > MAXIMO_DAS_REGRAS) return `As regras passam de ${MAXIMO_DAS_REGRAS.toLocaleString("pt-BR")} letras.`;
  const [mudou] = await db(
    `WITH c AS (UPDATE cerebros SET regras = $2 WHERE usuario_id = $1 AND regras <> $2 RETURNING id)
     INSERT INTO cerebro_registro (cerebro_id, tipo, titulo) SELECT id, 'regras', 'Regras alteradas' FROM c RETURNING id`,
    [usuarioId, regras],
  );
  return mudou || (await cerebroDe(db, usuarioId)) ? null : SEM_CEREBRO;
}

// ---- Registro ----

export async function registrar(db: Banco, cerebroId: string, r: { tipo: TipoDeRegistro; titulo: string; linhas: string[]; comentario?: string }): Promise<void> {
  await db("INSERT INTO cerebro_registro (cerebro_id, tipo, titulo, linhas, comentario) VALUES ($1, $2, $3, $4::jsonb, $5)", [cerebroId, r.tipo, r.titulo, JSON.stringify(r.linhas), r.comentario ?? ""]);
}

export const registroDe = (db: Banco, cerebroId: string) =>
  db<Entrada>(`SELECT tipo, titulo, linhas, comentario, criada_em AS "criadaEm" FROM cerebro_registro WHERE cerebro_id = $1 ORDER BY id`, [cerebroId]);
