"use server";

import { revalidatePath } from "next/cache";
import { banco } from "@/lib/banco";
import { decidir } from "@/lib/nova-fonte";
import { exigirUsuario } from "@/lib/sessao";

// O aluno vem da sessão, nunca do navegador.
export async function concluir(id: string, decisoes: { propostaId: string; aceitar: boolean }[], comentario: string): Promise<string | null> {
  const usuario = await exigirUsuario();
  const validas = (Array.isArray(decisoes) ? decisoes : []).filter((d) => typeof d?.propostaId === "string" && typeof d.aceitar === "boolean").map(({ propostaId, aceitar }) => ({ propostaId, aceitar }));
  const erro = await decidir(await banco(), usuario.id, String(id), validas, typeof comentario === "string" ? comentario : "");
  revalidatePath("/cerebro", "layout"); // uma proposta pode vencer, e as outras valerem
  return erro;
}
