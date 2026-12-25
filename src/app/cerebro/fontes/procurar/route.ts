import { after } from "next/server";
import { banco } from "@/lib/banco";
import { clienteDoClaude } from "@/lib/claude";
import { procurar } from "@/lib/fontes-web";
import { usuarioAtual } from "@/lib/sessao";

export const maxDuration = 300;

export async function POST(pedido: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Entre de novo.", { status: 401 });
  const corpo = await pedido.json().catch(() => null);
  const trabalho = procurar(await banco(), clienteDoClaude(), usuario.id, typeof corpo?.pedido === "string" ? corpo.pedido : "");
  after(() => trabalho.catch(() => {})); // se o aluno sai, o gasto é registrado mesmo assim
  return Response.json(await trabalho);
}
