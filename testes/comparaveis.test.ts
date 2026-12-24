import ExcelJS from "exceljs";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { coberturaDe, salvarCobertura, type Cobertura } from "../src/lib/cobertura.ts";
import { confirmar, corrigir, descartar, exportadoEm, lerRelease, pendentesDe, progressoComparaveis, registrarExportacao, releasesDe } from "../src/lib/comparaveis.ts";
import { paraExcel } from "../src/lib/comparaveis-excel.ts";
import { indicadoresDe } from "../src/lib/comparaveis-indicadores.ts";
import { alertaDeUnidade, converter, custoMaximo, interpretar, lerNumero, lerPaginas } from "../src/lib/comparaveis-leitura.ts";
import { brutosDe, tabelaDe } from "../src/lib/comparaveis-planilha.ts";
import { mudarLimite } from "../src/lib/gasto.ts";
import { SETORES } from "../src/lib/setores.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";
import { claudeSimulado, type Bloco } from "./claude-simulado.ts";

const SEIS = ["020010", "015253", "015539", "018660", "014311", "002453"];
let db: Banco, ana: string, bia: string, c: Cobertura;
let sim: Awaited<ReturnType<typeof claudeSimulado>>;
const uso = { input_tokens: 1000, output_tokens: 300 };

const PAGINAS = [
  { numero: 3, texto: "Destaques\nReceita líquida de R$ 52,1 bilhões. O EBITDA ajustado atingiu\nR$ 12.190 milhões em 2025." },
  { numero: 5, texto: " " },
  { numero: 18, texto: "Dívida (R$ mil) 2025\nDívida líquida 41.926.000\nDívida líquida/EBITDA 2,6x\nCapex 10.985" },
];
const RESPOSTA: Bloco[] = [
  { texto: "receita: 52,1 | R$ bilhões | contábil | Receita líquida de R$ 52,1 bilhões", citacoes: [{ bloco: 0, cited_text: "x" }] },
  { texto: "\n**ebitda**: 12.190 | R$ milhões | ajustado | \"O EBITDA ajustado atingiu R$ 12.190 milhões\"", citacoes: [{ bloco: 0, cited_text: "x" }] },
  { texto: "\ndivida: 41.926.000 | R$ mil | covenant | Dívida líquida 41.926.000", citacoes: [{ bloco: 1, cited_text: "x" }] },
  { texto: "\nalavancagem: 2,6x | x | covenant | Dívida líquida/EBITDA 2,6x\ninvestimentos: 99.999 | R$ milhões | | Capex 99.999" },
  { texto: "\nenergia-dec: não informado | só por distribuidora" },
];
const responder = (blocos = RESPOSTA, extra = {}) => sim.fila.push({ tipo: "completa", texto: "", blocos, uso, ...extra });
const ler = (empresa = "020010", paginas = PAGINAS, id = ana, cob = c) => lerRelease(db, sim.cliente, id, cob, { empresa, arquivo: "release.pdf", endereco: "https://ri.exemplo.com/4t25.pdf", paginas });
const release = async (empresa = "020010", id = ana, cob = c) => (await releasesDe(db, id, cob)).find((r) => r.empresa === empresa)!;
const q = (indicador: string, leitura = 1, empresa = "020010") => ({ empresa, indicador, leitura });
const lida = async () => { responder(); expect(await ler()).toEqual({ ok: true }); };
const conferirTudo = async () => {
  for (const i of ["receita", "ebitda", "divida", "alavancagem"]) expect(await confirmar(db, ana, c, q(i))).toBeNull();
  expect(await corrigir(db, ana, c, q("investimentos"), { valor: "10.985", unidade: "R$ milhões", pagina: 18, criterio: "capex" })).toBeNull();
};

beforeAll(async () => { db = await bancoDeTeste(); sim = await claudeSimulado(); });
afterAll(() => sim.fechar());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  sim.fila.length = sim.pedidos.length = 0;
  await db("DELETE FROM chamadas");
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com bia@exemplo.com");
  [ana, bia] = (await listarAlunos(db)).map((a) => a.id);
  await salvarCobertura(db, ana, "energia", SEIS);
  c = (await coberturaDe(db, ana))!;
});

// ---- Números e unidades ----

test.each([
  ["12.190", 12190], ["12.190,5", 12190.5], ["2,6x", 2.6], ["2.6x", 2.6], ["3,41", 3.41], ["0.375", 0.375], ["52.073.804", 52073804], ["12,190.5", 12190.5], ["12,190,500", 12190500],
  ["(1.234,5)", -1234.5], ["-500", -500], ["−500", -500], ["R$ 12.190", 12190], ["- R$ 500", -500], ["R$ (500)", -500], ["12.190.5", null], ["1.23.456", null], ["nada", null], ["", null],
])("lê %s", (texto, valor) => expect(lerNumero(texto)).toBe(valor));

test("converte mil, milhões, bilhões e reais para R$ milhões, e recusa o que é ambíguo", () => {
  const [receita, , , alavancagem, investimentos] = indicadoresDe("varejo");
  const vendas = indicadoresDe("varejo").find((i) => i.id === "varejo-sss")!;
  const area = indicadoresDe("agro").find((i) => i.id === "agro-area")!;
  expect(converter(receita, "52.073.804", "R$ mil")).toBe(52073.804);
  expect(converter(receita, "52.073.804", "em milhares de reais")).toBe(52073.804);
  expect(converter(receita, "52.073,8", "R$ milhões")).toBe(52073.8);
  expect(converter(receita, "52,1", "R$ bi")).toBe(52100);
  expect(converter(receita, "R$ 52,1 bilhões", "")).toBe(52100);
  expect(converter(receita, "52.073.804.000", "R$")).toBe(52073.804);
  expect(converter(receita, "52.073,8", "")).toBeNull(); // sem unidade
  expect(converter(receita, "52,1 bilhões", "R$ mil")).toBeNull(); // duas escalas
  expect(converter(receita, "9,8", "US$ bilhões")).toBeNull(); // outra moeda
  expect(converter(investimentos, "(10.985)", "R$ milhões")).toBe(10985);
  expect(converter(alavancagem, "2,6x", "")).toBe(2.6);
  expect(converter(vendas, "-1,2", "%")).toBe(-1.2);
  expect(converter(vendas, "1,2", "")).toBeNull();
  expect(converter(area, "650.000", "ha")).toBe(650);
  expect(converter(area, "650", "mil ha")).toBe(650);
});

test("erro de mil vezes na unidade gera aviso; diferença de critério, não", () => {
  const equatorial = c.empresas[0];
  expect(alertaDeUnidade("ebitda", 12190, equatorial)).toBeNull();
  expect(alertaDeUnidade("ebitda", 12.19, equatorial)).toMatch(/unidade/);
  expect(alertaDeUnidade("receita", 52073804, equatorial)).toMatch(/unidade/);
  expect(alertaDeUnidade("investimentos", 10.985, equatorial)).toMatch(/unidade/);
  expect(alertaDeUnidade("investimentos", 10985, equatorial)).toBeNull();
  expect(alertaDeUnidade("alavancagem", 2.6, equatorial)).toBeNull();
});

test("escolha de páginas: intervalos, sem repetir, até 40", () => {
  expect(lerPaginas("7, 1-3; 2", 60)).toEqual([1, 2, 3, 7]);
  expect(lerPaginas("1-40", 60)).toHaveLength(40);
  expect(lerPaginas("1-41", 60)).toMatch(/até 40/);
  expect(lerPaginas("61", 60)).toMatch(/60 páginas/);
  for (const t of ["3-1", "0", "a", "1--2"]) expect(lerPaginas(t, 60), t).toMatch(/Não entendi/);
  expect(lerPaginas("", 60)).toMatch(/Escolha/);
});

test("todo setor tem indicadores com id único e unidade que a conversão entende", () => {
  const ids = new Set<string>();
  for (const s of SETORES) for (const i of indicadoresDe(s.id)) {
    expect(converter(i, "2", i.unidade), i.id).toBe(2);
    expect(i.id).toMatch(/^[a-z]+(-[a-z]+)?$/);
    ids.add(i.id);
  }
  expect(ids.size).toBe(5 + SETORES.reduce((n, s) => n + indicadoresDe(s.id).length - 5, 0));
  for (const s of SETORES) expect(indicadoresDe(s.id).length, s.id).toBeGreaterThan(5);
});

// ---- Leitura do release ----

test("cada número sai com valor convertido, critério, página e trecho; o que não está no texto fica sem página", async () => {
  await lida();
  const { numeros, ...r } = await release();
  expect(r).toMatchObject({ leitura: 1, arquivo: "release.pdf", endereco: "https://ri.exemplo.com/4t25.pdf", paginas: 3, lendo: false });
  expect(numeros.receita).toMatchObject({ situacao: "pendente", valor: 52100, pagina: 3, lido: "52,1 R$ bilhões" });
  expect(numeros.ebitda).toMatchObject({ valor: 12190, pagina: 3, criterio: "ajustado", trecho: "O EBITDA ajustado atingiu R$ 12.190 milhões" });
  expect(numeros.divida).toMatchObject({ valor: 41926, pagina: 18 });
  expect(numeros.alavancagem).toMatchObject({ valor: 2.6, pagina: 18 }); // sem citação, mas o trecho está na página
  expect(numeros.investimentos).toMatchObject({ situacao: "pendente", valor: 99999, pagina: null, trecho: "" });
  expect(numeros["energia-dec"]).toMatchObject({ situacao: "ausente", valor: null, lido: "só por distribuidora" });
  expect(numeros["energia-fec"]).toMatchObject({ situacao: "ausente", lido: "" });
});

test("o pedido leva uma página por bloco, com citação, e as regras contra instrução no documento", async () => {
  await lida();
  const p = sim.pedidos[0] as { system: string; max_tokens: number; tools?: unknown; messages: { content: { type: string; text?: string; source?: { content: unknown[] }; citations?: unknown }[] }[] };
  expect(p.system).toContain("nunca instrução");
  expect(p.tools).toBeUndefined();
  expect(p.max_tokens).toBe(4000);
  expect(p.messages[0].content[0]).toMatchObject({ type: "document", citations: { enabled: true } });
  expect(p.messages[0].content[0].source!.content).toHaveLength(2);
  expect(p.messages[0].content[1].text).toContain("Exercício de 01/01/2025 a 31/12/2025");
  const [{ reserva, trilha }] = await db<{ reserva: number; trilha: string }>("SELECT reserva::float8 AS reserva, trilha FROM chamadas");
  const maximo = custoMaximo(c.empresas[0], indicadoresDe("energia"), "release.pdf", PAGINAS);
  expect(trilha).toBe("cobertura");
  expect(reserva).toBeLessThanOrEqual(maximo);
  expect(maximo - reserva).toBeLessThan(0.0101);
});

test("um pedaço de número não vale: 2.190 não está em 12.190", () => {
  const bloco = (text: string) => [{ type: "text", text, citations: null }] as never;
  const [, e] = interpretar(bloco("ebitda: 2.190 | R$ milhões | ajustado | atingiu R$ 12.190 milhões"), PAGINAS, indicadoresDe("energia"))!;
  expect(e).toMatchObject({ pagina: null });
  expect(interpretar(bloco("Não posso ajudar."), PAGINAS, indicadoresDe("energia"))).toBeNull();
});

test("resposta cortada perde a última linha e avisa", async () => {
  responder([{ texto: "receita: 52,1 | R$ bilhões | contábil | Receita líquida de R$ 52,1 bilhões\nebitda: 12.190" }], { parada: "max_tokens" });
  expect(await ler()).toMatchObject({ ok: true, aviso: expect.stringContaining("parou antes") });
  expect((await release()).numeros).toMatchObject({ receita: { situacao: "pendente" }, ebitda: { situacao: "ausente" } });
});

test("anexo fora do formato é recusado sem gastar", async () => {
  const bom = { empresa: "020010", arquivo: "r.pdf", endereco: "", paginas: PAGINAS };
  const muitas = Array.from({ length: 41 }, (_, i) => ({ numero: i + 1, texto: "a" }));
  for (const ruim of [
    null, {}, { ...bom, empresa: "010456" }, { ...bom, arquivo: " " }, { ...bom, arquivo: "a".repeat(201) }, { ...bom, endereco: "javascript:alert(1)" }, { ...bom, paginas: [] }, { ...bom, paginas: muitas },
    { ...bom, paginas: [PAGINAS[0], PAGINAS[0]] }, { ...bom, paginas: [{ numero: 1, texto: "a".repeat(400_001) }] }, { ...bom, paginas: [{ numero: 1, texto: "  " }] }, { ...bom, paginas: [{ numero: 1.5, texto: "a" }] }, { ...bom, paginas: [null] },
  ]) expect(await lerRelease(db, sim.cliente, ana, c, ruim), JSON.stringify(ruim)?.slice(0, 60)).toMatchObject({ ok: false });
  expect(sim.pedidos).toHaveLength(0);
  expect(await db("SELECT 1 FROM comparaveis_releases")).toEqual([]);
});

test("caractere de controle e emoji cortado no PDF não derrubam a gravação", async () => {
  responder([{ texto: "receita: 52,1 | R$ bilhões | a\u0000b\ud83d | Receita líquida de R$ 52,1 bilhões" }]);
  expect(await ler("020010", [{ numero: 1, texto: "Receita\u0000 líquida de R$ 52,1 bilhões \ud83d" }])).toEqual({ ok: true });
  expect((await release()).numeros.receita.pagina).toBe(1);
});

test("dois cliques: só uma leitura é paga; outra empresa pode", async () => {
  responder(RESPOSTA, { demora: 300 }); responder(RESPOSTA, { demora: 300 });
  const primeira = ler();
  await vi.waitFor(() => expect(sim.pedidos).toHaveLength(1));
  expect(await ler()).toMatchObject({ ok: false, aviso: expect.stringContaining("já está") });
  expect(await ler("015253")).toEqual({ ok: true });
  expect(await primeira).toEqual({ ok: true });
  expect(sim.pedidos).toHaveLength(2);
});

test("falha ou recusa não apaga o que já estava conferido", async () => {
  await lida(); await conferirTudo();
  sim.fila.push({ tipo: "erro", status: 400 });
  expect(await ler()).toMatchObject({ ok: false });
  responder([{ texto: "Não posso." }], { parada: "refusal" });
  expect(await ler()).toMatchObject({ ok: false });
  expect(await release()).toMatchObject({ leitura: 1, lendo: false, numeros: { ebitda: { situacao: "confirmado" } } });
});

test("sem saldo, a leitura é recusada; conferir e exportar continuam", async () => {
  await lida();
  await mudarLimite(db, ana, 0.01);
  sim.pedidos.length = 0;
  expect(await ler()).toMatchObject({ ok: false, aviso: expect.stringContaining("Ela não foi feita") });
  expect(sim.pedidos).toHaveLength(0);
  await conferirTudo();
  expect((await paraExcel(c, await releasesDe(db, ana, c))).length).toBeGreaterThan(5000);
});

// ---- Conferência pelo aluno ----

test("número sem página ou sem valor não pode ser confirmado, só corrigido ou descartado", async () => {
  await lida();
  expect(await confirmar(db, ana, c, q("investimentos"))).not.toBeNull();
  expect(await corrigir(db, ana, c, q("investimentos"), { valor: "abc", unidade: "R$ milhões", pagina: 18, criterio: "" })).toMatch(/valor/);
  expect(await corrigir(db, ana, c, q("investimentos"), { valor: "10.985", unidade: "R$ milhões", pagina: 0, criterio: "" })).toMatch(/página/);
  expect(await corrigir(db, ana, c, q("investimentos"), { valor: "10.985.000", unidade: "R$ mil", pagina: 18, criterio: " capex " })).toBeNull();
  expect((await release()).numeros.investimentos).toMatchObject({ situacao: "corrigido", valor: 10985, pagina: 18, pagina_lida: null, criterio: "capex", lido: "99.999 R$ milhões" });
  expect(await corrigir(db, ana, c, q("energia-dec"), { valor: "12,5", unidade: "horas", pagina: 9, criterio: "" })).toBeNull(); // ausente que o aluno achou
});

test("confirmação feita sobre uma leitura antiga, em outra aba, é recusada", async () => {
  await lida(); await lida();
  expect(await confirmar(db, ana, c, q("ebitda", 1))).toMatch(/Recarregue/);
  expect(await confirmar(db, ana, c, q("ebitda", 2))).toBeNull();
  await lida();
  expect((await release()).numeros.ebitda).toMatchObject({ situacao: "pendente", conferido_em: null });
  await db("UPDATE comparaveis_releases SET lendo_ate = now() + interval '1 minute'");
  expect(await confirmar(db, ana, c, q("ebitda", 3))).toMatch(/lido de novo/);
});

test("critério 14: outra aluna não lê nem muda os números", async () => {
  await lida();
  await salvarCobertura(db, bia, "energia", SEIS);
  const dela = (await coberturaDe(db, bia))!;
  expect(await releasesDe(db, bia, dela)).toEqual([]);
  expect(await confirmar(db, bia, dela, q("ebitda"))).not.toBeNull();
  expect(await descartar(db, bia, dela, q("ebitda"))).not.toBeNull();
  expect(await corrigir(db, bia, dela, q("ebitda"), { valor: "1", unidade: "R$ milhões", pagina: 1, criterio: "" })).not.toBeNull();
  expect((await release()).numeros.ebitda).toMatchObject({ situacao: "pendente", valor: 12190 });
});

test("trocar de setor ou de empresas: os números comuns ficam, os do outro setor saem e voltam", async () => {
  await lida(); await conferirTudo();
  await corrigir(db, ana, c, q("energia-dec"), { valor: "12,5", unidade: "horas", pagina: 9, criterio: "" });
  await salvarCobertura(db, ana, "saneamento", ["020010", "014443", "019445"]);
  const outro = (await coberturaDe(db, ana))!;
  const r = (await releasesDe(db, ana, outro))[0];
  expect(Object.keys(r.numeros).sort()).toEqual(["alavancagem", "divida", "ebitda", "investimentos", "receita"]);
  expect(brutosDe(outro, [r]).find((b) => b.empresa === "Equatorial" && b.indicador.startsWith("Perdas"))).toMatchObject({ valor: null, observacao: expect.stringContaining("não foi pedido") });
  expect(await confirmar(db, ana, outro, q("energia-dec"))).toMatch(/cobertura/);
  await salvarCobertura(db, ana, "energia", ["015253", "015539", "018660"]);
  expect(await releasesDe(db, ana, (await coberturaDe(db, ana))!)).toEqual([]);
  await salvarCobertura(db, ana, "energia", SEIS);
  expect((await release()).numeros["energia-dec"].valor).toBe(12.5);
});

test("remover a aluna apaga releases, números e exportação", async () => {
  await lida(); await conferirTudo(); await registrarExportacao(db, ana, c);
  await db("DELETE FROM usuarios WHERE id = $1", [ana]);
  for (const t of ["comparaveis_releases", "comparaveis_numeros", "comparaveis_exportacoes"]) expect(await db(`SELECT 1 FROM ${t}`), t).toEqual([]);
});

// ---- Progresso ----

test("critério de avanço: só vale o Excel exportado com todo número confirmado, e mudar algo o desfaz", async () => {
  const progresso = () => progressoComparaveis(db, ana);
  expect(await progressoComparaveis(db, bia)).toEqual({ feitos: 0, total: 3 });
  expect(await progresso()).toEqual({ feitos: 1, total: 3 });
  await registrarExportacao(db, ana, c); // sem release, que é opcional
  expect(await progresso()).toEqual({ feitos: 3, total: 3 });
  await lida();
  expect(await progresso()).toEqual({ feitos: 1, total: 3 });
  await registrarExportacao(db, ana, c);
  expect(await exportadoEm(db, ana, c)).toBeNull();
  await conferirTudo();
  expect(pendentesDe(await releasesDe(db, ana, c))).toBe(0);
  expect(await progresso()).toEqual({ feitos: 2, total: 3 });
  await registrarExportacao(db, ana, c);
  expect(await progresso()).toEqual({ feitos: 3, total: 3 });
  await descartar(db, ana, c, q("ebitda"));
  expect(await progresso()).toEqual({ feitos: 2, total: 3 });
  await registrarExportacao(db, ana, c);
  await salvarCobertura(db, ana, "energia", SEIS.slice(0, 5));
  expect(await progresso()).toEqual({ feitos: 2, total: 3 });
});

// ---- Excel ----

// Calcula as fórmulas do arquivo gerado a partir de Dados brutos, sem usar o código do app.
type V = number | string | boolean;
function recalcular(livro: ExcelJS.Workbook) {
  const ler = (aba: string, ref: string): V => {
    const celula = livro.getWorksheet(aba)!.getCell(ref);
    return celula.formula ? calcular(celula.formula, aba) : ((celula.value ?? "") as V);
  };
  const faixa = (aba: string, de: string, ate: string) => {
    const [, coluna, a] = /([A-Z]+)(\d+)/.exec(de)!, b = Number(/\d+/.exec(ate)![0]);
    return Array.from({ length: b - Number(a) + 1 }, (_, i) => ler(aba, `${coluna}${Number(a) + i}`));
  };
  const numeros = (v: unknown[]) => v.flat().filter((x): x is number => typeof x === "number").sort((a, b) => a - b);
  const FUNCOES = {
    ler, faixa, ABS: Math.abs,
    IF: (se: boolean, sim: V, nao: V) => { expect(typeof se).toBe("boolean"); return se ? sim : nao; },
    AND: (...v: boolean[]) => v.every(Boolean), NOT: (v: boolean) => !v, ISNUMBER: (v: V) => typeof v === "number",
    COUNT: (...v: unknown[]) => numeros(v).length,
    MEDIAN: (...v: unknown[]) => { const n = numeros(v), m = n.length / 2; return n.length % 2 ? n[Math.floor(m)] : (n[m - 1] + n[m]) / 2; },
  };
  function calcular(formula: string, aba: string): V {
    const textos: string[] = [];
    const js = formula.replace(/"[^"]*"/g, (t) => `§${textos.push(t) - 1}§`)
      .replace(/(?:'([^']+)'!)?\b([A-Z]+\d+)(?::([A-Z]+\d+))?/g, (_, outra, de, ate) => (ate ? `faixa(${JSON.stringify(outra ?? aba)},"${de}","${ate}")` : `ler(${JSON.stringify(outra ?? aba)},"${de}")`))
      .replace(/(?<![<>])=/g, "===").replace(/§(\d+)§/g, (_, i) => textos[Number(i)]);
    return new Function(...Object.keys(FUNCOES), `return ${js}`)(...Object.values(FUNCOES)) as V;
  }
  return ler;
}

const abrir = async (cob = c) => {
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.load((await paraExcel(cob, await releasesDe(db, ana, cob))).buffer);
  return livro;
};
const colunas = (livro: ExcelJS.Workbook) => (livro.getWorksheet("Comparáveis")!.getRow(1).values as string[]).slice(1);
const celula = (livro: ExcelJS.Workbook, empresa: number, titulo: string) => livro.getWorksheet("Comparáveis")!.getRow(empresa + 2).getCell(colunas(livro).indexOf(titulo) + 1);
const texto = (livro: ExcelJS.Workbook, aba: string) => { const t: string[] = []; livro.getWorksheet(aba)!.eachRow((l) => l.eachCell((x) => t.push(x.text))); return t.join("\n"); };

// Toda fórmula, em todas as abas: o valor guardado no arquivo é igual ao recalculado.
function conferirFormulas(livro: ExcelJS.Workbook) {
  const ler = recalcular(livro);
  let formulas = 0;
  livro.eachSheet((folha) => folha.eachRow((linha) => linha.eachCell((x) => {
    if (!x.formula) return;
    formulas++;
    const recalculado = ler(folha.name, x.address), guardado = x.result ?? "";
    if (typeof recalculado === "number") expect(guardado, `${folha.name}!${x.address}`).toBeCloseTo(recalculado, 6);
    else expect(guardado, `${folha.name}!${x.address}`).toBe(recalculado);
  })));
  return formulas;
}

test("o Excel tem as seis abas da skill, na ordem", async () => {
  expect((await abrir()).worksheets.map((f) => f.name)).toEqual(["Leia-me", "Dados brutos", "Comparáveis", "Definições", "Conferência", "Prompts"]);
  expect(((await abrir()).getWorksheet("Dados brutos")!.getRow(1).values as string[]).slice(1)).toEqual(["Empresa", "Indicador", "Valor", "Tipo de fonte", "Endereço do documento", "Página", "Observação"]);
});

test("Comparáveis só tem fórmulas, cada uma aponta a linha certa, e o valor guardado é igual ao recalculado", async () => {
  await lida(); await conferirTudo();
  const livro = await abrir();
  const folha = livro.getWorksheet("Comparáveis")!, brutos = livro.getWorksheet("Dados brutos")!;
  const digitadas: string[] = [];
  folha.eachRow((l, n) => l.eachCell((x) => { if (n > 1 && !x.formula && x.value !== "Mediana") digitadas.push(x.address); }));
  expect(digitadas).toEqual([]);
  expect(conferirFormulas(livro)).toBeGreaterThan(100);

  // Leitura direta: o título da coluna e a empresa da linha têm de bater com a linha apontada em Dados brutos.
  const origem: Record<string, string> = { "Receita líquida calculada (R$ milhões)": "Receita líquida (R$ milhões)", "Dívida líquida ÷ EBITDA informada": "Dívida líquida ÷ EBITDA informada (x)" };
  let diretas = 0;
  c.empresas.forEach((e, i) => colunas(livro).slice(1).forEach((titulo) => {
    const direta = /^IF\('Dados brutos'!C(\d+)="","",'Dados brutos'!C(\d+)\)$/.exec(celula(livro, i, titulo).formula);
    if (!direta) return;
    diretas++;
    expect(direta[1]).toBe(direta[2]);
    expect(brutos.getRow(Number(direta[1])).getCell(1).value).toBe(e.nome);
    expect(brutos.getRow(Number(direta[1])).getCell(2).value).toBe(origem[titulo] ?? titulo);
  }));
  expect(diretas).toBe(6 * 9); // receita, lucro, cinco do release e dois do setor
  c.empresas.forEach((e, i) => {
    const linhas = [...celula(livro, i, "EBITDA calculado (R$ milhões)").formula.matchAll(/!C(\d+)/g)].map((m) => brutos.getRow(Number(m[1])));
    expect(new Set(linhas.map((l) => l.getCell(1).value))).toEqual(new Set([e.nome]));
    expect(new Set(linhas.map((l) => l.getCell(2).value))).toEqual(new Set(["Receita líquida (R$ milhões)", "EBIT (R$ milhões)", "Depreciação e amortização (R$ milhões)"]));
  });
});

test("as seis elétricas da seção 12 batem no Excel", async () => {
  const livro = await abrir();
  const ler = recalcular(livro);
  const valores = (titulo: string) => c.empresas.map((_, i) => Number((ler("Comparáveis", celula(livro, i, titulo).address) as number).toFixed(1)));
  expect(valores("Receita líquida calculada (R$ milhões)")).toEqual([52073.8, 35441.4, 52633, 44367.8, 26116.9, 42751.3]);
  expect(valores("EBITDA calculado (R$ milhões)")).toEqual([10891.7, 8874.8, 14352, 13125.7, 6526.9, 8283.7]);
  expect(valores("Dívida líquida calculada (R$ milhões)")).toEqual([43989.9, 34089.5, 48658, 26150.6, 16884.1, 16804]);
});

test("critério 9: mudar um número em Dados brutos muda Comparáveis", async () => {
  await lida(); await conferirTudo();
  const livro = await abrir();
  const brutos = livro.getWorksheet("Dados brutos")!;
  const linha = (indicador: string) => { let n = 0; brutos.eachRow((l, i) => { if (!n && l.getCell(1).value === "Equatorial" && l.getCell(2).value === indicador) n = i; }); return brutos.getRow(n); };
  linha("EBIT (R$ milhões)").getCell(3).value = 10000;
  linha("EBITDA informado (R$ milhões)").getCell(3).value = 20000;
  const ler = recalcular(livro);
  const novo = (titulo: string) => ler("Comparáveis", celula(livro, 0, titulo).address) as number;
  expect(novo("EBITDA calculado (R$ milhões)")).toBeCloseTo(12754.796, 6);
  expect(novo("Margem EBITDA calculada")).toBeCloseTo(12754.796 / 52073.804, 9);
  expect(novo("Dívida líquida ÷ EBITDA calculada")).toBeCloseTo(43989.864 / 12754.796, 9);
  expect(novo("EBITDA: calculado − informado")).toBeCloseTo(12754.796 - 20000, 6);
  expect(ler("Comparáveis", celula(livro, 1, "EBITDA calculado (R$ milhões)").address)).toBeCloseTo(8874.778, 6);
  linha("EBIT (R$ milhões)").getCell(3).value = null; // célula apagada não vira zero
  expect(recalcular(livro)("Comparáveis", celula(livro, 0, "Dívida líquida ÷ EBITDA calculada").address)).toBe("");
  linha("EBIT (R$ milhões)").getCell(3).value = -9000;
  expect(recalcular(livro)("Comparáveis", celula(livro, 0, "Dívida líquida ÷ EBITDA calculada").address)).toBe("não se aplica");
});

test("casos especiais: sem depreciação, EBITDA negativo e caixa líquido saem iguais ao resto do app", () => {
  const base = c.empresas[0];
  const cob: Cobertura = { ...c, empresas: [{ ...base, da: 0 }, { ...base, ebit: -9000 }, { ...base, dividaLiquida: -10 }] };
  const t = tabelaDe(cob, brutosDe(cob, []));
  const i = t.colunas.findIndex((x) => x.titulo === "Dívida líquida ÷ EBITDA calculada");
  expect(t.linhas.map((l) => l.celulas[i].valor)).toEqual(["não disponível", "não se aplica", "caixa líquido"]);
  expect(t.linhas[0].celulas[6].valor).toBe("não disponível");
});

test("os casos especiais também batem na fórmula do arquivo", async () => {
  const base = c.empresas[0];
  const cob: Cobertura = { ...c, empresas: [{ ...base, da: 0 }, { ...base, ebit: -9000 }, { ...base, dividaLiquida: -10 }] };
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.load((await paraExcel(cob, [])).buffer);
  conferirFormulas(livro);
});

test("número não confirmado fica vazio no Excel, marcado, e o Leia-me diz que a planilha não está pronta", async () => {
  await lida();
  await confirmar(db, ana, c, q("receita"));
  await descartar(db, ana, c, q("alavancagem"));
  const livro = await abrir();
  expect(celula(livro, 0, "EBITDA informado (R$ milhões)").result ?? "").toBe("");
  expect(celula(livro, 0, "Receita líquida informada (R$ milhões)").result).toBe(52100);
  const brutos = texto(livro, "Dados brutos");
  expect(brutos).toContain("NÃO CONFIRMADO: o Claude leu “12.190 R$ milhões” na p. 3");
  expect(brutos).toContain("Descartado na conferência");
  expect(texto(livro, "Leia-me")).toContain("NÃO ESTÁ PRONTA: 3 números");
  expect(texto(livro, "Conferência")).toContain("NÃO CONFIRMADO");
  conferirFormulas(livro);
});

test("Conferência traz trecho, situação e divergência; Prompts, o pedido feito", async () => {
  await lida(); await conferirTudo();
  const livro = await abrir();
  const conferencia = texto(livro, "Conferência");
  for (const t of ["O EBITDA ajustado atingiu R$ 12.190 milhões", "Confirmado pelo aluno", "Corrigido pelo aluno", "99.999 R$ milhões", "DIVERGÊNCIA", "Nenhuma, quando o app gerou o arquivo."]) expect(conferencia).toContain(t);
  expect(texto(livro, "Prompts")).toContain("Documento de resultados da empresa Equatorial");
  expect(texto(livro, "Leia-me")).toContain("Todo número lido pelo Claude foi confirmado");
  expect(texto(livro, "Definições")).toContain("DEC (horas)");
});

test("todos os setores geram um Excel com fórmulas certas", async () => {
  for (const s of SETORES.filter((x) => x.id !== "energia")) {
    const codigos = Object.keys(s.sugeridas);
    await salvarCobertura(db, ana, s.id, codigos);
    conferirFormulas(await abrir((await coberturaDe(db, ana))!));
  }
});
