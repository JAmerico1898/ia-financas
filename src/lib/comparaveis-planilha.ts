// Os dados brutos e a tabela de comparáveis. Cada célula da tabela leva a fórmula do Excel e o valor dela:
// a tela mostra o valor, e o Excel recebe os dois.
import type { Release, Numero } from "./comparaveis.ts";
import type { Cobertura } from "./cobertura.ts";
import { comUnidade, indicadoresDe, type Indicador } from "./comparaveis-indicadores.ts";
import { dia } from "./comparaveis-leitura.ts";
import { indicadores as calcular, type Empresa } from "./cvm.ts";
import { milhoes } from "./formato.ts";

export type Bruta = { empresa: string; indicador: string; valor: number | null; fonte: string; endereco: string; pagina: string; observacao: string };
export type Formato = "numero" | "percentual" | "vezes";
export type Celula = { formula: string; valor: number | string };
// "doRelease" é o indicador do release que entra na coluna; "mista" junta esse número com os da CVM.
export type Coluna = { titulo: string; formato: Formato; mediana?: boolean; doRelease?: string; mista?: boolean };

// Como o número aparece na tela e na wiki. O Excel recebe o valor inteiro.
export const mostrar = (c: Celula | null, formato: Formato) => {
  if (!c || c.valor === "") return "—";
  if (typeof c.valor === "string") return c.valor;
  if (formato === "percentual") return `${milhoes(c.valor * 100)}%`;
  return formato === "vezes" ? `${c.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x` : milhoes(c.valor);
};

const DA_CVM: [string, string, string, (e: Empresa) => number][] = [
  ["receita-cvm", "Receita líquida", "conta 3.01", (e) => e.receita],
  ["ebit", "EBIT", "conta 3.05", (e) => e.ebit],
  ["da", "Depreciação e amortização", "conta 7.04.01", (e) => e.da],
  ["lucro", "Lucro líquido", "conta 3.11", (e) => e.lucro],
  ["bruta", "Dívida bruta", "contas 2.01.04 e 2.02.01", (e) => e.dividaBruta],
  ["caixa", "Caixa e aplicações financeiras", "contas 1.01.01 e 1.01.02", (e) => Number((e.dividaBruta - e.dividaLiquida).toFixed(6))],
];

export const valeNaPlanilha = (n?: Numero) => (n && (n.situacao === "confirmado" || n.situacao === "corrigido") ? n.valor : null);

function observacaoDe(n: Numero | undefined, r: Release | undefined): string {
  if (!r?.leitura) return "Sem release lido.";
  if (!n) return "Indicador do setor atual, que não foi pedido na leitura deste release.";
  const lido = `o Claude leu “${n.lido}”${n.pagina_lida ? ` na p. ${n.pagina_lida}` : ", e o app não achou o número no texto"}`;
  const criterio = n.criterio ? `Critério: ${n.criterio}.` : "Critério não informado.";
  if (n.situacao === "pendente") return `NÃO CONFIRMADO: ${lido}. Confira no app e baixe de novo.`;
  if (n.situacao === "descartado") return `Descartado na conferência: ${lido}.`;
  if (n.situacao === "ausente") return `Não informado no release.${n.lido ? ` O que o Claude achou: ${n.lido}` : ""}`;
  return n.situacao === "corrigido" ? `${criterio} Corrigido na conferência.` : criterio;
}

// Todas as empresas têm as mesmas linhas, na mesma ordem: é o que faz as referências acertarem.
export function brutosDe(c: Cobertura, releases: Release[]): Bruta[] {
  return c.empresas.flatMap((e) => {
    const r = releases.find((x) => x.empresa === e.codigo);
    const fonte = `CVM, demonstrações de ${dia(e.fim)}, versão ${e.versao}, ${e.consolidado ? "consolidado" : "individual"}`;
    return [
      ...DA_CVM.map(([, nome, conta, valor]): Bruta => ({ empresa: e.nome, indicador: `${nome} (R$ milhões)`, valor: valor(e), fonte, endereco: e.link, pagina: conta, observacao: "Critério: contábil." })),
      ...indicadoresDe(c.setor.id).map((i): Bruta => {
        const n = r?.numeros[i.id], valor = valeNaPlanilha(n);
        return { empresa: e.nome, indicador: comUnidade(i), valor, fonte: r?.leitura ? "Release da empresa" : "", endereco: r?.leitura ? r.endereco || r.arquivo : "", pagina: valor === null ? "" : `p. ${n!.pagina}`, observacao: observacaoDe(n, r) };
      }),
    ];
  });
}

const letra = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letra(Math.floor(i / 26) - 1) + letra(i % 26));
const formatoDe = (i: Indicador): Formato => (i.unidade === "x" ? "vezes" : "numero");

export type Tabela = { colunas: Coluna[]; linhas: { nome: Celula; celulas: Celula[] }[]; medianas: (Celula | null)[] };

export function tabelaDe(c: Cobertura, brutos: Bruta[]): Tabela {
  const doRelease = indicadoresDe(c.setor.id);
  const doSetor = doRelease.slice(5);
  const chaves = [...DA_CVM.map(([chave]) => chave), ...doRelease.map((i) => i.id)];
  const colunas: Coluna[] = [
    { titulo: "Receita líquida calculada (R$ milhões)", formato: "numero" },
    { titulo: "Receita líquida informada (R$ milhões)", formato: "numero", doRelease: "receita" },
    { titulo: "Receita: calculada − informada", formato: "numero", doRelease: "receita", mista: true },
    { titulo: "EBITDA calculado (R$ milhões)", formato: "numero" },
    { titulo: "EBITDA informado (R$ milhões)", formato: "numero", doRelease: "ebitda" },
    { titulo: "EBITDA: calculado − informado", formato: "numero", doRelease: "ebitda", mista: true },
    { titulo: "Margem EBITDA calculada", formato: "percentual", mediana: true },
    { titulo: "Dívida líquida calculada (R$ milhões)", formato: "numero" },
    { titulo: "Dívida líquida informada (R$ milhões)", formato: "numero", doRelease: "divida" },
    { titulo: "Dívida líquida: calculada − informada", formato: "numero", doRelease: "divida", mista: true },
    { titulo: "Dívida líquida ÷ EBITDA calculada", formato: "vezes", mediana: true },
    { titulo: "Dívida líquida ÷ EBITDA informada", formato: "vezes", mediana: true, doRelease: "alavancagem" },
    { titulo: "Dívida líquida ÷ EBITDA: calculada − informada", formato: "vezes", doRelease: "alavancagem", mista: true },
    { titulo: "Investimentos (R$ milhões)", formato: "numero", doRelease: "investimentos" },
    { titulo: "Investimentos ÷ receita calculada", formato: "percentual", mediana: true, doRelease: "investimentos", mista: true },
    { titulo: "Lucro líquido (R$ milhões)", formato: "numero" },
    ...doSetor.map((i): Coluna => ({ titulo: comUnidade(i), formato: formatoDe(i), doRelease: i.id })),
  ];

  const linhas = c.empresas.map((e, indice) => {
    const posicao = (chave: string) => indice * chaves.length + chaves.indexOf(chave);
    const ref = (chave: string) => `'Dados brutos'!C${posicao(chave) + 2}`;
    const ler = (chave: string): Celula => ({ formula: `IF(${ref(chave)}="","",${ref(chave)})`, valor: brutos[posicao(chave)].valor ?? "" });
    const L = indice + 2; // linha na aba Comparáveis
    const menos = (a: string, x: Celula, b: string, y: Celula): Celula => ({ formula: `IF(COUNT(${a}${L},${b}${L})=2,${a}${L}-${b}${L},"")`, valor: typeof x.valor === "number" && typeof y.valor === "number" ? x.valor - y.valor : "" });

    // Os números da CVM sempre existem aqui; as fórmulas também tratam a célula que o aluno apagar.
    const { ebitda, margem, alavancagem } = calcular(e);
    const receita = ler("receita-cvm"), receitaInf = ler("receita"), ebitdaInf = ler("ebitda"), dividaInf = ler("divida"), alavInf = ler("alavancagem"), invest = ler("investimentos");
    const ebitdaCalc: Celula = { formula: `IF(COUNT(${ref("receita-cvm")},${ref("ebit")},${ref("da")})<3,"",IF(AND(${ref("da")}=0,${ref("receita-cvm")}>0),"não disponível",${ref("ebit")}+${ref("da")}))`, valor: ebitda ?? "não disponível" };
    const divida: Celula = { formula: `IF(COUNT(${ref("bruta")},${ref("caixa")})<2,"",${ref("bruta")}-${ref("caixa")})`, valor: e.dividaLiquida };
    const alav: Celula = { formula: `IF(NOT(ISNUMBER(E${L})),E${L},IF(NOT(ISNUMBER(I${L})),"",IF(E${L}<=0,"não se aplica",IF(I${L}<0,"caixa líquido",I${L}/E${L}))))`, valor: alavancagem };
    return {
      nome: { formula: `'Dados brutos'!A${posicao("receita-cvm") + 2}`, valor: e.nome },
      celulas: [
        receita, receitaInf, menos("B", receita, "C", receitaInf),
        ebitdaCalc, ebitdaInf, menos("E", ebitdaCalc, "F", ebitdaInf),
        { formula: `IF(ISNUMBER(E${L}),IF(B${L}>0,E${L}/B${L},""),E${L})`, valor: ebitda === null ? "não disponível" : margem ?? "" },
        divida, dividaInf, menos("I", divida, "J", dividaInf),
        alav, alavInf, menos("L", alav, "M", alavInf),
        invest, { formula: `IF(COUNT(B${L},O${L})=2,IF(B${L}>0,O${L}/B${L},""),"")`, valor: typeof invest.valor === "number" && e.receita > 0 ? invest.valor / e.receita : "" },
        ler("lucro"), ...doSetor.map((i) => ler(i.id)),
      ],
    };
  });

  const medianas = colunas.map((coluna, i): Celula | null => {
    if (!coluna.mediana) return null;
    const faixa = `${letra(i + 1)}2:${letra(i + 1)}${linhas.length + 1}`;
    const n = linhas.map((l) => l.celulas[i].valor).filter((v) => typeof v === "number").sort((a, b) => a - b);
    return { formula: `IF(COUNT(${faixa})=0,"",MEDIAN(${faixa}))`, valor: n.length ? (n[Math.floor((n.length - 1) / 2)] + n[Math.ceil((n.length - 1) / 2)]) / 2 : "" };
  });
  return { colunas, linhas, medianas };
}
