// Servidor local que responde como a API do Claude. Cada chamada consome a próxima resposta da fila.
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import Anthropic from "@anthropic-ai/sdk";

type Uso = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number; buscas?: number; raciocinio?: number };
export type Bloco = { busca: true } | { texto: string; citacoes?: ({ url: string; title: string; cited_text: string } | { bloco: number; cited_text: string })[] };
export type Resposta =
  | { tipo: "completa"; texto: string; blocos?: Bloco[]; uso: Uso; parada?: string; demora?: number }
  | { tipo: "cai-no-meio"; texto: string; entrada: number; buscas: number }
  | { tipo: "trava-no-meio"; texto: string; entrada: number }
  | { tipo: "erro"; status: number };

const enviar = (res: ServerResponse, dados: { type: string } & Record<string, unknown>) => res.write(`event: ${dados.type}\ndata: ${JSON.stringify(dados)}\n\n`);
const inicio = (res: ServerResponse, entrada: number) => {
  res.writeHead(200, { "content-type": "text/event-stream" });
  enviar(res, { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: "claude-sonnet-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: entrada, output_tokens: 1 } } });
};
const busca = (res: ServerResponse, i: number) => {
  enviar(res, { type: "content_block_start", index: i, content_block: { type: "web_search_tool_result", tool_use_id: `srvtoolu_${i}`, content: [{ type: "web_search_result", url: "https://exemplo.com", title: "Exemplo", encrypted_content: "x", page_age: null }] } });
  enviar(res, { type: "content_block_stop", index: i });
};
const escrever = (res: ServerResponse, i: number, texto: string) => {
  enviar(res, { type: "content_block_start", index: i, content_block: { type: "text", text: "" } });
  enviar(res, { type: "content_block_delta", index: i, delta: { type: "text_delta", text: texto } });
};

const escreverBloco = (res: ServerResponse, i: number, b: Bloco) => {
  if ("busca" in b) return busca(res, i);
  escrever(res, i, b.texto);
  for (const c of b.citacoes ?? []) enviar(res, { type: "content_block_delta", index: i, delta: { type: "citations_delta", citation: "bloco" in c ? { type: "content_block_location", document_index: 0, document_title: null, start_block_index: c.bloco, end_block_index: c.bloco + 1, cited_text: c.cited_text } : { type: "web_search_result_location", encrypted_index: "x", ...c } } });
  enviar(res, { type: "content_block_stop", index: i });
};

// "responder" é usado quando a fila está vazia, no percurso pelo navegador.
export async function claudeSimulado(porta = 0, responder?: (pedido: Record<string, unknown>) => Resposta) {
  const fila: Resposta[] = [];
  const pedidos: Record<string, unknown>[] = [];
  const servidor = createServer(async (req, res) => {
    if (req.method === "GET") return void res.end("pronto");
    let corpo = "";
    for await (const parte of req) corpo += parte;
    pedidos.push(JSON.parse(corpo));
    const r = fila.shift() ?? responder?.(pedidos.at(-1)!);
    if (!r || r.tipo === "erro") {
      res.writeHead(r?.status ?? 500, { "content-type": "application/json", "x-should-retry": "false" });
      res.end(JSON.stringify({ type: "error", error: { type: "api_error", message: "erro simulado" } }));
    } else if (r.tipo === "completa") {
      const { buscas = 0, raciocinio = 0, ...uso } = r.uso;
      inicio(res, 10);
      await new Promise((ok) => setTimeout(ok, r.demora ?? 0));
      (r.blocos ?? [{ texto: r.texto }]).forEach((b, i) => escreverBloco(res, i, b));
      enviar(res, { type: "message_delta", delta: { stop_reason: r.parada ?? "end_turn", stop_sequence: null }, usage: { ...uso, output_tokens_details: { thinking_tokens: raciocinio }, server_tool_use: { web_search_requests: buscas } } });
      enviar(res, { type: "message_stop" });
      res.end();
    } else {
      inicio(res, r.entrada);
      const buscas = r.tipo === "cai-no-meio" ? r.buscas : 0;
      for (let i = 0; i < buscas; i++) busca(res, i);
      escrever(res, buscas, r.texto);
      if (r.tipo === "cai-no-meio") setTimeout(() => res.destroy(), 50);
    }
  });
  await new Promise<void>((ok) => servidor.listen(porta, "127.0.0.1", ok));
  return {
    fila,
    pedidos,
    cliente: new Anthropic({ apiKey: "chave-de-teste", baseURL: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}` }),
    fechar: () => { servidor.closeAllConnections(); servidor.close(); },
  };
}
