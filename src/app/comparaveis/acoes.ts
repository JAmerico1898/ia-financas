"use server";

import { revalidatePath } from "next/cache";
import { banco } from "@/lib/banco";
import { coberturaDe, type Cobertura } from "@/lib/cobertura";
import { confirmar, corrigir, descartar, type Correcao, type Qual } from "@/lib/comparaveis";
import { exigirUsuario } from "@/lib/sessao";

type Mudanca = (db: Awaited<ReturnType<typeof banco>>, usuarioId: string, c: Cobertura, q: Qual) => Promise<string | null>;

// O aluno e a cobertura vêm da sessão, nunca do navegador.
async function mudar(q: Qual, mudanca: Mudanca): Promise<string | null> {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  if (!cobertura) return "Escolha antes o setor e as empresas.";
  const erro = await mudanca(db, usuario.id, cobertura, { empresa: String(q?.empresa), indicador: String(q?.indicador), leitura: Number.isInteger(q?.leitura) && q.leitura < 1e6 ? q.leitura : 0 });
  if (!erro) revalidatePath("/comparaveis");
  return erro;
}

export const confirmarNumero = async (q: Qual) => mudar(q, confirmar);
export const descartarNumero = async (q: Qual) => mudar(q, descartar);
export const corrigirNumero = async (q: Qual, x: Correcao) =>
  mudar(q, (db, id, c, onde) => corrigir(db, id, c, onde, { valor: String(x?.valor), unidade: String(x?.unidade), pagina: Number(x?.pagina), criterio: String(x?.criterio) }));
