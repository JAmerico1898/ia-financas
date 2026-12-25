"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { banco } from "@/lib/banco";
import { corrigir } from "@/lib/revisar";
import { exigirUsuario } from "@/lib/sessao";

// Leva à tela de mudanças. O aluno vem da sessão, nunca do navegador.
export async function corrigirMarcados(ids: number[]): Promise<string | null> {
  const usuario = await exigirUsuario();
  const r = await corrigir(await banco(), usuario.id, (Array.isArray(ids) ? ids : []).filter(Number.isInteger));
  revalidatePath("/cerebro", "layout");
  if (!r.ok) return r.aviso;
  redirect(`/cerebro/mudancas/${r.mudancaId}`);
}
