import type { Banco } from "./banco.ts";
import type { Empresa } from "./cvm.ts";
import { porCodigo } from "./empresas.ts";
import { setorPorId, type Setor } from "./setores.ts";

export type Cobertura = { setor: Setor; empresas: Empresa[] };

export const MINIMO = 3;
export const MAXIMO = 6;
// Ficha gerada e revisada sem nova busca (0,29), mais a leitura do release (0,25, estimativa da spec).
export const CUSTO_POR_EMPRESA = 0.54;

// Devolve a mensagem de erro, ou null se salvou.
export async function salvarCobertura(db: Banco, usuarioId: string, setor: string, codigos: string[]): Promise<string | null> {
  const unicos = [...new Set(codigos)];
  if (!setorPorId(setor)) return "Escolha um setor da lista.";
  if (unicos.length < MINIMO || unicos.length > MAXIMO) return `Escolha de ${MINIMO} a ${MAXIMO} empresas. Você marcou ${unicos.length}.`;
  if (!unicos.every(porCodigo)) return "Uma das empresas não está na lista.";
  await db(
    `INSERT INTO coberturas (usuario_id, setor, empresas) VALUES ($1, $2, $3)
     ON CONFLICT (usuario_id) DO UPDATE SET setor = excluded.setor, empresas = excluded.empresas`,
    [usuarioId, setor, unicos],
  );
  return null;
}

export async function coberturaDe(db: Banco, usuarioId: string): Promise<Cobertura | null> {
  const [linha] = await db<{ setor: string; empresas: string[] }>("SELECT setor, empresas FROM coberturas WHERE usuario_id = $1", [usuarioId]);
  if (!linha) return null;
  return { setor: setorPorId(linha.setor)!, empresas: linha.empresas.map((c) => porCodigo(c)).filter((e) => e !== undefined) };
}
