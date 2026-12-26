"use server";

import { redirect } from "next/navigation";
import { banco } from "@/lib/banco";
import { apagarCerebro, criarCerebro } from "@/lib/cerebro";
import type { Modelo } from "@/lib/cerebro-modelos";
import { exigirUsuario } from "@/lib/sessao";

export async function criar(_: string, dados: FormData): Promise<string> {
  const usuario = await exigirUsuario();
  const texto = (campo: string) => String(dados.get(campo) ?? "");
  if (texto("modelo") === "cobertura") redirect("/cobertura?cerebro=novo"); // o assunto vem do setor e das empresas
  const erro = await criarCerebro(await banco(), usuario.id, { modelo: texto("modelo") as Modelo, assunto: texto("assunto"), objetivo: texto("objetivo") });
  if (erro) return erro;
  redirect("/cerebro/fontes");
}

export async function apagar(): Promise<string> {
  const usuario = await exigirUsuario();
  const erro = await apagarCerebro(await banco(), usuario.id);
  if (erro) return erro;
  redirect("/cerebro/assunto");
}
