import { after } from "next/server";
import { banco } from "@/lib/banco";
import { clienteDoClaude } from "@/lib/claude";
import { coberturaDe } from "@/lib/cobertura";
import { lerRelease, type Leitura } from "@/lib/comparaveis";
import { usuarioAtual } from "@/lib/sessao";

export const maxDuration = 300;

const MAXIMO_DO_CORPO = 2_000_000; // bytes; o texto passa por um limite menor em lerAnexo

// Responde uma linha de JSON por evento: {texto} e, no fim, {ok, aviso}.
export async function POST(pedido: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Entre de novo.", { status: 401 });
  if (Number(pedido.headers.get("content-length") ?? 0) > MAXIMO_DO_CORPO) return new Response("Texto grande demais.", { status: 413 });
  const corpo: unknown = await pedido.json().catch(() => null);
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  if (!corpo || !cobertura) return new Response("Pedido inválido.", { status: 400 });

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>(undefined, { highWaterMark: Infinity }, { highWaterMark: Infinity });
  const saida = writable.getWriter();
  // Se o aluno fecha a página, ninguém lê a resposta, mas a leitura segue e os números são salvos.
  const enviar = (dados: object) => { saida.write(new TextEncoder().encode(`${JSON.stringify(dados)}\n`)).catch(() => {}); };
  const trabalho = (async () => {
    let fim: Leitura;
    try {
      fim = await lerRelease(db, clienteDoClaude(), usuario.id, cobertura, corpo, enviar);
    } catch (erro) {
      console.error("Falha ao ler o release:", erro instanceof Error ? erro.constructor.name : "erro desconhecido");
      fim = { ok: false, aviso: "O app não conseguiu salvar os números. Recarregue e confira antes de tentar de novo." };
    }
    enviar(fim);
    await saida.close().catch(() => {});
  })();
  after(() => trabalho);
  return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
