import { after } from "next/server";
import { banco } from "@/lib/banco";
import { clienteDoClaude } from "@/lib/claude";
import { planejar } from "@/lib/nova-fonte";
import { usuarioAtual } from "@/lib/sessao";

export const maxDuration = 300;

export async function POST(pedido: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Entre de novo.", { status: 401 });
  const corpo = await pedido.json().catch(() => null) as { fonteId?: unknown } | null;
  const trabalho = planejar(await banco(), clienteDoClaude(), usuario.id, typeof corpo?.fonteId === "string" ? corpo.fonteId : "");
  after(() => trabalho.catch(() => {})); // se o aluno sai, o plano é salvo mesmo assim
  return Response.json(await trabalho);
}
