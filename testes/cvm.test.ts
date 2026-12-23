import { expect, test } from "vitest";
import { avisos, extrair, indicadores, lerCsv, type Linha } from "../src/lib/cvm.ts";

const CONTAS = { "3.01": 1000, "3.05": 200, "3.06": -50, "3.08": -30, "3.11": 120, "7.04.01": -100, "2.01.04": 80, "2.02.01": 720, "1.01.01": 150, "1.01.02": 50 };
const empresa = (codigo: string, nome: string, setor = "Energia Elétrica"): Linha => ({ CD_CVM: codigo, DENOM_SOCIAL: nome, DENOM_COMERC: nome, SETOR_ATIV: setor, SIT: "ATIVO" });
const documento = (codigo: string, versao = 1, fim = "2025-12-31"): Linha => ({ CD_CVM: codigo.padStart(6, "0"), VERSAO: String(versao), DT_REFER: fim, LINK_DOC: `http://cvm/${codigo}/${versao}` });
const contas = (codigo: string, troca: Partial<Record<keyof typeof CONTAS, number>> = {}, extra: Linha = {}): Linha[] =>
  Object.entries({ ...CONTAS, ...troca }).map(([c, v]) => ({ CD_CVM: codigo.padStart(6, "0"), VERSAO: "1", DT_REFER: "2025-12-31", ORDEM_EXERC: "ÚLTIMO", ESCALA_MOEDA: "MIL", MOEDA: "REAL", DT_INI_EXERC: "2025-01-01", DT_FIM_EXERC: "2025-12-31", CD_CONTA: c, VL_CONTA: String(v * 1000), ...extra }));
const uma = (con: Linha[], ind: Linha[] = [], documentos = [documento("1")]) => extrair({ cadastro: [empresa("1", "ALFA S.A.")], documentos, con, ind })[0];

test("lê o formato da CVM, com ponto e vírgula e aspas soltas", () => {
  expect(lerCsv('A;B\r\n1;x "y\r\n')).toEqual([{ A: "1", B: 'x "y' }]);
});

test("calcula os indicadores pelas fórmulas da spec, em R$ milhões", () => {
  const e = uma(contas("1"));
  expect(e).toMatchObject({ codigo: "000001", receita: 1000, ebit: 200, da: 100, financeiro: -50, impostos: -30, lucro: 120, dividaBruta: 800, dividaLiquida: 600, consolidado: true, link: "http://cvm/1/1" });
  expect(indicadores(e)).toEqual({ ebitda: 300, margem: 0.3, alavancagem: 2 });
});

test("escala em unidades dá o mesmo resultado que em milhares", () => {
  const emUnidades = contas("1").map((l) => ({ ...l, ESCALA_MOEDA: "UNIDADE", VL_CONTA: String(+l.VL_CONTA * 1000) }));
  expect(uma(emUnidades)).toEqual(uma(contas("1")));
});

test("sem consolidado, usa o individual e marca", () => {
  expect(uma([], contas("1", { "3.01": 900 }))).toMatchObject({ receita: 900, consolidado: false });
});

test("com os dois, usa o consolidado", () => {
  expect(uma(contas("1"), contas("1", { "3.01": 900 }))).toMatchObject({ receita: 1000, consolidado: true });
});

test("usa só a última versão e o exercício mais recente", () => {
  const con = [...contas("1", { "3.01": 1 }), ...contas("1", { "3.01": 1100 }, { VERSAO: "2" }), ...contas("1", { "3.01": 5 }, { VERSAO: "2", ORDEM_EXERC: "PENÚLTIMO" })];
  expect(uma(con, [], [documento("1", 1), documento("1", 2)])).toMatchObject({ receita: 1100, versao: 2, link: "http://cvm/1/2" });
});

test("depreciação em sinal trocado vale o mesmo", () => {
  expect(indicadores(uma(contas("1", { "7.04.01": 100 }))).ebitda).toBe(300);
});

test("depreciação zero com receita: EBITDA não disponível", () => {
  expect(indicadores(uma(contas("1", { "7.04.01": 0 })))).toEqual({ ebitda: null, margem: null, alavancagem: "não disponível" });
});

test("EBITDA zero ou negativo: alavancagem não se aplica", () => {
  expect(indicadores(uma(contas("1", { "3.05": -300 }))).alavancagem).toBe("não se aplica");
  expect(indicadores(uma(contas("1", { "3.05": -100 }))).alavancagem).toBe("não se aplica");
});

test("dívida líquida negativa com EBITDA positivo: caixa líquido", () => {
  expect(indicadores(uma(contas("1", { "1.01.01": 2000 }))).alavancagem).toBe("caixa líquido");
});

test("linha repetida com o mesmo valor é aceita; com valor diferente, interrompe", () => {
  expect(uma([...contas("1"), ...contas("1")]).receita).toBe(1000);
  expect(() => uma([...contas("1"), ...contas("1", { "3.01": 7 })])).toThrow(/ALFA.*3\.01/);
});

test("fica de fora quem é financeiro, inativo ou não entregou demonstração", () => {
  const cadastro = [
    empresa("1", "ALFA S.A."), empresa("2", "BANCO X", "Bancos"), empresa("3", "HOLDING SEG", "Emp. Adm. Part. - Seguradoras e Corretoras"),
    { ...empresa("4", "FECHADA"), SIT: "CANCELADA" }, empresa("5", "SEM DFP"),
  ];
  const codigos = ["1", "2", "3", "4"];
  expect(extrair({ cadastro, documentos: codigos.map((c) => documento(c)), con: codigos.flatMap((c) => contas(c)), ind: [] }).map((e) => e.codigo)).toEqual(["000001"]);
});

test("empresa repetida no cadastro entra uma vez só", () => {
  expect(extrair({ cadastro: [empresa("1", "ALFA"), empresa("1", "ALFA")], documentos: [documento("1")], con: contas("1"), ind: [] })).toHaveLength(1);
});

test("a holding fica no mesmo setor das operadoras", () => {
  const cadastro = [empresa("1", "ALFA"), empresa("2", "BETA PART", "Emp. Adm. Part. - Energia Elétrica")];
  expect(extrair({ cadastro, documentos: [documento("1"), documento("2")], con: [...contas("1"), ...contas("2")], ind: [] }).map((e) => e.setor)).toEqual(["energia", "energia"]);
});

test("avisa quando os números não são de um ano consolidado até dezembro", () => {
  expect(avisos({ consolidado: true, inicio: "2025-01-01", fim: "2025-12-31" })).toEqual([]);
  expect(avisos({ consolidado: true, inicio: "2025-12-01", fim: "2025-12-31" })).toEqual(["Os números são de 1 mês, e não de um ano."]);
  expect(avisos({ consolidado: false, inicio: "2024-04-01", fim: "2025-03-31" })).toEqual(["Só tem demonstração individual: não inclui controladas, se houver.", "O exercício terminou em 31/03/2025, e não em dezembro."]);
});
