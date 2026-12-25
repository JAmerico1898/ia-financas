import { readdirSync, readFileSync } from "node:fs";
import { beforeAll, beforeEach, expect, test } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { cerebroDe, criarCerebro, registroDe, salvarRegras } from "../src/lib/cerebro.ts";
import { emBlocos, fontesDe, guardarFonte, limparTexto, listaDeFontes, paginasQueCitam, retirarFonte, slugLivre, type Bloco, type TipoDeFonte } from "../src/lib/fontes.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";

let db: Banco;
let ana: string, bia: string, cerebro: string;
const LONGO: Bloco[] = [{ rotulo: "trecho 1", texto: "O sono consolida a memória. ".repeat(60).trim() }];
const fonte = (titulo: string, mais: { url?: string; tipo?: TipoDeFonte; blocos?: Bloco[]; cortada?: boolean; resumo?: string } = {}) => ({ titulo, tipo: "artigo" as TipoDeFonte, blocos: LONGO, ...mais });
const guardar = async (titulo: string, mais = {}) => {
  const r = await guardarFonte(db, ana, fonte(titulo, mais), true);
  if (!r.ok) throw new Error(r.aviso);
  return r.id;
};
// Uma página com texto, como a tarefa de escrever vai deixar.
async function pagina(slug: string, texto: string, citacoes: { fonteId: string; bloco: number }[], fontes: string[] = [], estado = "aceita") {
  const [p] = await db<{ id: string }>("INSERT INTO cerebro_paginas (cerebro_id, slug, titulo, pergunta, ordem, fontes, versao, estado) VALUES ($1, $2, $3, '?', 1, $4::jsonb, 1, $5) RETURNING id", [cerebro, slug, `Página ${slug}`, JSON.stringify(fontes), estado]);
  await db("INSERT INTO cerebro_versoes (pagina_id, numero, origem, texto, citacoes) VALUES ($1, 1, 'gerar', $2, $3::jsonb)", [p.id, texto, JSON.stringify(citacoes)]);
  return p.id;
}
const emUso = async (id: string) => (await db<{ versao: number; estado: string; fontes: string[]; texto: string; citacoes: unknown[]; origem: string }>("SELECT p.versao, p.estado, p.fontes, v.texto, v.citacoes, v.origem FROM cerebro_paginas p JOIN cerebro_versoes v ON v.pagina_id = p.id AND v.numero = p.versao WHERE p.id = $1", [id]))[0];

beforeAll(async () => { db = await bancoDeTeste(); });
beforeEach(async () => {
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com bia@exemplo.com");
  [ana, bia] = (await listarAlunos(db)).map((a) => a.id);
  await criarCerebro(db, ana, { modelo: "pesquisa", assunto: "Sono", objetivo: "Aula" });
  cerebro = (await cerebroDe(db, ana))!.id;
});

// ---- Texto ----

test("limpar tira imagem e endereço e mantém o texto do link", () => {
  const casos: [string, string][] = [
    ["Segundo a [ANEEL](https://x), sobe.", "Segundo a ANEEL, sobe."],
    ["Veja ![gráfico da tarifa](https://x/a.png) aqui", "Veja  aqui"],
    ["[![logo](/l.png)](https://x) Texto", " Texto".trim()],
    ["Em https://x.gov.br/lei?a=1. Depois", "Em . Depois"],
    ["Em www.x.com.br, hoje", "Em , hoje"],
    ["Fim <https://x.com/a> fim", "Fim  fim"],
    ["[Sono](https://pt.wikipedia.org/wiki/Sono_(fase)) leve", "Sono leve"],
    ["[Norma](/normas/1 \"abrir\") vale", "Norma vale"],
    ["a  \r\n\r\n \r\n\r\nb", "a\n\nb"],
    ["Lei [anexo](art. 5) e nota [1](2020)", "Lei [anexo](art. 5) e nota [1](2020)"],
  ];
  for (const [antes, depois] of casos) expect(limparTexto(antes), antes).toBe(depois);
});

test("limpar um texto enorme e malformado não trava", () => {
  const vazio = " ".repeat(60_000); // com repetição ambígua, o tempo cresce com o quadrado disto
  for (const ruim of ["[".repeat(100_000) + "![".repeat(50_000) + " ".repeat(100_000), `[a](${vazio}`, `[a](/x${vazio}`, `![a](x${vazio}`, `[a](/x${vazio}"b`, "[a](/x".repeat(30_000), "www.,".repeat(40_000), `www${".".repeat(200_000)}`]) {
    const inicio = Date.now();
    limparTexto(ruim);
    expect(Date.now() - inicio, ruim.slice(0, 12)).toBeLessThan(1000);
  }
});

test("blocos juntam parágrafos, não cortam frase e não perdem texto", () => {
  const curto = "Um parágrafo de cem letras, mais ou menos, para juntar com os outros até encher o bloco inteiro aqui.";
  const frase = "Uma frase do parágrafo longo, com vírgula e o número 1.234,5 no meio, segundo o art. 5 da lei. ";
  const texto = [...Array(30).fill(curto), frase.repeat(40).trim(), "Fim."].join("\n\n");
  const blocos = emBlocos(texto);
  expect(blocos.map((b) => b.texto).join("")).toBe(texto);
  expect(blocos.length).toBeGreaterThan(4);
  expect(blocos.map((b) => b.rotulo)).toEqual(blocos.map((_, i) => `trecho ${i + 1}`));
  for (const b of blocos) {
    expect(b.texto.length).toBeLessThanOrEqual(1300);
    expect(b.texto.trimEnd()).toMatch(/\.$/);
    expect(b.texto).not.toMatch(/art\.\s*$/);
  }
  expect(emBlocos("")).toEqual([]);
  expect(emBlocos("a".repeat(5000))).toHaveLength(1); // sem fim de frase, não há onde cortar
});

test("nome de arquivo: sem acento nem símbolo, e sem repetir", () => {
  expect(slugLivre("Regulação & contratos: 2025/2026", [])).toBe("regulacao-contratos-2025-2026");
  expect(slugLivre("Receita!", ["receita"])).toBe("receita-2");
  expect(slugLivre("Receita", ["receita", "receita-2"])).toBe("receita-3");
  expect(slugLivre("../../x", [])).toBe("x");
  expect(slugLivre("睡眠", [])).toBe("sem-nome");
  expect(slugLivre("a".repeat(300), []).length).toBeLessThanOrEqual(60);
});

// ---- Guardar ----

test("guarda o texto, com data no nome, e registra", async () => {
  const id = await guardar("Sono e memória", { url: "https://exemplo.com/sono#parte", resumo: "Um resumo." });
  const [f] = await fontesDe(db, cerebro);
  expect(f).toMatchObject({ id, titulo: "Sono e memória", url: "https://exemplo.com/sono", tipo: "artigo", resumo: "Um resumo.", blocos: LONGO, cortada: false });
  expect(f.acesso).toMatch(/^\d{4}-\d\d-\d\d$/);
  expect(f.slug).toBe(`${f.acesso}_sono-e-memoria`);
  expect((await registroDe(db, cerebro)).at(-1)).toMatchObject({ tipo: "fonte", titulo: "Sono e memória" });
});

test("sem resumo do Claude, o começo do texto serve de resumo", async () => {
  await guardar("PDF enviado");
  const [f] = await fontesDe(db, cerebro);
  expect(f.resumo.length).toBeGreaterThan(50);
  expect(f.resumo.length).toBeLessThanOrEqual(400);
  expect(LONGO[0].texto.startsWith(f.resumo.replace(/…$/, ""))).toBe(true);
});

test("menos de 1.500 letras avisa 'quase sem texto', mas guarda", async () => {
  const r = await guardarFonte(db, ana, fonte("Curta", { blocos: [{ rotulo: "trecho 1", texto: "a".repeat(1499) }] }), true);
  expect(r).toMatchObject({ ok: true, aviso: expect.stringMatching(/quase sem texto/i) });
  const cheia = await guardarFonte(db, ana, fonte("Cheia", { blocos: [{ rotulo: "trecho 1", texto: "a".repeat(1500) }] }), true);
  expect(cheia.ok && cheia.aviso).toBeUndefined();
  expect(await fontesDe(db, cerebro)).toHaveLength(2);
});

test("sem a confirmação, sem texto, sem título ou grande demais: não guarda", async () => {
  expect(await guardarFonte(db, ana, fonte("A"), false)).toMatchObject({ ok: false, aviso: expect.stringMatching(/confidenciais/) });
  expect(await guardarFonte(db, ana, fonte("A", { blocos: [{ rotulo: "página 1", texto: " \n" }] }), true)).toMatchObject({ ok: false, aviso: expect.stringMatching(/não tem texto/) });
  expect(await guardarFonte(db, ana, fonte("  "), true)).toMatchObject({ ok: false, aviso: expect.stringMatching(/título/) });
  expect(await guardarFonte(db, ana, fonte("A", { blocos: [{ rotulo: "trecho 1", texto: "a".repeat(600_001) }] }), true)).toMatchObject({ ok: false, aviso: expect.stringMatching(/600 mil/) });
  expect(await guardarFonte(db, ana, fonte("A", { tipo: "inventado" as TipoDeFonte }), true)).toMatchObject({ ok: false, aviso: expect.stringMatching(/tipo/) });
  for (const url of ["javascript:alert(1)", "ftp://x.com", "x"]) expect(await guardarFonte(db, ana, fonte("A", { url }), true)).toMatchObject({ ok: false, aviso: expect.stringMatching(/endereço/) });
  expect(await guardarFonte(db, bia, fonte("A"), true)).toMatchObject({ ok: false, aviso: "Você ainda não tem um cérebro." });
  expect(await fontesDe(db, cerebro)).toEqual([]);
});

test("página de PDF em branco e caractere que o banco recusa não atrapalham", async () => {
  await guardar("PDF", { blocos: [{ rotulo: "página 1", texto: "Capa\u0000 \ud800" }, { rotulo: "página 2", texto: "  " }, { rotulo: "página 3", texto: "Fim" }] });
  const [f] = await fontesDe(db, cerebro);
  expect(f.blocos.map((b) => b.rotulo)).toEqual(["página 1", "página 3"]);
  expect(f.blocos[0].texto).toMatch(/^Capa/);
});

test("endereço repetido é recusado; mesma fonte com outra data e outro endereço entra", async () => {
  await guardar("Release", { url: "https://x.com/4t25" });
  for (const url of ["https://x.com/4t25", "https://x.com/4t25#topo"]) expect(await guardarFonte(db, ana, fonte("Outro nome", { url }), true)).toMatchObject({ ok: false, aviso: expect.stringMatching(/já está/) });
  await guardar("Release", { url: "https://x.com/1t26" });
  await guardar("Nota minha");
  await guardar("Nota minha"); // sem endereço, não há como repetir
  const slugs = (await fontesDe(db, cerebro)).map((f) => f.slug.slice(11));
  expect(slugs).toEqual(["release", "release-2", "nota-minha", "nota-minha-2"]);
});

test("quatro fontes de mesmo nome guardadas ao mesmo tempo ficam com nomes diferentes", async () => {
  await Promise.all([1, 2, 3, 4].map((n) => guardar("Release", { url: `https://x.com/${n}` })));
  expect(new Set((await fontesDe(db, cerebro)).map((f) => f.slug)).size).toBe(4);
});

test("a 41ª fonte é recusada, e a da CVM não conta no limite", async () => {
  // O tipo que não conta no limite é só do app: o aluno não pode escolhê-lo.
  expect(await guardarFonte(db, ana, fonte("CVM", { tipo: "cvm" }), true)).toMatchObject({ ok: false, aviso: expect.stringMatching(/tipo/) });
  expect(await guardarFonte(db, ana, fonte("CVM", { tipo: "cvm" }), true, true)).toMatchObject({ ok: true });
  for (let i = 0; i < 40; i++) await guardar(`Fonte ${i}`);
  expect(await guardarFonte(db, ana, fonte("Mais uma"), true)).toMatchObject({ ok: false, aviso: expect.stringMatching(/40 fontes/) });
  expect(await fontesDe(db, cerebro)).toHaveLength(41);
});

// ---- Retirar ----

test("retirar fonte troca as citações dela por [sem fonte] em versão nova e devolve a página para revisão", async () => {
  const a = await guardar("A"), b = await guardar("B");
  const [sa, sb] = (await fontesDe(db, cerebro)).map((f) => f.slug);
  const c1 = { fonteId: a, bloco: 0 }, c2 = { fonteId: b, bloco: 0 }, c3 = { fonteId: a, bloco: 1 };
  const citada = await pagina("citada", "Dorme 8 h [1]. Lembra mais [2]. As duas [1] [2]. Só A [1][3].\n\n| x [3] |", [c1, c2, c3], [sa, sb]);
  const outra = await pagina("outra", "Só B [1].", [c2], [sa, sb]);
  expect(await paginasQueCitam(db, cerebro, a)).toEqual(["Página citada"]);

  expect(await retirarFonte(db, ana, a)).toBeNull();
  expect(await emUso(citada)).toEqual({
    versao: 2, estado: "revisao", origem: "retirada", fontes: [sb], citacoes: [c2],
    texto: "Dorme 8 h [sem fonte]. Lembra mais [1]. As duas [1]. Só A [sem fonte].\n\n| x [sem fonte] |",
  });
  expect(await emUso(outra)).toMatchObject({ versao: 1, estado: "aceita", fontes: [sb], texto: "Só B [1]." });
  expect((await fontesDe(db, cerebro)).map((f) => f.id)).toEqual([b]);
  expect((await registroDe(db, cerebro)).at(-1)).toMatchObject({ tipo: "fonte", titulo: "Fonte retirada: A", linhas: [expect.stringContaining("Página citada")] });
  expect(await db("SELECT numero FROM cerebro_versoes WHERE pagina_id = $1 ORDER BY numero", [citada])).toEqual([{ numero: 1 }, { numero: 2 }]);
});

test("retirar vence a proposta em espera que cita a fonte", async () => {
  const a = await guardar("A"), b = await guardar("B");
  const [m] = await db<{ id: string }>("INSERT INTO cerebro_mudancas (cerebro_id, fonte_id, tipo) VALUES ($1, $2, 'fonte') RETURNING id", [cerebro, b]);
  for (const f of [a, b]) await db("INSERT INTO cerebro_propostas (mudanca_id, titulo, texto, citacoes) VALUES ($1, $2, 'x [1]', $3::jsonb)", [m.id, f, JSON.stringify([{ fonteId: f, bloco: 0 }])]);
  expect(await retirarFonte(db, ana, a)).toBeNull();
  expect(await db("SELECT titulo, situacao FROM cerebro_propostas ORDER BY situacao")).toEqual([{ titulo: b, situacao: "espera" }, { titulo: a, situacao: "vencida" }]);
});

test("não retira fonte de página que está sendo escrita, nem de outra aluna", async () => {
  const a = await guardar("A");
  const [{ slug }] = await fontesDe(db, cerebro);
  const p = await pagina("p", "x [1]", [{ fonteId: a, bloco: 0 }], [slug]);
  await criarCerebro(db, bia, { modelo: "outro", assunto: "x", objetivo: "y" });
  expect(await retirarFonte(db, bia, a)).toBe("Esta fonte não está no seu cérebro.");
  await db("UPDATE cerebro_paginas SET gerando_ate = now() + interval '1 minute'");
  expect(await retirarFonte(db, ana, a)).toMatch(/escrevendo/);
  expect(await fontesDe(db, cerebro)).toHaveLength(1);
  expect(await emUso(p)).toMatchObject({ versao: 1, estado: "aceita" });
});

test("não existe função que altere o texto de uma fonte guardada", async () => {
  await guardar("A", { url: "https://x.com/a" });
  const b = await guardar("B");
  const [antes] = await fontesDe(db, cerebro);
  await guardarFonte(db, ana, fonte("A", { url: "https://x.com/a", blocos: [{ rotulo: "trecho 1", texto: "Outro texto. ".repeat(200) }] }), true);
  await salvarRegras(db, ana, "Regras novas");
  await retirarFonte(db, ana, b);
  expect(await fontesDe(db, cerebro)).toEqual([antes]);
  const codigo = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(`src/${f}`, "utf8"));
  for (const c of codigo) expect(c).not.toMatch(/UPDATE\s+cerebro_fontes|cerebro_fontes[^;`]*DO UPDATE/i);
});

// ---- Lista para a tela ----

test("a lista traz tamanho, avisos e o começo, sem o texto inteiro", async () => {
  await guardar("Longa", { url: "https://x.com/a", resumo: "Resumo do Claude.", cortada: true });
  await guardar("Curta", { blocos: [{ rotulo: "página 1", texto: "Só um menu." }, { rotulo: "página 2", texto: "E um rodapé." }] });
  const lista = await listaDeFontes(db, cerebro);
  const letras = LONGO[0].texto.length;
  expect(lista).toMatchObject([
    { titulo: "Longa", url: "https://x.com/a", tipo: "artigo", letras, cortada: true, quaseSemTexto: false, resumo: "Resumo do Claude." },
    { titulo: "Curta", url: null, letras: 23, cortada: false, quaseSemTexto: true, resumo: "", comeco: "Só um menu. E um rodapé." }, // sem o Claude, o resumo seria o próprio começo
  ]);
  expect(lista[0].comeco.startsWith("O sono consolida a memória. O sono")).toBe(true);
  expect(lista[0].comeco.length).toBeLessThanOrEqual(400);
  expect(lista[0]).not.toHaveProperty("blocos");
  expect(lista[0].acesso).toMatch(/^\d{4}-\d\d-\d\d$/);
});

test("fonte longa enviada também não repete o começo como resumo", async () => {
  await guardar("Longa enviada");
  expect((await listaDeFontes(db, cerebro))[0].resumo).toBe("");
});
