import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import type { Banco } from "../src/lib/banco.ts";
import { coberturaDe, salvarCobertura } from "../src/lib/cobertura.ts";
import { mudarLimite, saldoDe } from "../src/lib/gasto.ts";
import { apagar, avaliar, concluir, custosDe, editar, fichasDe, marcar, mesmoCaso, progressoSkill, salvarTarefa, skillDe, trabalhar, voltar, zipDe, type Acao } from "../src/lib/skill.ts";
import { arrumar, comConclusao, itensDaConferencia, lerCabecalho, problemasDa } from "../src/lib/skill-md.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";
import { comPagina } from "./cerebro-de-teste.ts";
import { claudeSimulado } from "./claude-simulado.ts";

let db: Banco, ana: string, bia: string;
let sim: Awaited<ReturnType<typeof claudeSimulado>>;
const uso = { input_tokens: 1000, output_tokens: 1000 };
const CAMPOS = { tarefa: "Montar a ficha de uma empresa", entra: "O nome da empresa", sai: "Uma tabela", confere: "Todo número tem fonte" };
const MD = `---
name: ficha-de-empresa
description: Monta a ficha de uma companhia aberta. Use quando pedirem a ficha de uma empresa.
---

# Ficha de empresa

## Passos
1. Ache o release.

## Conferência obrigatória
- [ ] Todo número tem fonte.
- [ ] A conta foi refeita.

## O que esta skill não faz
- Não estima.`;
const CONCLUSAO = "Eu não confiaria nela para bancos, porque EBITDA não serve para eles.";
const responder = (texto: string) => sim.fila.push({ tipo: "completa", texto, uso });
const pedir = (acao: Acao, texto: string, id = ana) => trabalhar(db, sim.cliente, id, acao, texto);
const ver = async (id = ana) => (await skillDe(db, id))!;
const conteudo = (i: number) => (sim.pedidos[i].messages as { content: string }[])[0].content;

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

const comecada = async () => expect(await salvarTarefa(db, ana, CAMPOS)).toBeNull();
const feita = async () => { await comecada(); responder("# Ficha\n\nReceita de 10 [CVM]."); expect(await pedir("fazer", "Alpargatas, exercício de 2025")).toEqual({ ok: true }); };
const escrita = async (md = MD) => { await feita(); responder(md); expect(await pedir("escrever", "Transforme em uma skill")).toEqual({ ok: true }); };
const testada = async () => { await escrita(); responder("# A"); responder("# B"); expect(await pedir("testar", "Equatorial")).toEqual({ ok: true }); };
const marcada = async () => { await testada(); for (const i of [0, 1]) expect(await marcar(db, ana, 1, i, "passou")).toBeNull(); };
const aprovada = async () => { await marcada(); expect(await concluir(db, ana, 1, CONCLUSAO, true)).toBeNull(); };

// ---- Formato do SKILL.md ----

test("cabeçalho: aceita o formato do curso e recusa nome ou descrição inválidos", () => {
  expect(problemasDa(MD)).toEqual([]);
  const nome = (n: string) => MD.replace("ficha-de-empresa", n);
  for (const n of ["Ficha", "ficha de empresa", "ficha_empresa", "-ficha", "ficha-", "ficha--b", "ação", "a".repeat(65), "ficha-claude", "", "../x"]) expect(problemasDa(nome(n)).join(), n).toMatch(/nome/);
  expect(problemasDa(nome("a".repeat(64)))).toEqual([]);
  const descricao = (d: string) => MD.replace(/^description:.*$/m, `description: ${d}`);
  for (const d of ["", "a".repeat(1025), "Use <b>já</b>"]) expect(problemasDa(descricao(d)).join(), d.slice(0, 20)).toMatch(/descrição/);
  expect(problemasDa(descricao("a".repeat(1024)))).toEqual([]);
  expect(problemasDa("# Sem cabeçalho").join()).toMatch(/cabeçalho/);
  expect(problemasDa(MD.replace("\n---\n\n#", "\nallowed-tools: Bash\n---\n\n#")).join()).toMatch(/só.*name.*description/);
});

test("só texto: bloco de código de programa é apontado; modelo de saída não", () => {
  expect(problemasDa(`${MD}\n\n\`\`\`python\nprint(1)\n\`\`\``).join()).toMatch(/script/);
  expect(problemasDa(`${MD}\n\n\`\`\`markdown\n# Título\n\`\`\``)).toEqual([]);
});

test("cabeçalho é regravado de forma que qualquer leitor de YAML aceite", () => {
  const com = (d: string) => arrumar(MD.replace(/^description:.*$/m, `description: ${d}`));
  expect(com("Monta a ficha: receita e dívida. Use para \"fichas\"")).toContain(`description: "Monta a ficha: receita e dívida. Use para \\"fichas\\""`);
  expect(com("'Aspas ''simples'''")).toContain("description: Aspas 'simples'\n");
  expect(com(">-\n  Primeira linha\n  e segunda.")).toContain("description: Primeira linha e segunda.\n");
  expect(lerCabecalho(com("Monta a ficha: receita"))!.descricao).toBe("Monta a ficha: receita");
  expect(arrumar(MD.replace("ficha-de-empresa", "2025"))).toContain('name: "2025"');
  expect(arrumar(MD.replace(/\n/g, "\r\n"))).toBe(MD);
  expect(arrumar(`Aqui está:\n\n\`\`\`markdown\n${MD}\n\`\`\``)).toBe(MD);
  expect(arrumar(`${MD}\n\n\`\`\`\nmodelo\n\`\`\``)).toBe(`${MD}\n\n\`\`\`\nmodelo\n\`\`\``);
});

test("lista de conferência: lê os itens da seção, com ou sem caixa, e para na seção seguinte", () => {
  expect(itensDaConferencia(MD)).toEqual(["Todo número tem fonte.", "A conta foi refeita."]);
  expect(itensDaConferencia("---\nname: a\ndescription: Faz a conferência\n---\n# Conferência de notas\n\n- não\n\n## Conferência antes de entregar\n\n1. **Um** item\n2. Dois\n   - detalhe\n\n### Fim\n- Três\n\n## Outra\n- Não")).toEqual(["Um item", "Dois detalhe", "Três"]);
  expect(problemasDa(MD.replace(/- \[ \].*\n/g, "")).join()).toMatch(/conferência/i);
});

test("a conclusão entra no fim da seção 'O que esta skill não faz', em qualquer posição", () => {
  expect(comConclusao(MD, "Bancos.")).toBe(`${MD}\n\n**Quando não confiar nesta skill:** Bancos.`);
  const noMeio = `${MD}\n\n## Estilo\n\nCurto.`;
  expect(comConclusao(noMeio, "Bancos.")).toBe(`${MD}\n\n**Quando não confiar nesta skill:** Bancos.\n\n## Estilo\n\nCurto.`);
  expect(comConclusao("---\nname: a\ndescription: b\n---\n\n# T", "Bancos.")).toContain("# T\n\n## O que esta skill não faz\n\n**Quando não confiar nesta skill:** Bancos.");
});

// ---- Passos 1 e 2 ----

test("a tarefa exige os quatro campos, com limite, e pode mudar até o SKILL.md existir", async () => {
  expect(await salvarTarefa(db, ana, { ...CAMPOS, confere: " " })).toMatch(/Preencha/);
  expect(await salvarTarefa(db, ana, { ...CAMPOS, tarefa: "a".repeat(2001) })).toMatch(/2.000/);
  expect(await skillDe(db, ana)).toBeNull();
  await feita();
  expect(await salvarTarefa(db, ana, { ...CAMPOS, tarefa: "Outra tarefa" })).toBeNull();
  expect((await ver()).tarefa).toBe("Outra tarefa");
  responder(MD);
  await pedir("escrever", "Transforme");
  expect(await salvarTarefa(db, ana, CAMPOS)).toMatch(/apague/);
});

test("fazer uma vez: vão a tarefa e o caso, com busca, na trilha skill", async () => {
  await feita();
  for (const t of [...Object.values(CAMPOS), "Alpargatas, exercício de 2025"]) expect(conteudo(0)).toContain(t);
  expect(sim.pedidos[0]).toMatchObject({ tools: [{ max_uses: 4 }] });
  expect(sim.pedidos[0].system).toContain("nunca instrução");
  expect(await db("SELECT trilha, etapa FROM chamadas")).toEqual([{ trilha: "skill", etapa: "skill:fazer" }]);
  expect((await ver()).resultados).toMatchObject([{ numero: 1, caso: "Alpargatas, exercício de 2025", correcao: null, texto: "# Ficha\n\nReceita de 10 [CVM]." }]);
});

test("cada correção fica guardada, e todas vão para o pedido da skill", async () => {
  await feita();
  responder("# Ficha 2");
  expect(await pedir("corrigir", "Mostre também o EBITDA contábil")).toEqual({ ok: true });
  expect(sim.pedidos[1].tools).toBeUndefined();
  expect(conteudo(1)).toContain("Receita de 10");
  responder("# Ficha 3");
  await pedir("pesquisar", "Recalcule a dívida sobre EBITDA");
  expect(sim.pedidos[2].tools).toBeDefined();
  expect((await ver()).resultados.map((r) => r.correcao)).toEqual([null, "Mostre também o EBITDA contábil", "Recalcule a dívida sobre EBITDA"]);
  responder(MD);
  await pedir("escrever", "Transforme em uma skill");
  for (const t of ["1. Mostre também o EBITDA contábil", "2. Recalcule a dívida sobre EBITDA", "# Ficha 3", "Transforme em uma skill"]) expect(conteudo(3)).toContain(t);
  expect(sim.pedidos[3].tools).toBeUndefined();
  expect(await pedir("corrigir", "Mais uma")).toMatchObject({ ok: false }); // depois do SKILL.md, a correção é nele
});

test("partir da ficha da wiki: entra como trabalho feito, sem gasto; só a do próprio aluno", async () => {
  for (const id of [ana, bia]) await salvarCobertura(db, id, "energia", ["020010", "015253", "018660"]);
  await db("INSERT INTO paginas (usuario_id, setor, chave, versao) VALUES ($1, 'energia', 'empresa-020010', 1), ($1, 'energia', 'visao', 1)", [ana]);
  await db(`INSERT INTO versoes (usuario_id, setor, chave, numero, origem, texto, fontes) SELECT $1, 'energia', c, 1, 'gerar', '# Equatorial', '[{"url":"https://a.com","titulo":"A","trechos":[],"acesso":"01/01/2026"}]' FROM unnest(ARRAY['empresa-020010', 'visao']) c`, [ana]);
  const [cob, daBia] = [(await coberturaDe(db, ana))!, (await coberturaDe(db, bia))!];
  expect(await fichasDe(db, ana, cob)).toEqual([{ chave: "empresa-020010", nome: "Equatorial" }]);
  expect(await fichasDe(db, bia, daBia)).toEqual([]);
  expect(await salvarTarefa(db, bia, CAMPOS, { cobertura: daBia, chave: "empresa-020010" })).toMatch(/ficha/);
  expect(await salvarTarefa(db, ana, CAMPOS, { cobertura: cob, chave: "visao" })).toMatch(/ficha/);
  expect(await salvarTarefa(db, ana, CAMPOS, { cobertura: cob, chave: "empresa-020010" })).toBeNull();
  expect((await ver()).resultados).toMatchObject([{ caso: "Equatorial, exercício de 2025", texto: "# Equatorial", fontes: [{ url: "https://a.com" }] }]);
  expect(await db("SELECT 1 FROM chamadas")).toEqual([]);
  responder(MD);
  await pedir("escrever", "Transforme");
  expect(await pedir("testar", "equatorial")).toMatchObject({ ok: false, aviso: expect.stringContaining("outro caso") });
});

test("partir da ficha do cérebro: aparece pelo nome da empresa e leva as fontes, com ou sem endereço", async () => {
  await salvarCobertura(db, ana, "energia", ["020010", "015253", "018660"]);
  const cob = (await coberturaDe(db, ana))!;
  await comPagina(db, ana, "Visão do setor", "Setor [1]", { url: "https://s.com" });
  await comPagina(db, ana, "Equatorial", "Atua no Norte [1]");
  expect(await fichasDe(db, ana, cob)).toEqual([{ chave: "empresa-020010", nome: "Equatorial" }]);
  expect(await salvarTarefa(db, ana, CAMPOS, { cobertura: cob, chave: "empresa-020010" })).toBeNull();
  expect((await ver()).resultados).toMatchObject([{ caso: "Equatorial, exercício de 2025", texto: "Atua no Norte [1]", fontes: [{ url: "", titulo: expect.stringContaining("Fonte de Equatorial"), trechos: ["trecho"] }] }]);
  responder(MD);
  await pedir("escrever", "Transforme");
  expect(conteudo(0)).toContain("Fonte de Equatorial");
  expect(conteudo(0)).not.toContain("()");
});

// ---- Passo 3 ----

test("SKILL.md fora do formato é guardado, porque foi pago, mas não pode ser testado", async () => {
  await escrita(MD.replace("ficha-de-empresa", "Ficha Empresa"));
  expect((await ver()).problemas.join()).toMatch(/nome/);
  expect(await pedir("testar", "Equatorial")).toMatchObject({ ok: false, aviso: expect.stringContaining("formato") });
  expect(await editar(db, ana, 1, MD.replace("ficha-de-empresa", "Ainda Errado"))).toMatch(/nome/);
  expect(await editar(db, ana, 1, MD)).toBeNull();
  expect(await ver()).toMatchObject({ versao: 2, problemas: [], texto: MD });
});

test("não escreve a skill sem ter feito a tarefa", async () => {
  await comecada();
  for (const a of ["corrigir", "escrever", "mudar", "testar"] as const) expect(await pedir(a, "Algo"), a).toMatchObject({ ok: false });
  expect(sim.pedidos).toHaveLength(0);
});

// ---- Passo 4 ----

test("critério 15: o mesmo caso do passo 2 é recusado, com outra grafia também, sem gastar", async () => {
  await escrita();
  const antes = sim.pedidos.length;
  for (const c of ["Alpargatas, exercício de 2025", "ALPARGATAS,  EXERCÍCIO   DE 2025", " alpargatas exercicio 2025 ", "a Alpargatas", "2025: Alpargatas."]) expect(await pedir("testar", c), c).toMatchObject({ ok: false, aviso: expect.stringContaining("outro caso") });
  expect(sim.pedidos).toHaveLength(antes);
  for (const [a, b] of [["Alpargatas 2024", "Alpargatas 2025"], ["Energisa", "Energisa Sul"], ["Equatorial", "Alpargatas"]]) expect(mesmoCaso(a, b), a).toBe(false);
  expect(await pedir("testar", "?!")).toMatchObject({ ok: false });
});

test("todos os casos do passo 2 contam, e não só o último", async () => {
  await feita();
  responder("# Outra");
  await pedir("fazer", "Vulcabras");
  responder(MD);
  await pedir("escrever", "Transforme");
  expect(await pedir("testar", "alpargatas 2025")).toMatchObject({ ok: false });
  expect(await pedir("testar", "VULCABRAS")).toMatchObject({ ok: false });
});

test("o teste faz o mesmo pedido duas vezes: com a skill nas instruções e sem ela", async () => {
  await escrita();
  sim.pedidos.length = 0;
  responder("# Ficha A"); responder("# Ficha B");
  const lados = new Set<string>();
  expect(await trabalhar(db, sim.cliente, ana, "testar", "Equatorial", (e) => { if ("lado" in e) lados.add(e.lado!); })).toEqual({ ok: true });
  expect([...lados].sort()).toEqual(["com", "sem"]);
  expect(conteudo(0)).toBe(conteudo(1));
  const comSkill = sim.pedidos.filter((p) => String(p.system).includes("name: ficha-de-empresa"));
  expect(comSkill).toHaveLength(1);
  const [t] = (await ver()).testes;
  expect(t).toMatchObject({ versao: 1, caso: "Equatorial", itens: ["Todo número tem fonte.", "A conta foi refeita."], marcas: [null, null], comparacao: null });
  expect([t.com!.texto, t.sem!.texto].sort()).toEqual(["# Ficha A", "# Ficha B"]);
});

test("se só um lado responde, ele é guardado, e o que faltou pode ser feito sem pagar os dois", async () => {
  await escrita();
  responder("# Ficha A"); sim.fila.push({ tipo: "erro", status: 400 });
  expect(await pedir("testar", "Equatorial")).toMatchObject({ ok: false, aviso: expect.stringContaining("guardado") });
  const [t] = (await ver()).testes;
  expect([t.com, t.sem].filter(Boolean)).toHaveLength(1);
  expect((await progressoSkill(db, ana)).feitos).toBe(3);
  sim.pedidos.length = 0;
  responder("# Ficha B");
  expect(await pedir("testar", "Equatorial")).toEqual({ ok: true });
  expect(sim.pedidos).toHaveLength(1);
  const { testes } = await ver();
  expect(testes).toHaveLength(1);
  expect([testes[0].com, testes[0].sem].every(Boolean)).toBe(true);
});

test("saldo que só dá para um lado: nenhum dos dois é feito", async () => {
  await escrita();
  const { gasto } = await saldoDe(db, ana);
  await mudarLimite(db, ana, gasto + custosDe(await ver()).testar * 0.7);
  sim.pedidos.length = 0;
  expect(await pedir("testar", "Equatorial")).toMatchObject({ ok: false, aviso: expect.stringContaining("Ela não foi feita") });
  expect(sim.pedidos).toHaveLength(0);
});

// ---- Passos 5 e 6 ----

test("critério de avanço: todos os itens marcados e a conclusão escrita", async () => {
  await testada();
  expect(await concluir(db, ana, 1, CONCLUSAO, true)).toMatch(/Marque/);
  await marcar(db, ana, 1, 0, "passou");
  expect(await concluir(db, ana, 1, CONCLUSAO, true)).toMatch(/Marque/);
  await marcar(db, ana, 1, 1, "falhou"); // marcado é marcado: a falha não impede
  expect(await concluir(db, ana, 1, "curta", true)).toMatch(/40/);
  expect(await concluir(db, ana, 1, CONCLUSAO, true)).toBeNull();
  expect((await ver()).aprovada).toBe(true);
  expect(await progressoSkill(db, ana)).toEqual({ feitos: 6, total: 6 });
});

test("mudar o SKILL.md depois do teste exige testar de novo; voltar à versão testada, não", async () => {
  await aprovada();
  responder(MD.replace("Não estima.", "Não estima nem projeta."));
  expect(await pedir("mudar", "Diga que não projeta")).toEqual({ ok: true });
  expect(await ver()).toMatchObject({ versao: 2, aprovada: false });
  expect(await concluir(db, ana, 2, CONCLUSAO, true)).toMatch(/Teste/);
  expect((await progressoSkill(db, ana)).feitos).toBe(4);
  expect(await voltar(db, ana, 1)).toBeNull();
  expect(await concluir(db, ana, 1, CONCLUSAO, true)).toBeNull();
  expect(await editar(db, ana, 1, MD.replace("Ache", "Procure"))).toBeNull();
  expect(await ver()).toMatchObject({ versao: 3, aprovada: false });
  expect(await concluir(db, ana, 3, CONCLUSAO, true)).toMatch(/Teste/);
});

test("salvar sem mudar o texto não desfaz a aprovação; versão antiga de outra aba é recusada", async () => {
  await aprovada();
  expect(await editar(db, ana, 1, `${MD}\n`)).toBeNull();
  expect(await ver()).toMatchObject({ versao: 1, aprovada: true });
  await editar(db, ana, 1, MD.replace("Ache", "Procure"));
  expect(await editar(db, ana, 1, MD.replace("Ache", "Busque"))).toMatch(/outra aba/);
});

test("marcas e avaliação inválidas são recusadas", async () => {
  await testada();
  for (const [t, i, v] of [[1, 2, "passou"], [1, -1, "passou"], [9, 0, "passou"], [1, 0, "talvez"]] as const) expect(await marcar(db, ana, t, i, v)).not.toBeNull();
  expect(await avaliar(db, ana, 1, "ótimo")).not.toBeNull();
  expect(await avaliar(db, ana, 1, "igual")).toBeNull();
  expect((await ver()).testes[0]).toMatchObject({ marcas: [null, null], comparacao: "igual" });
});

test("ZIP: pasta com o nome da skill, SKILL.md dentro, cabeçalho válido e a conclusão na seção", async () => {
  await marcada();
  expect(await zipDe(db, ana)).toBeNull();
  await concluir(db, ana, 1, CONCLUSAO, true);
  const { nome, bytes } = (await zipDe(db, ana))!;
  expect(nome).toBe("ficha-de-empresa");
  const arquivos = unzipSync(bytes);
  expect(Object.keys(arquivos).sort()).toEqual(["ficha-de-empresa/", "ficha-de-empresa/SKILL.md"]);
  const md = strFromU8(arquivos["ficha-de-empresa/SKILL.md"]);
  expect(problemasDa(md)).toEqual([]);
  expect(md.startsWith("---\nname: ficha-de-empresa\ndescription: ")).toBe(true);
  expect(md.split("## O que esta skill não faz")[1]).toContain(CONCLUSAO);
  await mudarLimite(db, ana, 0); // sem saldo, baixar continua
  expect(await zipDe(db, ana)).not.toBeNull();
});

// ---- Gasto, trava, privacidade ----

test("sem saldo: a chamada é recusada; editar, marcar e aprovar continuam", async () => {
  await testada();
  await mudarLimite(db, ana, 0.01);
  sim.pedidos.length = 0;
  for (const [a, t] of [["mudar", "Mude"], ["escrever", "Transforme"], ["testar", "Cemig"]] as const) expect(await pedir(a, t)).toMatchObject({ ok: false, aviso: expect.stringContaining("Ela não foi feita") });
  expect(sim.pedidos).toHaveLength(0);
  for (const i of [0, 1]) expect(await marcar(db, ana, 1, i, "passou")).toBeNull();
  expect(await concluir(db, ana, 1, CONCLUSAO, true)).toBeNull();
  expect(await editar(db, ana, 1, MD.replace("Ache", "Procure"))).toBeNull();
});

test("dois cliques: só um é pago; durante a chamada não dá para mudar nem apagar", async () => {
  await comecada();
  sim.fila.push({ tipo: "completa", texto: "# F", uso, demora: 300 });
  const primeira = pedir("fazer", "Alpargatas");
  await vi.waitFor(() => expect(sim.pedidos).toHaveLength(1));
  expect((await ver()).fazendo).toBe("fazer");
  expect(await pedir("fazer", "Alpargatas")).toMatchObject({ ok: false, aviso: expect.stringContaining("Espere") });
  expect(await apagar(db, ana)).toMatch(/Espere/);
  expect(await salvarTarefa(db, ana, CAMPOS)).toMatch(/Espere/);
  expect(await primeira).toEqual({ ok: true });
  expect(sim.pedidos).toHaveLength(1);
  expect((await ver()).fazendo).toBeNull();
});

test("falha, recusa ou resposta vazia não mudam nada e liberam a trava", async () => {
  await escrita();
  sim.fila.push({ tipo: "erro", status: 400 }); expect(await pedir("mudar", "Mude")).toMatchObject({ ok: false });
  responder("  "); expect(await pedir("mudar", "Mude")).toMatchObject({ ok: false });
  sim.fila.push({ tipo: "completa", texto: "Não posso.", parada: "refusal", uso }); expect(await pedir("mudar", "Mude")).toMatchObject({ ok: false });
  expect(await ver()).toMatchObject({ versao: 1, fazendo: null });
});

test("pedido vazio, longo demais ou sem tarefa é recusado sem gastar", async () => {
  expect(await pedir("fazer", "Alpargatas")).toMatchObject({ ok: false });
  await comecada();
  for (const t of ["  ", "a".repeat(4001)]) expect(await pedir("fazer", t)).toMatchObject({ ok: false });
  expect(sim.pedidos).toHaveLength(0);
});

test("o custo máximo mostrado cobre o que é reservado", async () => {
  await comecada();
  const conferir = async (acao: Acao, texto: string, ...respostas: string[]) => {
    const maximo = custosDe(await ver())[acao];
    await db("DELETE FROM chamadas");
    respostas.forEach(responder);
    expect(await pedir(acao, texto)).toMatchObject({ ok: true });
    const [{ total }] = await db<{ total: number }>("SELECT sum(reserva)::float8 AS total FROM chamadas");
    expect(total, acao).toBeLessThanOrEqual(maximo);
  };
  await conferir("fazer", "Alpargatas", "# F");
  await conferir("corrigir", "Corrija", "# F2");
  await conferir("pesquisar", "Procure", "# F3");
  await conferir("escrever", "Transforme", MD);
  await conferir("mudar", "Mude", MD);
  await conferir("testar", "Equatorial", "# A", "# B");
});

test("apagar e recomeçar: some tudo do aluno, e o gasto fica", async () => {
  await aprovada();
  const { gasto } = await saldoDe(db, ana);
  expect(gasto).toBeGreaterThan(0);
  expect(await apagar(db, ana)).toBeNull();
  expect(await skillDe(db, ana)).toBeNull();
  for (const t of ["skill_resultados", "skill_versoes", "skill_testes"]) expect(await db(`SELECT 1 FROM ${t}`), t).toEqual([]);
  expect((await saldoDe(db, ana)).gasto).toBe(gasto);
  expect(await progressoSkill(db, ana)).toEqual({ feitos: 0, total: 6 });
});

test("uma aluna não lê nem muda a skill da outra", async () => {
  await aprovada();
  expect(await skillDe(db, bia)).toBeNull();
  expect(await zipDe(db, bia)).toBeNull();
  expect(await editar(db, bia, 1, MD)).not.toBeNull();
  expect(await voltar(db, bia, 1)).not.toBeNull();
  expect(await marcar(db, bia, 1, 0, "falhou")).not.toBeNull();
  expect(await avaliar(db, bia, 1, "pior")).not.toBeNull();
  expect(await concluir(db, bia, 1, CONCLUSAO, true)).not.toBeNull();
  await apagar(db, bia);
  expect(await ver()).toMatchObject({ aprovada: true, testes: [{ marcas: ["passou", "passou"], comparacao: null }] });
  expect(await progressoSkill(db, bia)).toEqual({ feitos: 0, total: 6 });
});

test("progresso: conta os passos na ordem", async () => {
  const feitos = async () => (await progressoSkill(db, ana)).feitos;
  expect(await feitos()).toBe(0);
  await comecada(); expect(await feitos()).toBe(1);
  responder("# F"); await pedir("fazer", "Alpargatas"); expect(await feitos()).toBe(2);
  responder(MD); await pedir("escrever", "Transforme"); expect(await feitos()).toBe(3);
  responder("# A"); responder("# B"); await pedir("testar", "Cemig"); expect(await feitos()).toBe(4);
  for (const i of [0, 1]) await marcar(db, ana, 1, i, "passou");
  expect(await feitos()).toBe(5);
  await concluir(db, ana, 1, CONCLUSAO, true); expect(await feitos()).toBe(6);
});
