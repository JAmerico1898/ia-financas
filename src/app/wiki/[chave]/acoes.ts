"use server";

import { revalidatePath } from "next/cache";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { acharPagina } from "@/lib/paginas";
import { exigirUsuario } from "@/lib/sessao";
import { concluir, editar, voltar } from "@/lib/wiki";

type Mudanca = (onde: [Awaited<ReturnType<typeof banco>>, string, string, string]) => Promise<string | null>;

// O aluno e o setor vêm da sessão, nunca do navegador.
async function mudar(chave: string, mudanca: Mudanca): Promise<string | null> {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  if (!cobertura || !acharPagina(cobertura, String(chave))) return "Esta página não faz parte da sua cobertura.";
  const erro = await mudanca([db, usuario.id, cobertura.setor.id, String(chave)]);
  if (!erro) revalidatePath("/wiki", "layout");
  return erro;
}

const inteiro = (v: unknown) => (Number.isInteger(v) && Number(v) > 0 && Number(v) < 1e6 ? Number(v) : 0);

export const salvarTexto = async (chave: string, versao: number, texto: string) => mudar(chave, (onde) => editar(...onde, inteiro(versao), String(texto)));
export const voltarVersao = async (chave: string, numero: number) => mudar(chave, (onde) => voltar(...onde, inteiro(numero)));
export const salvarConclusao = async (chave: string, versao: number, conclusao: string, aprovar: boolean) => mudar(chave, (onde) => concluir(...onde, inteiro(versao), String(conclusao), aprovar === true));
