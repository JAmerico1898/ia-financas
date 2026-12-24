import { after } from "next/server";
import { banco } from "@/lib/banco";
import { clienteDoClaude } from "@/lib/claude";
import { usuarioAtual } from "@/lib/sessao";
import { ACOES, trabalhar, type Feito } from "@/lib/skill";

export const maxDuration = 300;

// Responde uma linha de JSON por evento: {busca}, {texto}, com {lado} no teste, e, no fim, {ok, aviso}.
export async function POST(pedido: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Entre de novo.", { status: 401 });
  const corpo = await pedido.json().catch(() => null) as { acao?: unknown; texto?: unknown } | null;
  const acao = ACOES.find((a) => a === corpo?.acao);
  if (!acao || typeof corpo?.texto !== "string") return new Response("Pedido inválido.", { status: 400 });
  const { texto } = corpo;
  const db = await banco();

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>(undefined, { highWaterMark: Infinity }, { highWaterMark: Infinity });
  const saida = writable.getWriter();
  // Se o aluno fecha a página, ninguém lê a resposta, mas o trabalho segue e é salvo.
  const enviar = (dados: object) => { saida.write(new TextEncoder().encode(`${JSON.stringify(dados)}\n`)).catch(() => {}); };
  const trabalho = (async () => {
    let fim: Feito;
    try {
      fim = await trabalhar(db, clienteDoClaude(), usuario.id, acao, texto, enviar);
    } catch (erro) {
      console.error("Falha na skill:", erro instanceof Error ? erro.constructor.name : "erro desconhecido");
      fim = { ok: false, aviso: "O app não conseguiu salvar. Recarregue e confira antes de tentar de novo." };
    }
    enviar(fim);
    await saida.close().catch(() => {});
  })();
  after(() => trabalho);
  return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
