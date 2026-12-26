import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { Texto } from "../src/components/texto.tsx";
import { PAGINAS as PAGINAS_DO_CONTRATO, QUADRO } from "../e2e/respostas/contrato.ts";
import type { Banco } from "../src/lib/banco.ts";
import { cerebroDe, criarCerebro, passosDoCerebro, registroDe } from "../src/lib/cerebro.ts";
import { faltasDe } from "../src/lib/cerebro-texto.ts";
import { coberturaDe, salvarCobertura } from "../src/lib/cobertura.ts";
import { confirmar, corrigir, lerRelease, releasesDe } from "../src/lib/comparaveis.ts";
import { brutosDe, mostrar, tabelaDe } from "../src/lib/comparaveis-planilha.ts";
import { contratoDe, marcar, montarQuadro } from "../src/lib/contrato.ts";
import { porCodigo } from "../src/lib/empresas.ts";
import { aceitarPaginas, editarPagina, paginasDoCerebro, versoesDaPagina } from "../src/lib/escrita.ts";
import { aprovarEstrutura, proporEstrutura, salvarPagina } from "../src/lib/estrutura.ts";
import { fontesDe, guardarFonte } from "../src/lib/fontes.ts";
import { milhoes } from "../src/lib/formato.ts";
import { fonteDaCvm, guardarComparaveis, guardarContrato, salvarSetorEEmpresas } from "../src/lib/guardar-na-wiki.ts";
import { pastaDe } from "../src/lib/levar.ts";
import { decidir, mudancaAberta, mudancaDe } from "../src/lib/nova-fonte.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";
import { claudeSimulado, type Bloco } from "./claude-simulado.ts";

const TRES = ["020010", "015253", "018660"]; // Equatorial, Energisa e CPFL
const USO = { input_tokens: 1000, output_tokens: 300 };
let db: Banco, ana: string, bia: string;
let sim: Awaited<ReturnType<typeof claudeSimulado>>;
beforeAll(async () => { db = await bancoDeTeste(); sim = await claudeSimulado(); });
afterAll(() => sim.fechar());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  sim.fila.length = sim.pedidos.length = 0;
  await db("DELETE FROM chamadas");
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com bia@exemplo.com");
  [ana, bia] = (await listarAlunos(db)).map((a) => a.id);
});

const comecar = (setor = "energia", empresas = TRES) => salvarSetorEEmpresas(db, ana, { setor, empresas, objetivo: "Entrevista em um banco" });
const trocar = (empresas: string[], setor = "energia") => salvarSetorEEmpresas(db, ana, { setor, empresas });
const cerebro = async () => (await cerebroDe(db, ana))!;
const fontes = async () => fontesDe(db, (await cerebro()).id);
const paginas = async () => paginasDoCerebro(db, (await cerebro()).id);
const pagina = async (titulo: string) => (await paginas()).find((p) => p.titulo === titulo);
const responder = (blocos: Bloco[]) => sim.fila.push({ tipo: "completa", texto: "", blocos, uso: USO });

// Três fontes do aluno e uma página: o mínimo para aprovar a estrutura.
async function aprovar() {
  for (const t of ["A", "B", "C"]) await guardarFonte(db, ana, { titulo: t, tipo: "oficial", blocos: [{ rotulo: "trecho 1", texto: "Texto. ".repeat(300) }] }, true);
  if (!(await paginas()).length) await salvarPagina(db, ana, { titulo: "Visão geral", pergunta: "O que é?", fontes: [] });
  expect(await aprovarEstrutura(db, ana)).toBeNull();
}
const aberta = async () => (await mudancaDe(db, ana, (await mudancaAberta(db, (await cerebro()).id))!.id))!;
const aceitar = async (comentario = "") => { const m = await aberta(); return decidir(db, ana, m.id, m.itens.map((i) => ({ propostaId: i.proposta!.id, aceitar: true })), comentario); };

// ---- Setor, empresas e CVM ----

test("o cérebro de cobertura nasce com a tabela da CVM e a página Números, iguais aos dados, sem o Claude", async () => {
  expect(await comecar()).toBeNull();
  expect(await cerebro()).toMatchObject({ modelo: "cobertura", assunto: "Energia elétrica: Equatorial, Energisa, CPFL Energia", objetivo: "Entrevista em um banco" });
  const [cvm, ...outras] = await fontes();
  expect(outras).toEqual([]);
  expect(cvm).toMatchObject({ slug: "cvm-2025", tipo: "cvm", blocos: fonteDaCvm((await coberturaDe(db, ana))!) });
  const numeros = (await pagina("Números"))!;
  expect(numeros).toMatchObject({ slug: "numeros", estado: "aceita", versao: 1, fontes: ["cvm-2025"] });
  expect((await versoesDaPagina(db, numeros.id))[0].origem).toBe("app");
  for (const c of TRES) for (const v of [porCodigo(c)!.receita, porCodigo(c)!.lucro, porCodigo(c)!.dividaLiquida]) {
    expect(numeros.texto).toContain(milhoes(v));
    expect(cvm.blocos[0].texto).toContain(milhoes(v));
  }
  expect(numeros.texto).toMatch(/\| Receita líquida \| 52\.073,8 \| 35\.441,4 \| 44\.367,8 \| \[1\] \|/); // critério 4
  expect(numeros.citacoes.every((x) => x.fonteId === cvm.id && cvm.blocos[x.bloco])).toBe(true);
  expect(await passosDoCerebro(db, ana)).toEqual([true, false, false, false, false, false, false]); // a da CVM não conta
  expect((await pastaDe(db, (await cerebro()).id))["raw/cvm-2025.md"]).toContain("52.073,8");
  expect(await db("SELECT 1 FROM chamadas")).toEqual([]);
});

test("setor ou empresas que não servem não criam nada; sem objetivo, também não", async () => {
  expect(await comecar("energia", TRES.slice(0, 2))).toMatch(/Você marcou 2/);
  expect(await salvarSetorEEmpresas(db, ana, { setor: "energia", empresas: TRES, objetivo: " " })).toBe("Escreva para que você vai usar.");
  expect(await cerebroDe(db, ana)).toBeNull();
});

test("sem objetivo pedido, só guarda setor e empresas: é o que o dossiê precisa", async () => {
  expect(await trocar(TRES)).toBeNull();
  expect((await coberturaDe(db, ana))!.empresas).toHaveLength(3);
  expect(await cerebroDe(db, ana)).toBeNull();
});

test("cérebro de outro assunto não muda quando o aluno escolhe empresas para um dossiê", async () => {
  await criarCerebro(db, ana, { modelo: "outro", assunto: "Sono", objetivo: "Aula" });
  expect(await comecar()).toMatch(/já tem um cérebro/);
  expect(await coberturaDe(db, ana)).toBeNull();
  expect(await trocar(TRES)).toBeNull();
  expect((await cerebro()).assunto).toBe("Sono");
  expect(await fontes()).toEqual([]);
});

test("trocar as empresas traz a CVM como fonte nova, atualiza Números e guarda o que já estava escrito", async () => {
  await comecar();
  await salvarPagina(db, ana, { titulo: "Energisa", pergunta: "Ficha?", fontes: ["cvm-2025"] });
  await aprovar();
  expect(await trocar(["020010", "015253", "014311"])).toBeNull();
  const cvm = (await fontes()).filter((f) => f.tipo === "cvm");
  expect(cvm.map((f) => f.slug)).toEqual(["cvm-2025", "cvm-2025-2"]);
  expect(cvm[0].blocos[0].texto).toContain("44.367,8"); // a antiga não muda
  const numeros = (await pagina("Números"))!;
  expect(numeros).toMatchObject({ versao: 2, estado: "aceita", fontes: ["cvm-2025-2"] });
  expect(numeros.texto).toContain("26.116,9");
  expect(numeros.texto).not.toContain("44.367,8");
  expect(numeros.citacoes.every((x) => x.fonteId === cvm[1].id)).toBe(true);
  expect((await pagina("Energisa"))!.fontes).toEqual(["cvm-2025-2"]);
  expect(await pagina("Copel")).toMatchObject({ versao: null, fontes: ["cvm-2025-2"] }); // a empresa nova ganha a sua ficha
  expect((await cerebro()).assunto).toContain("Copel");
});

test("Números editada pelo aluno: guardar os comparáveis não a toca, e trocar as empresas a devolve para revisão", async () => {
  const c = await lido();
  for (const i of ["receita", "ebitda"]) await confirmar(db, ana, c, qual(i));
  const n = (await pagina("Números"))!;
  expect(await salvarPagina(db, ana, { id: n.id, titulo: n.titulo, pergunta: n.pergunta, fontes: [] })).toBeNull(); // sem a fonte da CVM
  expect(await editarPagina(db, ana, "numeros", n.versao!, "Minha leitura dos números.")).toBeNull();
  await aceitarPaginas(db, ana, ["numeros"]);
  expect(await guardarComparaveis(db, ana)).toBeNull();
  expect(await pagina("Números")).toMatchObject({ versao: 2, texto: "Minha leitura dos números.", estado: "aceita" });
  await aceitar();
  expect(await trocar(["020010", "015253", "014311"])).toBeNull();
  expect(await pagina("Números")).toMatchObject({ versao: 3, estado: "revisao" });
});

test("voltar às empresas de antes: as fichas recebem a tabela destas empresas, e não a última guardada", async () => {
  await comecar();
  for (const t of ["A", "B", "C"]) await guardarFonte(db, ana, { titulo: t, tipo: "oficial", blocos: [{ rotulo: "trecho 1", texto: "Texto. ".repeat(300) }] }, true);
  await trocar(["020010", "015253", "014311"]);
  await trocar(TRES);
  const a = (await fontes()).find((f) => f.titulo === "A")!.slug;
  sim.fila.push({ tipo: "completa", texto: JSON.stringify({ regras: "x", paginas: [{ titulo: "Visão do setor", pergunta: "Outra?", fontes: [a] }] }), uso: USO });
  expect(await proporEstrutura(db, sim.cliente, ana)).toEqual({ ok: true });
  expect((await pagina("Números"))!.fontes).toEqual(["cvm-2025"]);
  expect((await pagina("CPFL Energia"))!.fontes).toEqual(["cvm-2025"]);
});

test("salvar as mesmas empresas não cria fonte nem versão", async () => {
  await comecar();
  expect(await trocar(TRES)).toBeNull();
  expect(await fontes()).toHaveLength(1);
  expect((await pagina("Números"))!.versao).toBe(1);
});

test("com cérebro de cobertura, o setor não muda", async () => {
  await comecar();
  expect(await trocar(["010456", "019615", "011762"], "vestuario")).toMatch(/outro setor/);
  expect((await coberturaDe(db, ana))!.setor.id).toBe("energia");
});

test("a estrutura traz as páginas do setor, as fichas de todas as empresas e as perguntas da aula, na versão do setor", async () => {
  await comecar();
  for (const t of ["A", "B", "C"]) await guardarFonte(db, ana, { titulo: t, tipo: "oficial", blocos: [{ rotulo: "trecho 1", texto: "Texto. ".repeat(300) }] }, true);
  const a = (await fontes())[1].slug;
  sim.fila.push({ tipo: "completa", texto: JSON.stringify({ regras: "x", paginas: [{ titulo: "Visão do setor", pergunta: "Outra?", fontes: [a] }, { titulo: "Energisa", pergunta: "Outra?", fontes: [a] }] }), uso: USO });
  expect(await proporEstrutura(db, sim.cliente, ana)).toEqual({ ok: true });
  const lista = await paginas();
  expect(lista.map((p) => p.titulo)).toEqual(["Números", "Visão do setor", "Como o negócio ganha dinheiro", "Regulação e contratos", "Drivers e macro", "Operações e custos", "Equatorial", "Energisa", "CPFL Energia"]);
  expect(lista[1]).toMatchObject({ fontes: [a], pergunta: expect.stringContaining("quem regula cada um") });
  expect(lista[7].fontes).toEqual(["cvm-2025", a]); // a ficha sempre recebe os números da CVM
  expect(lista.every((p) => p.pergunta.length <= 500)).toBe(true);
  expect(JSON.stringify(sim.pedidos[0].messages)).toContain("quem regula cada um");
});

test("setor não regulado: as perguntas mudam", async () => {
  await comecar("vestuario", ["010456", "019615", "011762"]);
  for (const t of ["A", "B", "C"]) await guardarFonte(db, ana, { titulo: t, tipo: "oficial", blocos: [{ rotulo: "trecho 1", texto: "Texto. ".repeat(300) }] }, true);
  sim.fila.push({ tipo: "completa", texto: JSON.stringify({ regras: "x", paginas: [{ titulo: "Visão do setor", pergunta: "?", fontes: [] }] }), uso: USO });
  await proporEstrutura(db, sim.cliente, ana);
  expect((await pagina("Visão do setor"))!.pergunta).toContain("o que define preço e margem");
  expect((await pagina("Regulação e contratos"))!.pergunta).not.toContain("concessão");
});

// ---- Comparáveis ----

const RELEASE = [
  { numero: 3, texto: "Destaques\nReceita líquida de R$ 52,1 bilhões. O EBITDA ajustado atingiu\nR$ 12.190 milhões em 2025." },
  { numero: 18, texto: "Dívida líquida 41.926.000 em R$ mil" },
];
async function lido() {
  await comecar();
  await aprovar();
  const c = (await coberturaDe(db, ana))!;
  responder([
    { texto: "receita: 52,1 | R$ bilhões | contábil | Receita líquida de R$ 52,1 bilhões", citacoes: [{ bloco: 0, cited_text: "x" }] },
    { texto: "\nebitda: 12.190 | R$ milhões | ajustado | O EBITDA ajustado atingiu R$ 12.190 milhões", citacoes: [{ bloco: 0, cited_text: "x" }] },
    { texto: "\ndivida: 41.926.000 | R$ mil | contábil | Dívida líquida 41.926.000", citacoes: [{ bloco: 1, cited_text: "x" }] },
  ]);
  expect(await lerRelease(db, sim.cliente, ana, c, { empresa: "020010", arquivo: "4t25.pdf", endereco: "https://ri.exemplo.com/4t25.pdf", paginas: RELEASE })).toEqual({ ok: true });
  return c;
}
// O que a tela destaca como "sem fonte": nada do que o app monta com fonte pode sair assim.
const semAviso = (p: { texto: string; citacoes: unknown[] }) => renderToStaticMarkup(createElement(Texto, { texto: p.texto, fontes: p.citacoes.length })).match(/<mark[^>]*>.*?<\/mark>/g) ?? [];
const qual = (indicador: string) => ({ empresa: "020010", indicador, leitura: 1 });

test("critério 41: a página Comparáveis traz os números do Excel e só muda depois do aceite", async () => {
  const c = await lido();
  expect(await guardarComparaveis(db, ana)).toBe("Confirme antes pelo menos um número de um release.");
  for (const i of ["receita", "ebitda"]) expect(await confirmar(db, ana, c, qual(i))).toBeNull();
  sim.pedidos.length = 0;
  expect(await guardarComparaveis(db, ana)).toBeNull();
  expect(sim.pedidos).toHaveLength(0);
  expect(await pagina("Comparáveis")).toBeUndefined();
  const m = await aberta();
  expect(m).toMatchObject({ tipo: "fonte", fonte: { titulo: "Release de Equatorial: 4t25.pdf", url: "https://ri.exemplo.com/4t25.pdf", tipo: "empresa" } });
  expect(await guardarComparaveis(db, ana)).toMatch(/Termine antes a mudança/);
  expect(await aceitar()).toBeNull();

  const p = (await pagina("Comparáveis"))!;
  expect(p).toMatchObject({ estado: "aceita", versao: 1 });
  const tabela = tabelaDe(c, brutosDe(c, await releasesDe(db, ana, c)));
  const linhas = p.texto.split("\n").filter((l) => l.startsWith("|")).map((l) => l.split("|").slice(1, -1).map((x) => x.replace(/\s*\[\d+\]/g, "").trim()));
  let vistas = 0;
  tabela.colunas.forEach((coluna, i) => {
    const linha = linhas.find((l) => l[0] === coluna.titulo);
    const valores = [...tabela.linhas.map((l) => l.celulas[i]), tabela.medianas[i]].map((x) => mostrar(x, coluna.formato));
    if (linha) { expect(linha.slice(1, -1), coluna.titulo).toEqual(valores); vistas++; } else expect(new Set(valores)).toEqual(new Set(["—"]));
  });
  expect(vistas).toBe(10); // seis da CVM, receita e EBITDA informados e as duas diferenças
  expect(p.texto).toContain("12.190,0");
  expect(p.texto).not.toContain("41.926,0"); // por conferir não entra
  expect(p.texto).toContain("Falta conferir um número dos releases");
  expect(semAviso(p)).toEqual([]);

  // cada número informado aponta para a página do release em que está
  const release = (await fontes()).find((f) => f.titulo.startsWith("Release"))!;
  const n = Number(/12\.190,0 \[(\d+)\]/.exec(p.texto)![1]);
  expect(p.citacoes[n - 1]).toEqual({ fonteId: release.id, bloco: 0 });
  expect(release.blocos).toEqual([{ rotulo: "página 3", texto: RELEASE[0].texto }]);
  expect((await passosDoCerebro(db, ana))[4]).toBe(true);
});

test("guardar de novo só propõe se algo mudou; número corrigido em página não guardada vira nota do aluno na fonte", async () => {
  const c = await lido();
  await confirmar(db, ana, c, qual("ebitda"));
  await guardarComparaveis(db, ana);
  await aceitar();
  const antes = (await fontes()).length;
  expect(await guardarComparaveis(db, ana)).toMatch(/já está em dia/);
  expect(await fontes()).toHaveLength(antes);
  expect(await corrigir(db, ana, c, qual("divida"), { valor: "41.926", unidade: "R$ milhões", pagina: 20, criterio: "contábil" })).toBeNull();
  expect(await guardarComparaveis(db, ana)).toBeNull();
  const nova = (await fontes()).at(-1)!;
  expect(nova.url).toBeNull(); // o endereço já está na fonte anterior
  expect(nova.blocos.map((b) => b.rotulo)).toEqual(["página 3", "página 20"]);
  expect(nova.blocos[1].texto).toMatch(/conferido pelo aluno[^]*Dívida líquida[^]*41\.926,0/i);
  expect((await aberta()).itens).toMatchObject([{ slug: "comparaveis", proposta: { situacao: "espera" } }]);
  expect(await aceitar()).toBeNull();
  expect(await pagina("Comparáveis")).toMatchObject({ versao: 2, estado: "aceita", texto: expect.stringContaining("41.926,0") });
});

test("comparáveis: só na cobertura, com a estrutura aprovada, e cada aluno com os seus", async () => {
  expect(await guardarComparaveis(db, ana)).toBe("Você ainda não tem um cérebro.");
  await comecar();
  expect(await guardarComparaveis(db, ana)).toMatch(/Aprove a estrutura/);
  await criarCerebro(db, bia, { modelo: "contratos", assunto: "x", objetivo: "y" });
  expect(await guardarComparaveis(db, bia)).toMatch(/Cobertura de setor/);
});

// ---- Contrato ----

const montar = async (id = ana) => {
  responder(QUADRO);
  expect(await montarQuadro(db, sim.cliente, id, { nome: "Concessão [1] | Rio", paginas: PAGINAS_DO_CONTRATO.map((l, i) => ({ numero: i + 1, texto: l.join("\n") })) })).toEqual({ ok: true });
};
const conferir = async (quantas = 5) => { for (const l of (await contratoDe(db, ana)).contrato!.amostra.slice(0, quantas)) expect(await marcar(db, ana, l.id, l.versao, true)).toBeNull(); };

test("o contrato só vai para a wiki com as cinco linhas conferidas, e o cérebro de contratos também recebe", async () => {
  await criarCerebro(db, ana, { modelo: "contratos", assunto: "Concessões", objetivo: "Trabalho" });
  await aprovar();
  expect(await guardarContrato(db, ana)).toBe("Anexe antes um contrato.");
  await montar();
  await conferir(4);
  expect(await guardarContrato(db, ana)).toBe("Confira antes as linhas sorteadas. Falta 1.");
  expect((await fontes()).some((f) => f.titulo.includes("Concessão"))).toBe(false);
  await conferir();
  sim.pedidos.length = 0;
  expect(await guardarContrato(db, ana)).toBeNull();
  expect(sim.pedidos).toHaveLength(0);
  expect(await aceitar("Multa pesada.")).toBeNull();

  const p = (await pagina("Obrigações do contrato"))!, { linhas } = (await contratoDe(db, ana)).contrato!;
  const fonte = (await fontes()).find((f) => f.titulo === "Concessão [1] | Rio")!;
  expect(fonte.tipo).toBe("oficial");
  for (const l of linhas.filter((x) => x.secao === "quadro")) {
    const linha = p.texto.split("\n").find((t) => t.startsWith(`| ${l.texto} |`))!;
    const n = Number(/\[(\d+)\] \|$/.exec(linha)![1]);
    expect(fonte.blocos[p.citacoes[n - 1].bloco].rotulo).toBe(`página ${l.pagina}`);
  }
  expect(semAviso(p)).toEqual([]);
  expect((await registroDe(db, (await cerebro()).id)).at(-1)).toMatchObject({ tipo: "fonte", comentario: "Multa pesada." });
  expect(await guardarContrato(db, ana)).toMatch(/já está em dia/);
});

test("linha cuja página o app não guardou sai com [sem fonte], e modelo sem contrato recusa", async () => {
  await comecar();
  await aprovar();
  await montar();
  await db("UPDATE contratos SET paginas = paginas - '2' WHERE usuario_id = $1", [ana]);
  await conferir();
  expect(await guardarContrato(db, ana)).toBeNull();
  await aceitar();
  expect(faltasDe((await pagina("Obrigações do contrato"))!.texto).length).toBeGreaterThan(0);
  await criarCerebro(db, bia, { modelo: "outro", assunto: "x", objetivo: "y" });
  expect(await guardarContrato(db, bia)).toMatch(/Contratos e regulação/);
});

test("página da lista ainda sem texto recebe o que o app monta", async () => {
  await comecar();
  await salvarPagina(db, ana, { titulo: "Obrigações do contrato", pergunta: "Quais?", fontes: [] });
  await aprovar();
  await montar();
  await conferir();
  expect(await guardarContrato(db, ana)).toBeNull();
  expect(await aceitar()).toBeNull();
  expect(await pagina("Obrigações do contrato")).toMatchObject({ versao: 1, estado: "aceita" });
});

test("cada aluno só recebe o próprio: a cobertura de um não aparece no outro", async () => {
  await comecar();
  await salvarCobertura(db, bia, "energia", TRES);
  expect(await cerebroDe(db, bia)).toBeNull();
});

test("Números não sai com destaque de sem fonte, nem com aviso de exercício diferente", async () => {
  expect(await comecar("agro", ["020745", "020516", "025496"])).toBeNull();
  expect((await pagina("Números"))!.texto).toContain("31/03/2025");
  expect(semAviso((await pagina("Números"))!)).toEqual([]);
});
