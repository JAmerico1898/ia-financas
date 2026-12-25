import { after } from "next/server";
import { banco } from "@/lib/banco";
import { clienteDoClaude } from "@/lib/claude";
import { proporEstrutura } from "@/lib/estrutura";
import { usuarioAtual } from "@/lib/sessao";

export const maxDuration = 300;

export async function POST() {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Entre de novo.", { status: 401 });
  const trabalho = proporEstrutura(await banco(), clienteDoClaude(), usuario.id);
  after(() => trabalho.catch(() => {})); // se o aluno sai, a proposta é salva mesmo assim
  return Response.json(await trabalho);
}
