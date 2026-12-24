"use server";

import { revalidatePath } from "next/cache";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { exigirUsuario } from "@/lib/sessao";
import { apagar, avaliar, concluir, editar, marcar, salvarTarefa, voltar, type Campos } from "@/lib/skill";

// O aluno vem da sessão, nunca do navegador.
async function mudar(mudanca: (db: Awaited<ReturnType<typeof banco>>, usuarioId: string) => Promise<string | null>): Promise<string | null> {
  const usuario = await exigirUsuario();
  const erro = await mudanca(await banco(), usuario.id);
  if (!erro) revalidatePath("/skill");
  return erro;
}

const inteiro = (v: unknown) => (Number.isInteger(v) && Number(v) >= 0 && Number(v) < 1e6 ? Number(v) : -1);

export const salvarPasso1 = async (campos: Campos, ficha: string) => mudar(async (db, id) => {
  const limpos = { tarefa: String(campos?.tarefa ?? ""), entra: String(campos?.entra ?? ""), sai: String(campos?.sai ?? ""), confere: String(campos?.confere ?? "") };
  if (!ficha) return salvarTarefa(db, id, limpos);
  const cobertura = await coberturaDe(db, id);
  return cobertura ? salvarTarefa(db, id, limpos, { cobertura, chave: String(ficha) }) : "Essa ficha não está na sua wiki.";
});
export const salvarArquivo = async (versao: number, texto: string) => mudar((db, id) => editar(db, id, inteiro(versao), String(texto)));
export const voltarVersao = async (numero: number) => mudar((db, id) => voltar(db, id, inteiro(numero)));
export const marcarItem = async (teste: number, item: number, marca: string) => mudar((db, id) => marcar(db, id, inteiro(teste), inteiro(item), String(marca)));
export const avaliarTeste = async (teste: number, comparacao: string) => mudar((db, id) => avaliar(db, id, inteiro(teste), String(comparacao)));
export const salvarConclusao = async (versao: number, conclusao: string, aprovar: boolean) => mudar((db, id) => concluir(db, id, inteiro(versao), String(conclusao), aprovar === true));
export const apagarSkill = async () => mudar(apagar);
