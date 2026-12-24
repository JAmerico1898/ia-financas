import type { Responder } from "../claude.ts";

const uso = { input_tokens: 6, cache_creation_input_tokens: 36_000, output_tokens: 3000, buscas: 4 };
const MD = (extra = "") => `---
name: ficha-de-empresa
description: Monta a ficha de uma companhia aberta: receita e dívida. Use quando pedirem a ficha de uma empresa.
---

# Ficha de empresa

## Passos
1. Ache o release anual.${extra}

## Regras
- Mostre também o EBITDA contábil.

## Conferência obrigatória
- [ ] Todo número tem fonte.
- [ ] O EBITDA contábil aparece.

## O que esta skill não faz
- Não estima números.`;

// O que o Claude simulado responde aos pedidos deste módulo; null se o pedido não é dele.
export const responder: Responder = (texto, pedido) => {
  const regras = String(pedido.system);
  const daSkill = regras.startsWith("Você transforma um trabalho já feito em uma skill");
  if (!daSkill && !regras.startsWith("Você faz uma tarefa de análise para um aluno")) return null;
  if (texto.includes("FALHE")) return { tipo: "erro", status: 400 };
  if (daSkill) return { tipo: "completa", texto: MD(texto.includes("MUDANÇA PEDIDA") ? "\n2. Refaça a conta da dívida." : ""), uso: { input_tokens: 9000, output_tokens: 2000 }, demora: 500 };
  const lado = regras.includes("<skill>") ? "com EBITDA contábil" : "simples";
  const titulo = texto.includes("CORREÇÃO") ? "# Ficha corrigida" : `# Ficha ${lado}`;
  return { tipo: "completa", texto: "", uso, demora: 800, blocos: [{ busca: true }, { texto: `${titulo}\n\n` }, { texto: "Receita de R$ 10 milhões em 2025", citacoes: [{ url: "https://ri.exemplo.com", title: `Release ${lado}`, cited_text: "Receita de 10." }] }, { texto: "." }] };
};
