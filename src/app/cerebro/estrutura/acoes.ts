"use server";

import { revalidatePath } from "next/cache";
import { banco, type Banco } from "@/lib/banco";
import { salvarRegras } from "@/lib/cerebro";
import { aprovarEstrutura, retirarPagina, salvarPagina } from "@/lib/estrutura";
import { exigirUsuario } from "@/lib/sessao";

// O aluno vem da sessão, nunca do navegador.
async function mudar(mudanca: (db: Banco, usuarioId: string) => Promise<string | null>): Promise<string | null> {
  const usuario = await exigirUsuario();
  const erro = await mudanca(await banco(), usuario.id);
  if (!erro) revalidatePath("/cerebro", "layout");
  return erro;
}
const texto = (v: unknown) => (typeof v === "string" ? v : "");

export const salvar = async (p: { id?: string; titulo: string; pergunta: string; fontes: string[]; ordem?: number }) => mudar((db, u) => salvarPagina(db, u, {
  ...(p?.id === undefined ? {} : { id: texto(p.id) }), titulo: texto(p?.titulo), pergunta: texto(p?.pergunta),
  fontes: Array.isArray(p?.fontes) ? p.fontes.map(texto) : [], ...(Number.isInteger(p?.ordem) ? { ordem: p.ordem } : {}),
}));
export const retirar = async (id: string) => mudar((db, u) => retirarPagina(db, u, texto(id)));
export const gravarRegras = async (regras: string) => mudar((db, u) => salvarRegras(db, u, texto(regras)));
export const aprovar = async () => mudar(aprovarEstrutura);
