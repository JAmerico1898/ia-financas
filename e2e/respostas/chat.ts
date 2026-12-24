import type { Responder } from "../claude.ts";

const uso = { input_tokens: 300, cache_creation_input_tokens: 8000, output_tokens: 200 };

// O que o Claude simulado responde aos pedidos deste módulo; null se o pedido não é dele.
export const responder: Responder = (texto, pedido) => {
  if (pedido.model !== "claude-haiku-5-5" || !texto.includes("<pergunta>")) return null;
  const pergunta = texto.split("<pergunta>").at(-1)!;
  if (pergunta.includes("FALHE")) return { tipo: "erro", status: 400 };
  if (pergunta.includes("Copa")) return { tipo: "completa", texto: "FORA: nenhuma", uso };
  if (pergunta.includes("câmbio")) return { tipo: "completa", texto: "FORA: drivers", uso };
  if (pergunta.includes("piada")) return { tipo: "completa", texto: "Era uma vez um balanço que não fechava.", uso };
  return { tipo: "completa", texto: "", uso, demora: 1500, blocos: [
    { texto: "A **ANEEL** regula a distribuição", citacoes: [{ bloco: 0, cited_text: "ANEEL" }] },
    { texto: ". Veja [este site](https://exemplo.com)." },
  ] };
};
