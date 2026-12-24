// O Excel, com as abas da skill "comparaveis" do encontro 2. A aba Comparáveis só tem fórmulas.
import ExcelJS from "exceljs";
import type { Cobertura } from "./cobertura.ts";
import type { Release } from "./comparaveis.ts";
import { indicadoresDe, comUnidade } from "./comparaveis-indicadores.ts";
import { dia, REGRAS } from "./comparaveis-leitura.ts";
import { brutosDe, tabelaDe, valeNaPlanilha, type Celula, type Formato } from "./comparaveis-planilha.ts";
import { observacoesDe } from "./numeros.ts";
import { hoje } from "./texto.ts";

const FORMATOS: Record<Formato, string> = { numero: "#,##0.0", percentual: "0.0%", vezes: '0.00"x"' };
const SITUACOES = { pendente: "NÃO CONFIRMADO", confirmado: "Confirmado pelo aluno", corrigido: "Corrigido pelo aluno", descartado: "Descartado pelo aluno", ausente: "Não informado no release" };
const AZUL = "FF1F3A5F";
const comFormula = (c: Celula) => ({ formula: c.formula, result: c.valor });

function aba(livro: ExcelJS.Workbook, nome: string, larguras: number[], cabecalho?: string[]) {
  const folha = livro.addWorksheet(nome, cabecalho && { views: [{ state: "frozen", xSplit: nome === "Comparáveis" ? 1 : 0, ySplit: 1 }] });
  larguras.forEach((l, i) => { folha.getColumn(i + 1).width = l; });
  if (cabecalho) titulos(folha, cabecalho);
  return folha;
}

function titulos(folha: ExcelJS.Worksheet, cabecalho: string[]) {
  folha.addRow(cabecalho).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
    c.alignment = { wrapText: true, vertical: "middle" };
  });
}

const quebrar = (folha: ExcelJS.Worksheet) => folha.eachRow((linha) => linha.eachCell((c) => { c.alignment = { ...c.alignment, wrapText: true, vertical: c.alignment?.vertical ?? "top" }; }));

export async function paraExcel(c: Cobertura, releases: Release[]): Promise<Uint8Array<ArrayBuffer>> {
  const indicadores = indicadoresDe(c.setor.id);
  const brutos = brutosDe(c, releases), tabela = tabelaDe(c, brutos);
  const lidos = releases.filter((r) => r.leitura).sort((a, b) => Number(a.lido_em) - Number(b.lido_em));
  const empresaDe = (r: Release) => c.empresas.find((e) => e.codigo === r.empresa)!;
  const numeros = lidos.flatMap((r) => indicadores.flatMap((i) => (r.numeros[i.id] ? [{ r, i, n: r.numeros[i.id] }] : [])));
  const pendentes = numeros.filter(({ n }) => n.situacao === "pendente").length;

  const livro = new ExcelJS.Workbook();
  livro.creator = "Oficina de IA para Finanças";
  livro.calcProperties.fullCalcOnLoad = true;

  const leiame = aba(livro, "Leia-me", [120]);
  const dadosBrutos = aba(livro, "Dados brutos", [24, 44, 14, 44, 50, 26, 70], ["Empresa", "Indicador", "Valor", "Tipo de fonte", "Endereço do documento", "Página", "Observação"]);
  for (const b of brutos) dadosBrutos.addRow([b.empresa, b.indicador, b.valor, b.fonte, b.endereco, b.pagina, b.observacao]).getCell(3).numFmt = "#,##0.0##";
  quebrar(dadosBrutos);

  const comparaveis = aba(livro, "Comparáveis", [24, ...tabela.colunas.map(() => 17)], ["Empresa", ...tabela.colunas.map((x) => x.titulo)]);
  const formatar = (linha: ExcelJS.Row) => tabela.colunas.forEach((x, i) => { Object.assign(linha.getCell(i + 2), { numFmt: FORMATOS[x.formato], alignment: { horizontal: "right" } }); });
  for (const l of tabela.linhas) formatar(comparaveis.addRow([l.nome, ...l.celulas].map(comFormula)));
  comparaveis.addRow([]);
  const mediana = comparaveis.addRow(["Mediana", ...tabela.medianas.map((m) => m && comFormula(m))]);
  formatar(mediana);
  mediana.font = { bold: true };
  let digitadas = 0;
  comparaveis.eachRow((linha, n) => { if (n > 1) linha.eachCell((celula, coluna) => { if (coluna > 1 && celula.type !== ExcelJS.ValueType.Formula) digitadas++; }); });

  const definicoes = aba(livro, "Definições", [36, 80, 80], ["Indicador", "Definição usada nesta planilha", "Cuidado ao comparar"]);
  definicoes.addRows([
    ["Receita líquida calculada", "Conta 3.01 da demonstração entregue à CVM", "Critério contábil: em concessões, inclui receita de construção"],
    ["EBITDA calculado", "EBIT (conta 3.05) mais depreciação e amortização (conta 7.04.01), pela CVM. Sem depreciação informada, aparece “não disponível”", "Não exclui itens que a empresa considera não recorrentes"],
    ["Margem EBITDA calculada", "EBITDA calculado dividido pela receita líquida calculada", "Não misture com EBITDA ou receita ajustados"],
    ["Dívida líquida calculada", "Empréstimos e financiamentos de curto e longo prazo, menos caixa e aplicações financeiras, pela CVM", "Não inclui derivativos nem créditos, que a empresa pode considerar"],
    ["Dívida líquida ÷ EBITDA calculada", "Dívida líquida calculada dividida pelo EBITDA calculado. Com EBITDA zero ou negativo, “não se aplica”; com dívida líquida negativa, “caixa líquido”", "Costuma diferir do índice informado"],
    ["Calculado − informado", "Número calculado com a CVM menos o que a empresa informa no release", "Diferença não é erro: em geral, são critérios diferentes. Procure o motivo no release"],
    ["Investimentos ÷ receita calculada", "Investimentos informados divididos pela receita líquida calculada", "Junta um número do release e um da CVM"],
    ["Lucro líquido", "Conta 3.11 da demonstração entregue à CVM", "No consolidado, inclui a parte dos sócios minoritários"],
    ...indicadores.map((i) => [comUnidade(i), i.definicao, i.cuidado]),
  ]);
  quebrar(definicoes);

  const conferencia = aba(livro, "Conferência", [24, 44, 24, 24, 24, 14, 80, 18]);
  const secao = (titulo: string) => { conferencia.addRow([titulo]).font = { bold: true, size: 13, color: { argb: AZUL } }; };
  secao("1. Números do release, conferidos um por um");
  if (numeros.length) {
    titulos(conferencia, ["Empresa", "Indicador", "Lido pelo Claude", "Valor na planilha", "Situação", "Página lida", "Trecho do documento", "Conferido em"]);
    for (const { r, i, n } of numeros) {
      const linha = brutos.findIndex((b) => b.empresa === empresaDe(r).nome && b.indicador === comUnidade(i)) + 2;
      conferencia.addRow([empresaDe(r).nome, comUnidade(i), n.lido, { formula: `IF('Dados brutos'!C${linha}="","",'Dados brutos'!C${linha})`, result: valeNaPlanilha(n) ?? "" }, SITUACOES[n.situacao], n.pagina_lida, n.trecho, n.conferido_em && new Date(n.conferido_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })]).getCell(4).numFmt = "#,##0.0##";
    }
  } else conferencia.addRow(["Nenhum release foi lido."]);
  conferencia.addRow([]);
  secao("2. Calculado com a CVM e informado pela empresa");
  titulos(conferencia, ["Empresa", "Indicador", "Calculado", "Informado", "Bate? (até 1%)"]);
  tabela.linhas.forEach((l, i) => {
    for (const [nome, calculado, informado, formato] of [["Receita líquida", "B", "C", "numero"], ["EBITDA", "E", "F", "numero"], ["Dívida líquida", "I", "J", "numero"], ["Dívida líquida ÷ EBITDA", "L", "M", "vezes"]] as const) {
      const valor = (coluna: string) => l.celulas[coluna.charCodeAt(0) - 66].valor;
      const x = valor(calculado), y = valor(informado), L = conferencia.rowCount + 1;
      const bate = typeof x !== "number" || typeof y !== "number" ? "sem os dois números" : Math.abs(x - y) <= Math.abs(x) * 0.01 ? "Sim" : "DIVERGÊNCIA";
      const linha = conferencia.addRow([
        { formula: `'Comparáveis'!A${i + 2}`, result: l.nome.valor }, nome, { formula: `'Comparáveis'!${calculado}${i + 2}`, result: x }, { formula: `'Comparáveis'!${informado}${i + 2}`, result: y },
        { formula: `IF(COUNT(C${L},D${L})<2,"sem os dois números",IF(ABS(C${L}-D${L})<=ABS(C${L})*0.01,"Sim","DIVERGÊNCIA"))`, result: bate },
      ]);
      linha.getCell(3).numFmt = linha.getCell(4).numFmt = FORMATOS[formato];
    }
  });
  conferencia.addRow([]);
  secao("3. Células de Comparáveis que não são fórmula");
  conferencia.addRow([digitadas ? `${digitadas} células: a planilha não está pronta.` : "Nenhuma, quando o app gerou o arquivo."]);
  quebrar(conferencia);

  const prompts = aba(livro, "Prompts", [8, 110, 60], ["Ordem", "Prompt", "Resultado"]);
  prompts.addRow([1, "Sem prompt: o app montou a tabela com os dados abertos da CVM.", `${c.empresas.length} empresas`]);
  lidos.forEach((r, i) => prompts.addRow([i + 2, `${REGRAS}\n\n${r.pedido}`, `${r.arquivo}, ${r.paginas} ${r.paginas === 1 ? "página" : "páginas"}`]));
  quebrar(prompts);

  const vazios = brutos.filter((b) => b.valor === null);
  const semRelease = c.empresas.filter((e) => !lidos.some((r) => r.empresa === e.codigo));
  const linhas: string[] = [
    `Planilha de comparáveis: ${c.setor.nome}`,
    pendentes ? `ESTA PLANILHA NÃO ESTÁ PRONTA: ${pendentes === 1 ? "1 número lido pelo Claude ainda não foi confirmado e está vazio" : `${pendentes} números lidos pelo Claude ainda não foram confirmados e estão vazios`}.` : "Todo número lido pelo Claude foi confirmado, corrigido ou descartado pelo aluno.",
    `Período: ${c.empresas.map((e) => `${e.nome}, de ${dia(e.inicio)} a ${dia(e.fim)}`).join("; ")}.`,
    `Valores em R$ milhões, salvo indicação na coluna. Levantados em ${hoje()}.`,
    "“Calculado” sai das contas padronizadas da CVM, com a mesma fórmula para todas as empresas. “Informado” é o que a empresa divulga no release, no critério dela. Os dois podem estar certos.",
    "A aba Comparáveis só tem fórmulas: mude um número em Dados brutos e ela recalcula.",
    "Em Dados brutos, a coluna Página traz a página do arquivo PDF ou a conta da CVM.",
    ...observacoesDe(c.empresas).map((o) => `Antes de comparar: ${o}`),
    ...(semRelease.length ? [`Sem release lido, com os números informados em branco: ${semRelease.map((e) => e.nome).join(", ")}.`] : []),
    ...vazios.filter((b) => !semRelease.some((e) => e.nome === b.empresa)).map((b) => `Em branco: ${b.empresa}, ${b.indicador}. ${b.observacao}`),
  ];
  leiame.addRows(linhas.map((l) => [l]));
  quebrar(leiame);
  leiame.getRow(1).font = { bold: true, size: 14, color: { argb: AZUL } };
  if (pendentes) leiame.getRow(2).font = { bold: true, color: { argb: "FFB00020" } };

  return new Uint8Array(await livro.xlsx.writeBuffer());
}
