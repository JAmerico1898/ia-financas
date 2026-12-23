import { normalizar } from "./acesso.ts";
import type { Banco } from "./banco.ts";

export type Aluno = { id: string; email: string; ultimo_acesso: Date | null; gasto: number; limite: number };

export async function cadastrar(db: Banco, texto: string) {
  const emails = [...new Set(texto.split(/[\s,;]+/).filter(Boolean).map(normalizar))];
  const validos = emails.filter((e) => /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(e));
  const criados = await db("INSERT INTO usuarios (email) SELECT unnest($1::text[]) ON CONFLICT (email) DO NOTHING RETURNING id", [validos]);
  return { novos: criados.length, repetidos: validos.length - criados.length, invalidos: emails.filter((e) => !validos.includes(e)) };
}

export const listarAlunos = (db: Banco) => db<Aluno>(
  `SELECT id, email, ultimo_acesso, limite::float8 AS limite, (SELECT coalesce(sum(custo), 0) FROM chamadas WHERE usuario_id = usuarios.id)::float8 AS gasto
   FROM usuarios WHERE papel = 'aluno' ORDER BY email`,
);

export async function remover(db: Banco, id: string) {
  await db("DELETE FROM usuarios WHERE id = $1 AND papel = 'aluno'", [id]);
}
