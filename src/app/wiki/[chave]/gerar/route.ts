import { after } from "next/server";
import { banco, bancoLocal } from "@/lib/banco";
import { clienteDoClaude } from "@/lib/claude";
import { coberturaDe } from "@/lib/cobertura";
import { ehDossie } from "@/lib/dossie";
import { marcarForaDoAr } from "@/lib/links";
import { usuarioAtual } from "@/lib/sessao";
import { gerar, type Gerada, type Modo } from "@/lib/wiki";

export const maxDuration = 300;

const MODOS: Modo[] = ["gerar", "revisar", "pesquisar"];

// Responde uma linha de JSON por evento: {busca}, {texto} e, no fim, {ok, aviso}.
export async function POST(pedido: Request, { params }: { params: Promise<{ chave: string }> }) {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Entre de novo.", { status: 401 });
  const { chave } = await params;
  const corpo = await pedido.json().catch(() => null) as { modo?: unknown; pedido?: unknown } | null;
  const modo = MODOS.find((m) => m === corpo?.modo);
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  if (!modo || typeof corpo?.pedido !== "string" || !cobertura || !ehDossie(chave)) return new Response("Pedido inválido.", { status: 400 });
  const texto = corpo.pedido;

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>(undefined, { highWaterMark: Infinity }, { highWaterMark: Infinity });
  const saida = writable.getWriter();
  // Se o aluno fecha a página, ninguém lê a resposta, mas o trabalho segue e a página é salva.
  const enviar = (dados: object) => { saida.write(new TextEncoder().encode(`${JSON.stringify(dados)}\n`)).catch(() => {}); };
  const trabalho = (async () => {
    let fim: Gerada;
    try {
      fim = await gerar(db, clienteDoClaude(), usuario.id, cobertura, chave, { modo, pedido: texto }, enviar, bancoLocal() ? undefined : (fontes, conferidas) => marcarForaDoAr(fontes, fetch, conferidas));
    } catch (erro) {
      console.error("Falha ao gerar a página:", erro instanceof Error ? erro.constructor.name : "erro desconhecido");
      fim = { ok: false, aviso: "O app não conseguiu salvar a página. Recarregue e confira antes de tentar de novo." };
    }
    enviar(fim);
    await saida.close().catch(() => {});
  })();
  after(() => trabalho);
  return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
