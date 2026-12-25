"use server";

import { revalidatePath } from "next/cache";
import { banco } from "@/lib/banco";
import { guardarResposta } from "@/lib/chat";
import { exigirUsuario } from "@/lib/sessao";

// O aluno vem da sessão, nunca do navegador.
export async function guardar(perguntaId: string, titulo: string): Promise<string | null> {
  const usuario = await exigirUsuario();
  const erro = await guardarResposta(await banco(), usuario.id, String(perguntaId), String(titulo));
  revalidatePath("/chat");
  revalidatePath("/cerebro", "layout");
  return erro;
}
