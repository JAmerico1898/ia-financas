import { after } from "next/server";
import { banco } from "@/lib/banco";
import { clienteDoClaude } from "@/lib/claude";
import { proporMudancas } from "@/lib/nova-fonte";
import { usuarioAtual } from "@/lib/sessao";

export const maxDuration = 300;

// Uma página por pedido: dez, em um só, passariam do tempo máximo.
export async function POST(pedido: Request, { params }: { params: Promise<{ id: string }> }) {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Entre de novo.", { status: 401 });
  const { id } = await params;
  const corpo = await pedido.json().catch(() => null) as { chave?: unknown } | null;
  const trabalho = proporMudancas(await banco(), clienteDoClaude(), usuario.id, id, typeof corpo?.chave === "string" ? [corpo.chave] : []);
  after(() => trabalho.catch(() => {})); // se o aluno sai, a proposta é salva mesmo assim
  return Response.json(await trabalho);
}
