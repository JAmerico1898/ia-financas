"use server";

import { redirect } from "next/navigation";
import { banco } from "@/lib/banco";
import { cerebroDe } from "@/lib/cerebro";
import { salvarSetorEEmpresas } from "@/lib/guardar-na-wiki";
import { exigirUsuario } from "@/lib/sessao";

export async function criarCobertura(_: string, dados: FormData): Promise<string> {
  const usuario = await exigirUsuario();
  const db = await banco();
  const objetivo = dados.get("objetivo");
  const erro = await salvarSetorEEmpresas(db, usuario.id, { setor: String(dados.get("setor") ?? ""), empresas: dados.getAll("empresa").map(String), ...(objetivo === null ? {} : { objetivo: String(objetivo) }) });
  if (erro) return erro;
  if (objetivo !== null) redirect("/cerebro/fontes");
  redirect((await cerebroDe(db, usuario.id))?.modelo === "cobertura" ? "/cerebro/paginas" : "/dossie");
}
