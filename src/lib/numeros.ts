// As linhas da tabela "Números", iguais na tela e no que o Claude recebe.
import { avisos, indicadores, type Empresa } from "./cvm.ts";
import { milhoes } from "./formato.ts";

export const LINHAS: [string, (e: Empresa) => string][] = [
  ["Receita líquida", (e) => milhoes(e.receita)],
  ["EBIT", (e) => milhoes(e.ebit)],
  ["Depreciação e amortização", (e) => milhoes(e.da)],
  ["EBITDA contábil", (e) => { const { ebitda } = indicadores(e); return ebitda === null ? "não disponível" : milhoes(ebitda); }],
  ["Margem EBITDA", (e) => { const { margem } = indicadores(e); return margem === null ? "não disponível" : `${milhoes(margem * 100)}%`; }],
  ["Resultado financeiro", (e) => milhoes(e.financeiro)],
  ["IR e CSLL (positivo é crédito)", (e) => milhoes(e.impostos)],
  ["Lucro líquido", (e) => milhoes(e.lucro)],
  ["Dívida bruta", (e) => milhoes(e.dividaBruta)],
  ["Dívida líquida", (e) => milhoes(e.dividaLiquida)],
  ["Dívida líquida ÷ EBITDA", (e) => { const { alavancagem } = indicadores(e); return typeof alavancagem === "number" ? `${milhoes(alavancagem)}x` : alavancagem; }],
];

export const observacoesDe = (empresas: Empresa[]) => empresas.flatMap((e) => avisos(e).map((a) => `${e.nome}: ${a}`));

export const tabelaEmMarkdown = (empresas: Empresa[]) => [
  `| Indicador | ${empresas.map((e) => e.nome).join(" | ")} |`,
  `|---|${empresas.map(() => "---|").join("")}`,
  ...LINHAS.map(([rotulo, valor]) => `| ${rotulo} | ${empresas.map(valor).join(" | ")} |`),
].join("\n");
