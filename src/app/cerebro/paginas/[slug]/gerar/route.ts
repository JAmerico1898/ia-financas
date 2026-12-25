import { after } from "next/server";
import { banco } from "@/lib/banco";
import { clienteDoClaude } from "@/lib/claude";
import { escreverPagina, type Gerada } from "@/lib/escrita";
import { usuarioAtual } from "@/lib/sessao";

export const maxDuration = 300;

// Responde uma linha de JSON por evento: {texto} e, no fim, {ok, aviso}.
export async function POST(pedido: Request, { params }: { params: Promise<{ slug: string }> }) {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Entre de novo.", { status: 401 });
  const { slug } = await params;
  const corpo = await pedido.json().catch(() => null) as { modo?: unknown; pedido?: unknown } | null;
  const modo = corpo?.modo === "gerar" || corpo?.modo === "revisar" ? corpo.modo : null;
  if (!modo) return new Response("Pedido inválido.", { status: 400 });
  const texto = typeof corpo?.pedido === "string" ? corpo.pedido : "";
  const db = await banco();

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>(undefined, { highWaterMark: Infinity }, { highWaterMark: Infinity });
  const saida = writable.getWriter();
  // Se o aluno fecha a página, ninguém lê a resposta, mas o trabalho segue e a página é salva.
  const enviar = (dados: object) => { saida.write(new TextEncoder().encode(`${JSON.stringify(dados)}\n`)).catch(() => {}); };
  const trabalho = (async () => {
    let fim: Gerada;
    try {
      fim = await escreverPagina(db, clienteDoClaude(), usuario.id, slug, modo, texto, enviar);
    } catch (erro) {
      console.error("Falha ao escrever a página:", erro instanceof Error ? erro.constructor.name : "erro desconhecido");
      fim = { ok: false, aviso: "O app não conseguiu salvar a página. Recarregue e confira antes de tentar de novo." };
    }
    enviar(fim);
    await saida.close().catch(() => {});
  })();
  after(() => trabalho);
  return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
