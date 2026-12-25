import { after } from "next/server";
import { banco } from "@/lib/banco";
import { clienteDoClaude } from "@/lib/claude";
import { revisar } from "@/lib/revisar";
import { usuarioAtual } from "@/lib/sessao";

export const maxDuration = 300;

export async function POST() {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Entre de novo.", { status: 401 });
  const trabalho = revisar(await banco(), clienteDoClaude(), usuario.id);
  after(() => trabalho.catch(() => {})); // se o aluno sai, a revisão é salva mesmo assim
  return Response.json(await trabalho);
}
