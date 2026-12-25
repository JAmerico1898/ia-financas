"use server";

import { revalidatePath } from "next/cache";
import { banco, type Banco } from "@/lib/banco";
import { aceitarPaginas, editarPagina, voltarPagina } from "@/lib/escrita";
import { exigirUsuario } from "@/lib/sessao";

// O aluno vem da sessão, nunca do navegador.
async function mudar(mudanca: (db: Banco, usuarioId: string) => Promise<string | null>): Promise<string | null> {
  const usuario = await exigirUsuario();
  const erro = await mudanca(await banco(), usuario.id);
  revalidatePath("/cerebro", "layout"); // aceitar várias pode dar certo só em parte
  return erro;
}
const texto = (v: unknown) => (typeof v === "string" ? v : "");
const inteiro = (v: unknown) => (Number.isInteger(v) ? (v as number) : 0);

export const salvarTexto = async (slug: string, versao: number, novo: string) => mudar((db, u) => editarPagina(db, u, texto(slug), inteiro(versao), texto(novo)));
export const aceitar = async (slugs: string[]) => mudar((db, u) => aceitarPaginas(db, u, Array.isArray(slugs) ? slugs.map(texto) : []));
export const voltar = async (slug: string, numero: number) => mudar((db, u) => voltarPagina(db, u, texto(slug), inteiro(numero)));
