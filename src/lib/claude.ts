import Anthropic from "@anthropic-ai/sdk";
import type { Banco } from "./banco.ts";
import { dolares } from "./formato.ts";
import { custoDe, encerrar, MAXIMO_DE_SAIDA, reservaPara, reservar, saldoDe, type Modelo, type Trilha, type Uso } from "./gasto.ts";

export const MODELO: Modelo = "claude-sonnet-5-6"; // o padrão; o chat usa o Haiku
const VOLTAS = 3; // a API pode pausar uma resposta longa e pedir que o app continue
const PRAZO = 270_000; // ms; antes dos 300 segundos da Vercel, para haver tempo de registrar o gasto

export type Pedido = { usuarioId: string; trilha: Trilha; etapa: string; system: string; messages: Anthropic.MessageParam[]; buscas?: number; modelo?: Modelo; maximoDeSaida?: number };
export type Evento = { busca: true } | { texto: string }; // o que a tela mostra enquanto a resposta chega
export type Resultado =
  | { ok: true; content: Anthropic.ContentBlock[]; parada: Anthropic.StopReason | null; custo: number }
  | { ok: false; motivo: "sem-saldo" | "falha"; aviso: string };

// O SDK espera e tenta de novo quando a API recusa por excesso de pedidos.
export const clienteDoClaude = () => new Anthropic({ maxRetries: 4 });

const usoDe = (g: Anthropic.Usage): Uso => ({
  entrada: g.input_tokens,
  escrita: g.cache_creation_input_tokens ?? 0,
  leitura: g.cache_read_input_tokens ?? 0,
  saida: g.output_tokens,
  raciocinio: g.output_tokens_details?.thinking_tokens ?? 0,
  buscas: g.server_tool_use?.web_search_requests ?? 0,
});

// A API só informa o uso no fim. Se a resposta cai antes, ele é estimado pelo que chegou:
// 9 mil tokens por busca, como no protótipo, e 3 caracteres por token de texto.
function usoParcial(m: Anthropic.Message): Uso {
  const buscas = m.content.filter((b) => b.type === "web_search_tool_result" && Array.isArray(b.content)).length;
  const letras = m.content.reduce((n, b) => n + (b.type === "text" ? b.text.length : 0), 0);
  const uso = usoDe(m.usage);
  return { ...uso, escrita: uso.escrita + buscas * 9000, saida: Math.max(uso.saida, Math.ceil(letras / 3)), buscas };
}

const somar = (a: Uso, b: Uso): Uso => ({
  entrada: a.entrada + b.entrada, escrita: a.escrita + b.escrita, leitura: a.leitura + b.leitura,
  saida: a.saida + b.saida, raciocinio: a.raciocinio + b.raciocinio, buscas: a.buscas + b.buscas,
});

export async function chamar(db: Banco, cliente: Anthropic, p: Pedido, prazo = PRAZO, aoChegar: (e: Evento) => void = () => {}): Promise<Resultado> {
  const modelo = p.modelo ?? MODELO;
  const reserva = reservaPara(p);
  const chamada = await reservar(db, p.usuarioId, { trilha: p.trilha, etapa: p.etapa, reserva });
  if (!chamada) {
    const { disponivel } = await saldoDe(db, p.usuarioId);
    return { ok: false, motivo: "sem-saldo", aviso: `Esta chamada pode custar até ${dolares(reserva)}, e seu saldo é de ${dolares(disponivel)}. Ela não foi feita. Ler, editar, aprovar e exportar continuam funcionando.` };
  }
  let uso: Uso = { entrada: 0, escrita: 0, leitura: 0, saida: 0, raciocinio: 0, buscas: 0 };
  let chegou: Anthropic.Message | undefined; // o que já chegou da volta em andamento
  const messages = [...p.messages];
  const content: Anthropic.ContentBlock[] = [];
  let parada: Anthropic.StopReason | null = null;
  try {
    const signal = AbortSignal.timeout(prazo);
    for (let volta = 0; volta < VOLTAS; volta++) {
      const stream = cliente.messages.stream({
        model: modelo,
        max_tokens: p.maximoDeSaida ?? MAXIMO_DE_SAIDA,
        output_config: { effort: "medium" },
        system: p.system,
        messages,
        ...(p.buscas ? {
          cache_control: { type: "ephemeral" as const },
          tools: [{ type: "web_search_20260318" as const, name: "web_search" as const, max_uses: p.buscas, allowed_callers: ["direct" as const], user_location: { type: "approximate" as const, country: "BR" } }],
        } : {}),
      }, { signal });
      stream.on("streamEvent", (e, ate) => {
        chegou = ate;
        if (e.type === "content_block_start" && (e.content_block.type === "server_tool_use" || e.content_block.type === "web_search_tool_result")) aoChegar({ busca: true });
        if (e.type === "content_block_delta" && e.delta.type === "text_delta") aoChegar({ texto: e.delta.text });
      });
      const r = await stream.finalMessage();
      chegou = undefined;
      uso = somar(uso, usoDe(r.usage));
      content.push(...r.content);
      parada = r.stop_reason;
      if (parada !== "pause_turn" || custoDe(uso, modelo) > reserva / 2) break;
      messages.push({ role: "assistant", content: r.content });
    }
  } catch (erro) {
    if (chegou) uso = somar(uso, usoParcial(chegou));
    const custo = Math.min(custoDe(uso, modelo), reserva);
    await encerrar(db, chamada, custo ? "interrompida" : "falhou", uso, custo);
    // Só o tipo e o código: a mensagem da API pode repetir trechos do pedido.
    console.error("Falha na chamada ao Claude:", erro instanceof Error ? erro.constructor.name : "erro desconhecido", erro instanceof Anthropic.APIError ? erro.status ?? "" : "");
    return { ok: false, motivo: "falha", aviso: custo ? `O Claude parou no meio da resposta. O trecho gerado custou cerca de ${dolares(custo)}; o resto da reserva voltou ao seu saldo. Tente de novo.` : "O Claude não respondeu. Nada foi descontado do seu saldo. Tente de novo em alguns minutos." };
  }
  const custo = custoDe(uso, modelo);
  await encerrar(db, chamada, "concluida", uso, custo);
  return { ok: true, content, parada, custo };
}
