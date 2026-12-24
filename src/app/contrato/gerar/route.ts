import { after } from "next/server";
import { banco } from "@/lib/banco";
import { clienteDoClaude } from "@/lib/claude";
import { montarQuadro, type Gerado } from "@/lib/contrato";
import { lerAnexo } from "@/lib/contrato-pedido";
import { usuarioAtual } from "@/lib/sessao";

export const maxDuration = 300;

// Responde uma linha de JSON por evento: {obrigacoes} e, no fim, {ok, aviso}.
export async function POST(pedido: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Entre de novo.", { status: 401 });
  const lido = lerAnexo(await pedido.json().catch(() => null));
  if (!lido.ok) return Response.json(lido, { status: 400 });
  const db = await banco();

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>(undefined, { highWaterMark: Infinity }, { highWaterMark: Infinity });
  const saida = writable.getWriter();
  // Se o aluno fecha a página, ninguém lê a resposta, mas o trabalho segue e o quadro é salvo.
  const enviar = (dados: object) => { saida.write(new TextEncoder().encode(`${JSON.stringify(dados)}\n`)).catch(() => {}); };
  const trabalho = (async () => {
    let fim: Gerado;
    try {
      fim = await montarQuadro(db, clienteDoClaude(), usuario.id, lido.anexo, enviar);
    } catch (erro) {
      console.error("Falha ao montar o quadro:", erro instanceof Error ? erro.constructor.name : "erro desconhecido");
      fim = { ok: false, aviso: "O app não conseguiu salvar o quadro. Recarregue e confira antes de tentar de novo." };
    }
    enviar(fim);
    await saida.close().catch(() => {});
  })();
  after(() => trabalho);
  return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
