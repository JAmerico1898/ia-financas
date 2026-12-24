import type { Responder } from "../claude.ts";

// O que o Claude simulado responde aos pedidos deste módulo; null se o pedido não é dele.
export const responder: Responder = (texto) => {
  if (!texto.includes("Documento de resultados da empresa")) return null;
  return {
    tipo: "completa", texto: "", demora: 1500, uso: { input_tokens: 6000, output_tokens: 400 },
    blocos: [
      { texto: "receita: 52.073.804 | R$ mil | contábil | Receita líquida 52.073.804", citacoes: [{ bloco: 0, cited_text: "x" }] },
      { texto: "\nebitda: 12.190 | R$ milhões | ajustado | EBITDA ajustado de R$ 12.190 milhões", citacoes: [{ bloco: 0, cited_text: "x" }] },
      { texto: "\ndivida: 41.926 | R$ bilhões | covenant | Dívida líquida de 41.926", citacoes: [{ bloco: 1, cited_text: "x" }] },
      { texto: "\nalavancagem: 2,6x | x | covenant | Dívida líquida/EBITDA de 2,6x", citacoes: [{ bloco: 1, cited_text: "x" }] },
      { texto: "\ninvestimentos: 99.999 | R$ milhões | | Investimentos de R$ 99.999 milhões" },
      { texto: "\nenergia-dec: não informado | só por distribuidora\nenergia-fec: não informado | só por distribuidora" },
    ],
  };
};
