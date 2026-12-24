"use server";

import { revalidatePath } from "next/cache";
import { apagar, aprovarCriterios, concluir, marcar, salvarCriterios, salvarPlano, salvarSpec, type Falha } from "@/lib/app";
import { MAXIMO_DE_CRITERIOS } from "@/lib/app-limites";
import { guardarTela, verificar, type Verificacao } from "@/lib/app-publicar";
import { banco, type Banco } from "@/lib/banco";
import { exigirUsuario } from "@/lib/sessao";

// O aluno vem da sessão, nunca do navegador.
async function mudar(mudanca: (db: Banco, usuarioId: string) => Promise<string | null>): Promise<string | null> {
  const usuario = await exigirUsuario();
  const erro = await mudanca(await banco(), usuario.id);
  if (!erro) revalidatePath("/meu-app");
  return erro;
}

const inteiro = (v: unknown) => (Number.isInteger(v) && Number(v) >= 0 && Number(v) < 1e9 ? Number(v) : -1);
const texto = (v: unknown) => (typeof v === "string" ? v : "");

export const guardarSpec = async (revisao: number, spec: string) => mudar((db, id) => salvarSpec(db, id, inteiro(revisao), texto(spec)));
export const guardarCriterios = async (revisao: number, criterios: { teste: string; resultado: string }[]) =>
  mudar((db, id) => salvarCriterios(db, id, inteiro(revisao), (Array.isArray(criterios) ? criterios : []).slice(0, MAXIMO_DE_CRITERIOS + 1).map((c) => ({ teste: texto(c?.teste), resultado: texto(c?.resultado) }))));
export const aprovarTestes = async (revisao: number) => mudar((db, id) => aprovarCriterios(db, id, inteiro(revisao)));
export const guardarPlano = async (revisao: number, plano: string, aprovar: boolean) => mudar((db, id) => salvarPlano(db, id, inteiro(revisao), texto(plano), aprovar === true));
export const marcarCriterio = async (revisao: number, indice: number, passou: boolean, falha: Falha | null) =>
  mudar((db, id) => marcar(db, id, inteiro(revisao), inteiro(indice), passou === true ? "passou" : "falhou", falha && { fez: texto(falha.fez), esperava: texto(falha.esperava), viu: texto(falha.viu) }));
export const concluirApp = async (revisao: number, conclusao: string) => mudar((db, id) => concluir(db, id, inteiro(revisao), texto(conclusao)));
export const apagarApp = async () => mudar(apagar);
export const irParaTela = async (caminho: "A" | "B", tela: number) => mudar((db, id) => guardarTela(db, id, caminho === "B" ? "B" : "A", Math.min(Math.max(inteiro(tela), 1), 8)));

export async function verificarPublicacao(repositorio: string, site: string): Promise<Verificacao> {
  const usuario = await exigirUsuario();
  const r = await verificar(await banco(), usuario.id, texto(repositorio), texto(site));
  if ("itens" in r) revalidatePath("/meu-app");
  return r;
}
