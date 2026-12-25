import { after } from "next/server";
import { banco } from "@/lib/banco";
import { clienteDoClaude } from "@/lib/claude";
import { guardarFonte, type TipoDeFonte } from "@/lib/fontes";
import { lerEnvio } from "@/lib/fontes-pedido";
import { guardarDaWeb } from "@/lib/fontes-web";
import { usuarioAtual } from "@/lib/sessao";

export const maxDuration = 300;

// Uma fonte por pedido: um endereço, que o Claude lê, ou o texto que o aluno enviou ou colou. Não é ação do Next porque elas entram uma de cada vez.
export async function POST(pedido: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return new Response("Entre de novo.", { status: 401 });
  const corpo = await pedido.json().catch(() => null);
  const db = await banco();
  const texto = (v: unknown) => (typeof v === "string" ? v : "");
  if (corpo?.daWeb === true) {
    const trabalho = guardarDaWeb(db, clienteDoClaude(), usuario.id, { titulo: texto(corpo.titulo), url: texto(corpo.url), tipo: texto(corpo.tipo) as TipoDeFonte });
    after(() => trabalho.catch(() => {})); // se o aluno sai, a fonte é guardada mesmo assim
    return Response.json(await trabalho);
  }
  const lido = lerEnvio(corpo);
  return Response.json(lido.ok ? await guardarFonte(db, usuario.id, lido.fonte, lido.confirmou) : lido);
}
