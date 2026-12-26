// Uma página do cérebro pronta, com uma fonte, sem passar pelo Claude.
import type { Banco } from "../src/lib/banco.ts";
import { cerebroDe, criarCerebro } from "../src/lib/cerebro.ts";
import type { Modelo } from "../src/lib/cerebro-modelos.ts";
import { guardarFonte, slugLivre, type TipoDeFonte } from "../src/lib/fontes.ts";

export async function comPagina(db: Banco, usuarioId: string, titulo: string, texto: string, { url, tipo = "oficial", estado = "aceita", modelo = "cobertura" }: { url?: string; tipo?: TipoDeFonte; estado?: "aceita" | "revisao"; modelo?: Modelo } = {}) {
  if (!(await cerebroDe(db, usuarioId))) await criarCerebro(db, usuarioId, { modelo, assunto: "Energia elétrica", objetivo: "Entrevista" });
  const c = (await cerebroDe(db, usuarioId))!;
  const f = await guardarFonte(db, usuarioId, { titulo: `Fonte de ${titulo}`, url, tipo, blocos: [{ rotulo: "trecho 1", texto: "trecho" }] }, true, true);
  if (!f.ok) throw new Error(f.aviso);
  await db(
    `WITH p AS (INSERT INTO cerebro_paginas (cerebro_id, slug, titulo, pergunta, ordem, versao, estado) SELECT $1, $2, $3, 'Qual?', count(*) + 1, 1, $4 FROM cerebro_paginas WHERE cerebro_id = $1 RETURNING id)
     INSERT INTO cerebro_versoes (pagina_id, numero, origem, texto, citacoes) SELECT id, 1, 'gerar', $5, $6::jsonb FROM p`,
    [c.id, slugLivre(titulo, []), titulo, estado, texto, JSON.stringify([{ fonteId: f.id, bloco: 0 }])],
  );
}
