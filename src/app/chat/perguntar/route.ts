import { after } from "next/server";
import { banco } from "@/lib/banco";
import { perguntar, type Resposta } from "@/lib/chat";
import { clienteDoClaude } from "@/lib/claude";
import { coberturaDe } from "@/lib/cobertura";
import { usuarioAtual } from "@/lib/sessao";

export const maxDuration = 300;

export async function POST(pedido: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Entre de novo.", { status: 401 });
  const corpo = await pedido.json().catch(() => null) as { pergunta?: unknown } | null;
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  if (typeof corpo?.pergunta !== "string" || !cobertura) return new Response("Pedido inválido.", { status: 400 });
  const trabalho = perguntar(db, clienteDoClaude(), usuario.id, cobertura, corpo.pergunta).catch((erro): Resposta => {
    console.error("Falha ao responder no chat:", erro instanceof Error ? erro.constructor.name : "erro desconhecido");
    return { ok: false, aviso: "O app não conseguiu salvar a resposta. Recarregue e confira antes de tentar de novo." };
  });
  // Se o aluno fecha a página, a resposta paga é salva mesmo assim.
  after(() => trabalho);
  return Response.json(await trabalho, { headers: { "cache-control": "no-store" } });
}
