import { PGlite } from "@electric-sql/pglite";
import type { Banco } from "../src/lib/banco.ts";
import { ESQUEMA } from "../src/lib/esquema.ts";

export async function bancoDeTeste(): Promise<Banco> {
  const pg = new PGlite();
  await pg.exec(ESQUEMA);
  return async <T>(sql: string, valores: unknown[] = []) => (await pg.query<T>(sql, valores)).rows;
}
