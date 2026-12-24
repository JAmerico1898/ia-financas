import type { Responder } from "../claude.ts";

const criterio = (n: number, teste: string, resultado: string) => `${n}. Critério ${n}\nTeste: ${teste}\nResultado esperado: ${resultado}`;
const SPEC = `## 1. Objetivo e público

Somar dois números, para quem está aprendendo.

## 2. Conteúdo

Dois campos.

## 3. Telas ou partes

Uma tela, com o botão "Somar".

## 4. Regras

- Campo com texto: mostrar "valor inválido".

## 5. Fora do escopo

Login e chat.

## 6. Critérios de aceite

${[criterio(1, "abrir o app", "aparece o título Somador"), criterio(2, "digitar 2 e 3 e clicar em Somar", "aparece 5"), criterio(3, "digitar 0 e 0 e clicar em Somar", "aparece 0"), criterio(4, "digitar abc e 3 e clicar em Somar", 'aparece "valor inválido"'), criterio(5, "digitar 10 e 5 e clicar em Somar", "aparece 15")].join("\n\n")}`;

const pagina = (conta: string, extra = "") => `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Somador</title>
<style>body { font-family: sans-serif; padding: 1rem; color: #111; background: #fff }</style></head>
<body><main><h1>Somador</h1>
<label>Primeiro <input id="a"></label> <label>Segundo <input id="b"></label> <button type="button" id="somar">Somar</button>
<p id="total"></p></main><footer>Uso didático. Não é recomendação de investimento.</footer>
<script>
document.getElementById("somar").onclick = () => {
  const a = document.getElementById("a").value, b = document.getElementById("b").value;
  document.getElementById("total").textContent = isNaN(a) || isNaN(b) ? "valor inválido" : ${conta};
};
${extra}
</script></body></html>`;

// Escondido de propósito: passa pela conferência do código, e só a área isolada o segura.
const ESCONDIDO = `(async () => { const u = document.getElementById("total"); try { await window["fet" + "ch"]("http://127.0.0.1:3211/fuga"); u.textContent = "saiu"; } catch { u.textContent = "preso"; } })();`;

// O que o Claude simulado responde aos pedidos deste módulo; null se o pedido não é dele.
export const responder: Responder = (texto, pedido) => {
  if (!String(pedido.system).startsWith("Você ajuda um aluno que não programa a especificar")) return null;
  const responda = (resposta: string, parada?: string) => ({ tipo: "completa" as const, texto: resposta, uso: { input_tokens: 2000, output_tokens: 2000 }, demora: 300, parada });
  if (texto.includes("Construa o app.")) return responda(pagina("a + b"));
  if (texto.includes("estes critérios falharam")) return responda(pagina("Number(a) + Number(b)"));
  if (texto.includes("Faça só a mudança pedida")) return texto.includes("CORTE") ? responda(pagina("0").slice(0, 400), "max_tokens") : responda(pagina("Number(a) + Number(b)", ESCONDIDO));
  if (texto.includes("Mostre o plano")) return responda("1. Criar a página\n2. Somar\n3. Tratar texto");
  if (texto.includes("Diga se dá para testar")) return responda("1: OK\n2: OK\n3: OK\n4: OK\n5: OK");
  if (texto.includes("Escreva o spec do app")) return responda(SPEC);
  if (texto.includes("login e chat")) return responda("RECUSA: Login e chat precisam de um servidor, e o app é uma página só.\nVERSÃO MENOR: Um somador de uma página, sem contas de usuário.");
  return responda(texto.includes("Resposta:") ? "PRONTO" : "PERGUNTA: Quem vai usar o somador?");
};
