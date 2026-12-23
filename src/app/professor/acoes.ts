"use server";

import { refresh } from "next/cache";
import { gerarCodigo, MINUTOS_DO_CODIGO } from "@/lib/acesso";
import { banco } from "@/lib/banco";
import { lerLimite, mudarLimite } from "@/lib/gasto";
import { exigirProfessor } from "@/lib/sessao";
import { cadastrar, listarAlunos, remover } from "@/lib/turma";

export async function cadastrarAlunos(_: string, dados: FormData): Promise<string> {
  await exigirProfessor();
  const r = await cadastrar(await banco(), String(dados.get("emails") ?? ""));
  refresh();
  return [
    `Cadastrados: ${r.novos}.`,
    r.repetidos ? `Já estavam na lista: ${r.repetidos}.` : "",
    r.invalidos.length ? `Não parecem e-mails: ${r.invalidos.join(", ")}.` : "",
  ].filter(Boolean).join(" ");
}

export async function codigoParaAluno(_: string, dados: FormData): Promise<string> {
  await exigirProfessor();
  const db = await banco();
  const aluno = (await listarAlunos(db)).find((a) => a.id === dados.get("id"));
  if (!aluno) return "Aluno não encontrado.";
  return `Código: ${await gerarCodigo(db, aluno.id, "professor")} (vale ${MINUTOS_DO_CODIGO} minutos)`;
}

export async function salvarLimite(_: string, dados: FormData): Promise<string> {
  await exigirProfessor();
  const limite = lerLimite(String(dados.get("limite") ?? ""));
  if (limite === null) return "Escreva um valor de 0 a 200, com até duas casas.";
  await mudarLimite(await banco(), String(dados.get("id")), limite);
  refresh();
  return "Limite salvo.";
}

export async function removerAluno(dados: FormData) {
  await exigirProfessor();
  await remover(await banco(), String(dados.get("id")));
  refresh();
}
