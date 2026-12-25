"use server";

import { revalidatePath } from "next/cache";
import { banco } from "@/lib/banco";
import { cerebroDe } from "@/lib/cerebro";
import { paginasQueCitam, retirarFonte } from "@/lib/fontes";
import { exigirUsuario } from "@/lib/sessao";

export async function quemCita(fonteId: string): Promise<string[]> {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cerebro = await cerebroDe(db, usuario.id);
  return cerebro ? paginasQueCitam(db, cerebro.id, String(fonteId)) : [];
}

export async function retirar(fonteId: string): Promise<string | null> {
  const usuario = await exigirUsuario();
  const erro = await retirarFonte(await banco(), usuario.id, String(fonteId));
  if (!erro) revalidatePath("/cerebro", "layout");
  return erro;
}
