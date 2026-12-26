import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { ESQUEMA } from "./esquema.ts";
import { gravarExemplo } from "./exemplo.ts";

export type Banco = <T = Record<string, unknown>>(sql: string, valores?: unknown[]) => Promise<T[]>;

// Exige certificado válido; é o que o pg já faz com "require", mas sem o aviso.
export const conexaoSegura = (url: string) => url.replace("sslmode=require", "sslmode=verify-full");

export const criarProfessor = (db: Banco, email: string) =>
  db("INSERT INTO usuarios (email, papel) VALUES (lower($1), 'professor') ON CONFLICT (email) DO UPDATE SET papel = 'professor'", [email.trim()]);

// Banco na memória, só para teste no computador. Nunca na Vercel.
export const bancoLocal = () => process.env.BANCO_LOCAL === "1" && !process.env.VERCEL;

async function abrir(): Promise<Banco> {
  if (bancoLocal()) {
    const { PGlite } = await import("@electric-sql/pglite");
    const pg = new PGlite();
    await pg.exec(ESQUEMA);
    const db: Banco = async <T>(sql: string, valores: unknown[] = []) => (await pg.query<T>(sql, valores)).rows;
    await criarProfessor(db, process.env.PROFESSOR_EMAIL ?? "professor@exemplo.com");
    if (process.env.EXEMPLO_LOCAL) await gravarExemplo(db, JSON.parse(readFileSync(process.env.EXEMPLO_LOCAL, "utf8")));
    return db;
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não configurada");
  const pool = new Pool({ connectionString: conexaoSegura(process.env.DATABASE_URL), max: 5 });
  return async <T>(sql: string, valores: unknown[] = []) => (await pool.query(sql, valores)).rows as T[];
}

const global_ = globalThis as typeof globalThis & { banco?: Promise<Banco> };
export const banco = () => (global_.banco ??= abrir());
