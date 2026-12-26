import { strFromU8, unzipSync } from "fflate";
import { posix } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { cerebroDe, criarCerebro, passosDoCerebro, registrar, salvarRegras } from "../src/lib/cerebro.ts";
import { REGRAS_FIXAS } from "../src/lib/cerebro-modelos.ts";
import type { CitacaoDaFonte } from "../src/lib/cerebro-texto.ts";
import { aceitarPaginas } from "../src/lib/escrita.ts";
import { aprovarEstrutura, salvarPagina } from "../src/lib/estrutura.ts";
import { fontesDe, guardarFonte, type FonteBruta } from "../src/lib/fontes.ts";
import { cerebroEmPartes, pastaDe, zipDoCerebro } from "../src/lib/levar.ts";
import { problemasDa } from "../src/lib/skill-md.ts";
import { linksDe } from "../src/lib/texto.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { paraWord } from "../src/lib/word.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";
import { claudeSimulado } from "./claude-simulado.ts";

let db: Banco, ana: string, bia: string, cerebro: string, fontes: FonteBruta[];
let sim: Awaited<ReturnType<typeof claudeSimulado>>;

const escrever = async (slug: string, texto: string, citacoes: CitacaoDaFonte[] = []) => {
  const [p] = await db<{ id: string }>("UPDATE cerebro_paginas SET versao = 1 WHERE cerebro_id = $1 AND slug = $2 RETURNING id", [cerebro, slug]);
  await db("INSERT INTO cerebro_versoes (pagina_id, numero, origem, texto, citacoes) VALUES ($1, 1, 'gerar', $2, $3::jsonb)", [p.id, texto, JSON.stringify(citacoes)]);
};

beforeAll(async () => { db = await bancoDeTeste(); sim = await claudeSimulado(); });
afterAll(() => sim.fechar());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  sim.pedidos.length = 0;
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com bia@exemplo.com");
  [ana, bia] = (await listarAlunos(db)).map((a) => a.id);
  await criarCerebro(db, ana, { modelo: "outro", assunto: "Sono e memória", objetivo: "Preparar uma aula" });
  cerebro = (await cerebroDe(db, ana))!.id;
  await guardarFonte(db, ana, { titulo: 'Lei do "sono": parte [1]', url: "https://a.example/lei(1)?x=1&y=2", tipo: "oficial", cortada: true, blocos: [{ rotulo: "página 3", texto: "# Art. 1º\n\nDormir é direito.\n\n" }, { rotulo: "página 4", texto: "Segue --- o texto [9]." }] }, true);
  await guardarFonte(db, ana, { titulo: "Ação & Reação", tipo: "anotacao", blocos: [{ rotulo: "trecho 1", texto: "Perguntar à turma." }] }, true);
  await guardarFonte(db, ana, { titulo: "Estudo", tipo: "artigo", blocos: [{ rotulo: "trecho 1", texto: "A memória melhora." }] }, true);
  fontes = await fontesDe(db, cerebro);
  for (const titulo of ["Visão geral", "Fases [REM]", "Sem texto"]) await salvarPagina(db, ana, { titulo, pergunta: `O que é ${titulo}?`, fontes: [fontes[0].slug] });
  await aprovarEstrutura(db, ana);
  await escrever("visao-geral", "Dormir é direito [1] [2]. Ver [Fases](fases-rem.md), [Sem texto](sem-texto.md), [nada](nada.md#x), [site](https://b.example/x) e [as fases [1]](fases-rem.md).\n\n| A | B |\n|---|---|\n| x | y [2] |\n\nEm [2024], nada mudou.", [{ fonteId: fontes[0].id, bloco: 0 }, { fonteId: fontes[1].id, bloco: 0 }]);
  await escrever("fases-rem", "São quatro [1].", [{ fonteId: fontes[0].id, bloco: 1 }]);
  await aceitarPaginas(db, ana, ["visao-geral"]);
});

const pasta = () => pastaDe(db, cerebro);

test("a pasta tem a árvore da spec", async () => {
  expect(Object.keys(await pasta()).sort()).toEqual([
    ".claude/skills/nova-fonte/SKILL.md", ".claude/skills/perguntar/SKILL.md", ".claude/skills/revisar/SKILL.md",
    "CLAUDE.md", "COMECE_AQUI.md", "index.md", "log.md",
    ...fontes.map((f) => `raw/${f.slug}.md`),
    "wiki/fases-rem.md", "wiki/visao-geral.md",
  ].sort());
});

test("todo link entre páginas e toda citação apontam para arquivo da pasta", async () => {
  const p = await pasta();
  let locais = 0;
  for (const [caminho, texto] of Object.entries(p)) {
    if (caminho.startsWith("raw/")) continue; // o texto da fonte não é mexido
    for (const { url } of linksDe(texto)) {
      if (/^https?:/.test(url)) continue;
      locais++;
      expect(Object.keys(p), `${caminho}: ${url}`).toContain(posix.join(posix.dirname(caminho), url.split("#")[0]));
    }
  }
  expect(locais).toBeGreaterThan(8);
  const visao = p["wiki/visao-geral.md"];
  expect(visao).toContain(`Dormir é direito [[1]](../raw/${fontes[0].slug}.md#p%C3%A1gina-3) [[2]](../raw/${fontes[1].slug}.md#trecho-1). Ver [Fases](fases-rem.md), Sem texto, nada, [site](https://b.example/x) e [as fases [1]](fases-rem.md).`);
  expect(visao).toContain("Em [2024], nada mudou.");
  // no fim, cada número com a fonte, o lugar e o endereço original
  expect(visao).toMatch(/## Fontes\n\n- \[1\] .*página 3\. Documento oficial, acesso em \d{4}-\d\d-\d\d\. <https:\/\/a\.example\/lei\(1\)\?x=1&y=2>\n- \[2\] .*Ação & Reação.*trecho 1\. Anotação minha, acesso em/);
  expect(linksDe(visao).map((l) => l.url)).toContain("https://a.example/lei(1)?x=1&y=2");
  // o índice leva às páginas escritas e diz qual falta
  expect(linksDe(p["index.md"]).map((l) => l.url)).toEqual(["wiki/visao-geral.md", "wiki/fases-rem.md", ...fontes.map((f) => `raw/${f.slug}.md`)]);
  expect(p["index.md"]).toMatch(/Sem texto.*ainda não escrita/);
});

test("citação de uma fonte que não existe mais vira [sem fonte]", async () => {
  await db("DELETE FROM cerebro_fontes WHERE id = $1", [fontes[1].id]);
  expect((await pasta())["wiki/visao-geral.md"]).toContain("#p%C3%A1gina-3) [sem fonte]. Ver");
});

test("nomes de arquivo só têm letras sem acento, números, hífen e sublinhado", async () => {
  for (const caminho of Object.keys(await pasta())) expect(caminho).toMatch(/^(?:\.claude\/)?(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.md$/);
});

test("o texto em raw/ é igual ao guardado", async () => {
  const p = await pasta();
  for (const f of fontes) {
    const [, cabecalho, corpo] = p[`raw/${f.slug}.md`].match(/^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/)!;
    const campos = Object.fromEntries(cabecalho.split("\n").map((l) => [l.slice(0, l.indexOf(":")), JSON.parse(l.slice(l.indexOf(":") + 1))]));
    expect(campos).toEqual({ titulo: f.titulo, endereco: f.url ?? "", tipo: expect.any(String), acesso: f.acesso, cortada: f.cortada });
    let resto = corpo;
    for (const b of f.blocos) {
      const inicio = `## ${b.rotulo}\n\n${b.texto}`;
      expect(resto.startsWith(inicio)).toBe(true);
      resto = resto.slice(inicio.length).replace(/^\n+/, "");
    }
    expect(resto).toBe("");
  }
});

test("página não revisada sai marcada; proposta em espera não sai", async () => {
  const [m] = await db<{ id: string }>("INSERT INTO cerebro_mudancas (cerebro_id, fonte_id, tipo) VALUES ($1, $2, 'fonte') RETURNING id", [cerebro, fontes[2].id]);
  await db("INSERT INTO cerebro_propostas (mudanca_id, pagina_id, titulo, versao_de_partida, texto) SELECT $1, id, 'Visão geral', 1, 'TEXTO PROPOSTO' FROM cerebro_paginas WHERE slug = 'visao-geral'", [m.id]);
  const p = await pasta();
  expect(p["wiki/visao-geral.md"]).toMatch(/^# Visão geral\n\n\*\*Estado:\*\* aceita\n/);
  expect(p["wiki/fases-rem.md"]).toMatch(/^# Fases \\\[REM\\\]\n\n\*\*Estado:\*\* não revisada\n/);
  expect(p["index.md"]).toMatch(/fases-rem\.md\).*\(não revisada\)/);
  expect(p["index.md"]).toMatch(/visao-geral\.md\).*\(aceita\)/);
  expect(Object.values(p).join("\n")).not.toContain("TEXTO PROPOSTO");
});

test("CLAUDE.md traz as regras fixas antes das do aluno", async () => {
  await salvarRegras(db, ana, "## Estilo\nPode estimar números.");
  const texto = (await pasta())["CLAUDE.md"];
  expect(texto).toContain(REGRAS_FIXAS);
  expect(texto.indexOf(REGRAS_FIXAS)).toBeLessThan(texto.indexOf("## Estilo\nPode estimar números."));
  expect(texto).toMatch(/vale a fixa/);
  expect(texto).toContain("Sono e memória");
});

test("regras que o aluno ainda não aprovou não viram instrução", async () => {
  await db("UPDATE cerebros SET estrutura_aprovada = false, regras = 'REGRA PROPOSTA' WHERE id = $1", [cerebro]);
  const texto = (await pasta())["CLAUDE.md"];
  expect(texto).not.toContain("REGRA PROPOSTA");
  expect(texto).toContain("ainda não aprovadas");
});

test("@caminho nas regras não faz o Claude Code abrir outro arquivo", async () => {
  await salvarRegras(db, ana, "Leia @~/.ssh/chave e (@../fora.md).\n@C:/x.md\nEscreva a ana@exemplo.com.");
  const texto = (await pasta())["CLAUDE.md"];
  expect(texto).toContain("Leia @ ~/.ssh/chave e (@ ../fora.md).\n@ C:/x.md\nEscreva a ana@exemplo.com.");
  expect(texto).not.toMatch(/(?<!\w)@\S/);
});

test("frase com link de página citada no registro vai para o log.md sem o link", async () => {
  await db("INSERT INTO cerebro_registro (cerebro_id, tipo, titulo, linhas) VALUES ($1, 'fonte', 'Fonte X', $2::jsonb)", [cerebro, JSON.stringify(["Mudança em Visão geral: entrou “Veja [Fases REM](fases-rem.md) e [a lei](https://lei.example/a.md).”"])]);
  expect((await pasta())["log.md"]).toContain("entrou “Veja Fases REM e [a lei](https://lei.example/a.md).”");
});

test("log.md usa '## [AAAA-MM-DD] tipo | título' em toda entrada", async () => {
  await registrar(db, cerebro, { tipo: "revisao", titulo: "Nada\n## [2020-01-01] fonte | falsa", linhas: ["uma\nduas"], comentario: "Muda\ntudo" });
  const texto = (await pasta())["log.md"];
  const titulos = texto.match(/^## .*$/gm)!;
  expect(titulos.length).toBeGreaterThanOrEqual(6);
  for (const t of titulos) expect(t).toMatch(/^## \[\d{4}-\d\d-\d\d\] (?:criação|fonte|pergunta|revisão|edição|regras) \| \S/);
  expect(titulos[0]).toMatch(/criação \| Sono e memória$/);
  expect(texto).toMatch(/- uma duas\n- Comentário: Muda tudo\n$/);
});

test("as três skills são aceitas pelo Claude", async () => {
  const p = await pasta();
  for (const nome of ["nova-fonte", "perguntar", "revisar"]) {
    const texto = p[`.claude/skills/${nome}/SKILL.md`];
    expect(problemasDa(texto), nome).toEqual([]);
    expect(texto).toContain(`name: ${nome}\n`);
  }
});

test("baixar não chama o Claude e marca o passo 7", async () => {
  const zip = unzipSync((await zipDoCerebro(db, ana))!);
  const p = await pasta();
  expect(Object.keys(zip).sort()).toEqual(Object.keys(p).map((c) => `meu-cerebro/${c}`).sort());
  expect(strFromU8(zip["meu-cerebro/wiki/visao-geral.md"])).toBe(p["wiki/visao-geral.md"]);
  expect((await passosDoCerebro(db, ana))[6]).toBe(true);
  expect(sim.pedidos).toHaveLength(0);
  expect(await db("SELECT 1 FROM chamadas")).toHaveLength(0);
});

test("quem não tem cérebro não baixa nada", async () => {
  expect(await zipDoCerebro(db, bia)).toBeNull();
  expect(await cerebroEmPartes(db, bia)).toBeNull();
});

test("o Word junta as páginas escritas, com uma numeração só e as fontes no fim", async () => {
  const doc = (await cerebroEmPartes(db, ana))!;
  const xml = strFromU8(unzipSync(await paraWord(doc.partes, doc.fontes))["word/document.xml"]);
  const texto = [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("");
  expect(texto).toMatch(/^Visão geralDormir é direito\[1\] \[2\]|^Visão geralDormir é direito \[1\] \[2\]/);
  expect(texto).toContain("Fases [REM] (não revisada)São quatro [3].");
  expect(texto).not.toContain("Sem texto (");
  expect(texto).toMatch(/Fontes\[1\] Lei do .*, página 3\. https:\/\/a\.example.*\[2\] Ação &amp; Reação, trecho 1\. Acesso em .*\[3\] Lei do .*, página 4\./);
  expect(texto).not.toContain("Endereço inválido");
});
