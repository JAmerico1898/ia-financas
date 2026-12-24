import { after } from "next/server";
import { ETAPAS, pedir, type Feita } from "@/lib/app";
import { banco } from "@/lib/banco";
import { clienteDoClaude } from "@/lib/claude";
import { coberturaDe } from "@/lib/cobertura";
import { usuarioAtual } from "@/lib/sessao";

export const maxDuration = 300;

// Responde uma linha de JSON por evento: {texto} e, no fim, {ok, aviso}.
export async function POST(pedido: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Entre de novo.", { status: 401 });
  const corpo = await pedido.json().catch(() => null) as { etapa?: unknown; revisao?: unknown; texto?: unknown; comDados?: unknown } | null;
  const etapa = ETAPAS.find((e) => e === corpo?.etapa);
  const revisao = Number(corpo?.revisao);
  if (!etapa || !Number.isInteger(revisao) || revisao < 0 || revisao > 1e9 || typeof corpo?.texto !== "string") return new Response("Pedido inválido.", { status: 400 });
  const texto = corpo.texto;
  const db = await banco();
  const cobertura = etapa === "ideia" && corpo.comDados === true ? await coberturaDe(db, usuario.id) : null;

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>(undefined, { highWaterMark: Infinity }, { highWaterMark: Infinity });
  const saida = writable.getWriter();
  // Se o aluno fecha a página, ninguém lê a resposta, mas o trabalho segue e é salvo.
  const enviar = (dados: object) => { saida.write(new TextEncoder().encode(`${JSON.stringify(dados)}\n`)).catch(() => {}); };
  const trabalho = (async () => {
    let fim: Feita;
    try {
      fim = await pedir(db, clienteDoClaude(), usuario.id, { etapa, revisao, texto, cobertura }, enviar);
    } catch (erro) {
      console.error("Falha no Meu App:", erro instanceof Error ? erro.constructor.name : "erro desconhecido");
      fim = { ok: false, aviso: "O app não conseguiu salvar o trabalho. Recarregue e confira antes de tentar de novo." };
    }
    enviar(fim);
    await saida.close().catch(() => {});
  })();
  after(() => trabalho);
  return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
