"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { banco, type Banco } from "@/lib/banco";
import { cerebroDe } from "@/lib/cerebro";
import { corrigir, excluir, marcar, type Campos } from "@/lib/contrato";
import { guardarContrato } from "@/lib/guardar-na-wiki";
import { mudancaAberta } from "@/lib/nova-fonte";
import { exigirUsuario } from "@/lib/sessao";

// O aluno vem da sessão, nunca do navegador.
async function mudar(mudanca: (db: Banco, usuarioId: string) => Promise<string | null>): Promise<string | null> {
  const usuario = await exigirUsuario();
  const erro = await mudanca(await banco(), usuario.id);
  if (!erro) revalidatePath("/contrato");
  return erro;
}

export async function guardarNaWiki(): Promise<string> {
  const usuario = await exigirUsuario();
  const db = await banco();
  const erro = await guardarContrato(db, usuario.id);
  if (erro) return erro;
  const mudanca = await mudancaAberta(db, (await cerebroDe(db, usuario.id))!.id);
  redirect(mudanca ? `/cerebro/mudancas/${mudanca.id}` : "/cerebro/nova-fonte");
}

const inteiro = (v: unknown) => (Number.isInteger(v) && Number(v) > 0 && Number(v) < 2 ** 31 ? Number(v) : 0);
const texto = (v: unknown) => (typeof v === "string" ? v : "");

export const marcarLinha = async (id: number, versao: number, confere: boolean) => mudar((db, u) => marcar(db, u, inteiro(id), inteiro(versao), confere === true));
export const excluirLinha = async (id: number, versao: number) => mudar((db, u) => excluir(db, u, inteiro(id), inteiro(versao)));
export const corrigirLinha = async (id: number, versao: number, c: Campos) => mudar((db, u) => corrigir(db, u, inteiro(id), inteiro(versao), {
  texto: texto(c?.texto), quem: texto(c?.quem), prazo: texto(c?.prazo), consequencia: texto(c?.consequencia), clausula: texto(c?.clausula), pagina: inteiro(c?.pagina),
}));
