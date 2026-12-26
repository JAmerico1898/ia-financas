// O Claude simulado do percurso no navegador: responde conforme o pedido, sem custo.
import { claudeSimulado, type Bloco, type Resposta } from "../testes/claude-simulado.ts";
import { responder as comparaveis } from "./respostas/comparaveis.ts";
import { responder as contrato } from "./respostas/contrato.ts";
import { responder as chat } from "./respostas/chat.ts";
import { responder as skill } from "./respostas/skill.ts";
import { responder as app } from "./respostas/app.ts";
import { responder as cerebro } from "./respostas/cerebro.ts";

// texto: tudo o que o aluno e o app escreveram no pedido, sem o system.
export type Responder = (texto: string, pedido: Record<string, unknown>) => Resposta | null;

const uso = { input_tokens: 6, cache_creation_input_tokens: 36_000, output_tokens: 3000, buscas: 4 };
await claudeSimulado(3211, (pedido) => {
  const conteudos = (pedido.messages as { content: string | { type: string; text?: string }[] }[]).map((m) => m.content);
  const texto = conteudos.map((c) => (typeof c === "string" ? c : c.map((b) => b.text ?? "").join("\n"))).join("\n");
  for (const responder of [cerebro, comparaveis, contrato, chat, skill, app]) {
    const r = responder(texto, pedido);
    if (r) return r;
  }
  if (texto.includes("FALHE")) return { tipo: "erro", status: 400 };
  if (texto.startsWith("Escreva o dossiê")) return { tipo: "completa", texto: "", demora: 500, uso, blocos: [{ texto: "Vou pesquisar." }, { busca: true }, { texto: "# Equatorial: dossiê\n\n## Como a empresa ganha dinheiro\n\nPela tarifa.\n\n## Números e pares\n\n| Indicador | Equatorial |\n|---|---|\n| Receita | 52.073,8 [CVM] |\n\n## Riscos\n\n" }, { texto: "Juros altos em 2026", citacoes: [{ url: "https://www.bcb.gov.br", title: "BCB", cited_text: "Juros." }] }, { texto: ". O consumo cresceu 3% em 2025. Prazo de 2027: [sem fonte]." }] };
  if (!pedido.tools) return { tipo: "completa", texto: "# Visão do setor\n\nA distribuição subiu 5% em 2025 [1].", uso: { input_tokens: 8000, output_tokens: 1000 } };
  const blocos: Bloco[] = [
    { texto: "Vou pesquisar." }, { busca: true },
    { texto: "# Visão do setor\n\n| Elo | Quem regula |\n|---|---|\n| Distribuição | " }, { texto: "ANEEL", citacoes: [{ url: "https://www.gov.br/aneel", title: "ANEEL", cited_text: "A ANEEL regula a distribuição." }] },
    { texto: " |\n\nA receita da Equatorial foi de 52.073,8 [CVM]. O consumo cresceu 3% em 2025. Prazo de 2027: [sem fonte]." },
  ];
  return { tipo: "completa", texto: "", blocos, uso, demora: 1500 };
});
