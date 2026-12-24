"use server";

import { redirect } from "next/navigation";
import { banco } from "@/lib/banco";
import { salvarCobertura } from "@/lib/cobertura";
import { exigirUsuario } from "@/lib/sessao";

export async function criarCobertura(_: string, dados: FormData): Promise<string> {
  const usuario = await exigirUsuario();
  const erro = await salvarCobertura(await banco(), usuario.id, String(dados.get("setor") ?? ""), dados.getAll("empresa").map(String));
  if (erro) return erro;
  redirect("/wiki");
}
