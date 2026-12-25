import { beforeAll, beforeEach, expect, test } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { apagarCerebro, cerebroDe, criarCerebro, passosDoCerebro, progressoCerebro, registrar, registroDe, salvarRegras } from "../src/lib/cerebro.ts";
import { MODELOS, REGRAS_FIXAS, type Modelo } from "../src/lib/cerebro-modelos.ts";
import { ESQUEMA } from "../src/lib/esquema.ts";
import { encerrar, reservar, saldoDe } from "../src/lib/gasto.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";

let db: Banco;
let ana: string, bia: string;
const SONO = { modelo: "pesquisa" as Modelo, assunto: "Sono e memória", objetivo: "Preparar uma aula" };
beforeAll(async () => { db = await bancoDeTeste(); });
beforeEach(async () => {
  await db("DELETE FROM chamadas");
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com bia@exemplo.com");
  [ana, bia] = (await listarAlunos(db)).map((a) => a.id);
});

test("cria um cérebro em cada modelo e recusa o segundo", async () => {
  for (const modelo of ["cobertura", "pesquisa", "contratos", "proposta", "outro"] as const) {
    expect(await criarCerebro(db, ana, { ...SONO, modelo, assunto: "  Sono e\n memória " }), modelo).toBeNull();
    const c = (await cerebroDe(db, ana))!;
    expect(c).toMatchObject({ modelo, assunto: "Sono e memória", objetivo: "Preparar uma aula", estruturaAprovada: false, exemplo: false });
    for (const parte of ["Objetivo", "Tipos de página", "Nomes", "Estilo", "O que observar em cada fonte nova"]) expect(c.regras, modelo).toContain(`## ${parte}`);
    expect((await registroDe(db, c.id)).map((r) => r.tipo)).toEqual(["criacao"]);
    expect(await criarCerebro(db, ana, SONO)).toBe("Você já tem um cérebro. Baixe e apague antes de começar outro.");
    expect((await cerebroDe(db, ana))!.id).toBe(c.id);
    expect(await apagarCerebro(db, ana)).toBeNull();
  }
});

test("dois cliques em criar: um cérebro só", async () => {
  const r = await Promise.all([criarCerebro(db, ana, SONO), criarCerebro(db, ana, SONO)]);
  expect(r.filter((x) => x === null)).toHaveLength(1);
  expect(await registroDe(db, (await cerebroDe(db, ana))!.id)).toHaveLength(1);
});

test("assunto e objetivo são obrigatórios, e o modelo precisa existir", async () => {
  expect(await criarCerebro(db, ana, { ...SONO, assunto: "  " })).toBe("Escreva sobre o que é.");
  expect(await criarCerebro(db, ana, { ...SONO, objetivo: "" })).toBe("Escreva para que você vai usar.");
  expect(await criarCerebro(db, ana, { ...SONO, assunto: "a".repeat(201) })).toMatch(/200/);
  expect(await criarCerebro(db, ana, { ...SONO, objetivo: "a".repeat(1001) })).toMatch(/1\.000/);
  for (const modelo of ["inventado", "toString"]) expect(await criarCerebro(db, ana, { ...SONO, modelo: modelo as Modelo })).toBe("Escolha um ponto de partida.");
  expect(await cerebroDe(db, ana)).toBeNull();
});

test("regras acima de 8.000 letras são recusadas", async () => {
  expect(await salvarRegras(db, ana, "x")).toBe("Você ainda não tem um cérebro.");
  await criarCerebro(db, ana, SONO);
  const { regras } = (await cerebroDe(db, ana))!;
  expect(await salvarRegras(db, ana, "a".repeat(8001))).toMatch(/8\.000/);
  expect((await cerebroDe(db, ana))!.regras).toBe(regras);
  expect(await salvarRegras(db, ana, "a".repeat(8000))).toBeNull();
  expect((await cerebroDe(db, ana))!.regras).toHaveLength(8000);
});

test("mudar as regras entra no registro; salvar sem mudar, não", async () => {
  await criarCerebro(db, ana, SONO);
  const { id } = (await cerebroDe(db, ana))!;
  expect(await salvarRegras(db, ana, "## Objetivo\r\nAula")).toBeNull();
  expect((await cerebroDe(db, ana))!.regras).toBe("## Objetivo\nAula");
  expect((await registroDe(db, id)).map((r) => r.tipo)).toEqual(["criacao", "regras"]);
  expect(await salvarRegras(db, ana, "## Objetivo\nAula")).toBeNull();
  expect(await registroDe(db, id)).toHaveLength(2);
});

test("o registro guarda linhas e comentário, na ordem em que entraram", async () => {
  await criarCerebro(db, ana, SONO);
  const { id } = (await cerebroDe(db, ana))!;
  await registrar(db, id, { tipo: "fonte", titulo: "Artigo", linhas: ["Páginas aceitas: Conceitos", "Páginas recusadas: Autores"], comentario: "Muda a aula 2" });
  await registrar(db, id, { tipo: "revisao", titulo: "Revisão", linhas: [] });
  const r = await registroDe(db, id);
  expect(r[1]).toMatchObject({ tipo: "fonte", titulo: "Artigo", linhas: ["Páginas aceitas: Conceitos", "Páginas recusadas: Autores"], comentario: "Muda a aula 2" });
  expect(r[1].criadaEm).toBeInstanceOf(Date);
  expect(r[2]).toMatchObject({ tipo: "revisao", linhas: [], comentario: "" });
});

test("apagar leva fontes, páginas e registro, e não devolve o gasto", async () => {
  await criarCerebro(db, ana, SONO);
  const { id } = (await cerebroDe(db, ana))!;
  const [f] = await db<{ id: string }>("INSERT INTO cerebro_fontes (cerebro_id, slug, titulo, tipo, blocos) VALUES ($1, 'a', 'A', 'artigo', '[]') RETURNING id", [id]);
  const [p] = await db<{ id: string }>("INSERT INTO cerebro_paginas (cerebro_id, slug, titulo, pergunta, ordem) VALUES ($1, 'p', 'P', '?', 1) RETURNING id", [id]);
  await db("INSERT INTO cerebro_versoes (pagina_id, numero, origem, texto) VALUES ($1, 1, 'gerar', 'x')", [p.id]);
  const [m] = await db<{ id: string }>("INSERT INTO cerebro_mudancas (cerebro_id, fonte_id, tipo) VALUES ($1, $2, 'fonte') RETURNING id", [id, f.id]);
  await db("INSERT INTO cerebro_propostas (mudanca_id, pagina_id, titulo, versao_de_partida, texto) VALUES ($1, $2, 'P', 1, 'y')", [m.id, p.id]);
  const chamada = (await reservar(db, ana, { trilha: "cobertura", etapa: "cerebro", reserva: 0.5 }))!;
  await encerrar(db, chamada, "concluida", { entrada: 1, escrita: 0, leitura: 0, saida: 1, raciocinio: 0, buscas: 0 }, 0.2);

  expect(await apagarCerebro(db, ana)).toBeNull();
  for (const t of ["cerebros", "cerebro_fontes", "cerebro_paginas", "cerebro_versoes", "cerebro_mudancas", "cerebro_propostas", "cerebro_registro"]) expect(await db(`SELECT 1 FROM ${t}`), t).toEqual([]);
  expect(await saldoDe(db, ana)).toMatchObject({ gasto: 0.2, disponivel: 9.8 });
  expect(await apagarCerebro(db, ana)).toBe("Você ainda não tem um cérebro.");
});

test("uma aluna não lê nem altera o cérebro de outra", async () => {
  await criarCerebro(db, ana, SONO);
  expect(await cerebroDe(db, bia)).toBeNull();
  expect(await salvarRegras(db, bia, "minhas")).toBe("Você ainda não tem um cérebro.");
  expect(await apagarCerebro(db, bia)).toBe("Você ainda não tem um cérebro.");
  expect((await cerebroDe(db, ana))!.regras).not.toBe("minhas");
});

test("só o exemplo fica sem dono", async () => {
  await expect(db("INSERT INTO cerebros (modelo, assunto, objetivo, regras) VALUES ('outro', 'a', 'b', '')")).rejects.toThrow();
  await expect(db("INSERT INTO cerebros (usuario_id, modelo, assunto, objetivo, regras, exemplo) VALUES ($1, 'outro', 'a', 'b', '', true)", [ana])).rejects.toThrow();
  await db("INSERT INTO cerebros (modelo, assunto, objetivo, regras, exemplo) VALUES ('cobertura', 'a', 'b', '', true)");
  await db("DELETE FROM cerebros");
});

test("os modelos trazem as páginas da spec, e as regras fixas são seis", () => {
  const titulos = (m: Modelo) => MODELOS[m].paginas.map((p) => p.titulo);
  expect(titulos("cobertura")).toEqual(["Visão do setor", "Como o negócio ganha dinheiro", "Regulação e contratos", "Drivers e macro", "Operações e custos", "Números"]);
  expect(titulos("pesquisa")).toEqual(["Visão geral", "Conceitos", "Autores e trabalhos", "O que se sabe", "Divergências", "Perguntas em aberto"]);
  expect(titulos("contratos")).toEqual(["Visão geral", "Normas", "Obrigações e prazos", "Riscos", "O que está mudando", "Perguntas frequentes"]);
  expect(titulos("proposta")).toEqual(["A empresa", "O mercado", "Concorrentes", "Riscos", "Argumentos", "Perguntas prováveis"]);
  expect(titulos("outro")).toEqual([]);
  expect(REGRAS_FIXAS.match(/^\d\. /gm)).toEqual(["1. ", "2. ", "3. ", "4. ", "5. ", "6. "]);
});

test("o esquema roda duas vezes sem erro e mantém as tabelas da versão 1", async () => {
  await criarCerebro(db, ana, SONO);
  await db("INSERT INTO paginas (usuario_id, setor, chave, versao) VALUES ($1, 'energia', 'visao', 1)", [ana]);
  await db("INSERT INTO versoes (usuario_id, setor, chave, numero, origem, texto, fontes) VALUES ($1, 'energia', 'visao', 1, 'gerar', 'texto antigo', '[]')", [ana]);
  for (const comando of ESQUEMA.replace(/--.*$/gm, "").split(";").filter((c) => c.trim())) await db(comando);
  expect(await db("SELECT texto FROM versoes")).toEqual([{ texto: "texto antigo" }]);
  expect((await cerebroDe(db, ana))!.assunto).toBe("Sono e memória");
});

// ---- Passos ----

test("os sete passos, um a um, com o que completa cada um", async () => {
  const feitos = async () => (await passosDoCerebro(db, ana)).map(Number).join("");
  expect(await feitos()).toBe("0000000");
  await criarCerebro(db, ana, SONO);
  const { id } = (await cerebroDe(db, ana))!;
  expect(await feitos()).toBe("1000000");

  const guardar = (slug: string, tipo = "artigo") => db("INSERT INTO cerebro_fontes (cerebro_id, slug, titulo, tipo, blocos) VALUES ($1, $2, $2, $3, '[]')", [id, slug, tipo]);
  await guardar("cvm", "cvm"); await guardar("a"); await guardar("b");
  expect(await feitos()).toBe("1000000"); // a da CVM é do app, e não do aluno
  await guardar("c");
  expect(await feitos()).toBe("1100000");

  await db("INSERT INTO cerebro_paginas (cerebro_id, slug, titulo, pergunta, ordem, versao, estado) VALUES ($1, 'p', 'P', '?', 1, 1, 'aceita'), ($1, 'q', 'Q', '?', 2, 1, 'revisao')", [id]);
  await db("UPDATE cerebros SET estrutura_aprovada = true WHERE id = $1", [id]);
  expect(await feitos()).toBe("1110000");
  await db("INSERT INTO cerebro_paginas (cerebro_id, slug, titulo, pergunta, ordem, inicial, estado) VALUES ($1, 'nova', 'Nova', '?', 3, false, 'revisao')", [id]); // veio depois: não conta
  await db("UPDATE cerebro_paginas SET estado = 'aceita' WHERE slug = 'q'");
  expect(await feitos()).toBe("1111000");

  await db("INSERT INTO cerebro_mudancas (cerebro_id, tipo) VALUES ($1, 'fonte')", [id]);
  await db("INSERT INTO cerebro_mudancas (cerebro_id, tipo, situacao) VALUES ($1, 'revisao', 'decidida')", [id]);
  expect(await feitos()).toBe("1111000");
  await db("UPDATE cerebro_mudancas SET situacao = 'decidida'");
  expect(await feitos()).toBe("1111100");

  const perguntar = (tipo: string, onde = id) => db("INSERT INTO chat_perguntas (usuario_id, setor, pergunta, tipo) VALUES ($1, $2, '?', $3)", [ana, onde, tipo]);
  await perguntar("wiki"); await perguntar("wiki"); await perguntar("fora"); await perguntar("wiki", "energia");
  await registrar(db, id, { tipo: "revisao", titulo: "Revisão", linhas: [] });
  expect(await feitos()).toBe("1111100");
  await perguntar("wiki");
  expect(await feitos()).toBe("1111110");
  await db("DELETE FROM cerebro_registro WHERE tipo = 'revisao'");
  expect(await feitos()).toBe("1111100"); // três perguntas sem revisão não bastam

  await db("UPDATE cerebros SET baixado_em = now() WHERE id = $1", [id]);
  expect(await feitos()).toBe("1111101");
  expect(await progressoCerebro(db, ana)).toEqual({ feitos: 6, total: 7 });
  expect(await progressoCerebro(db, bia)).toEqual({ feitos: 0, total: 7 });
});

test("estrutura aprovada sem nenhuma página não completa o passo das páginas", async () => {
  await criarCerebro(db, ana, SONO);
  await db("UPDATE cerebros SET estrutura_aprovada = true");
  expect(await passosDoCerebro(db, ana)).toEqual([true, false, true, false, false, false, false]);
});
