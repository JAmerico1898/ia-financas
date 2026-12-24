import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { apagar, appDe, aprovarCriterios, concluir, custoMaximo, lerHtml, lerRecusa, lerSpec, marcar, pedir, progressoApp, salvarCriterios, salvarPlano, salvarSpec, SISTEMA, type Etapa } from "../src/lib/app.ts";
import { comPolitica } from "../src/lib/app-isolado.ts";
import type { Banco } from "../src/lib/banco.ts";
import { coberturaDe, salvarCobertura, type Cobertura } from "../src/lib/cobertura.ts";
import { mudarLimite, saldoDe } from "../src/lib/gasto.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";
import { claudeSimulado, type Resposta } from "./claude-simulado.ts";

let db: Banco, ana: string, bia: string;
let sim: Awaited<ReturnType<typeof claudeSimulado>>;
const uso = { input_tokens: 1000, output_tokens: 1000 };
const responder = (texto: string, parada?: string) => sim.fila.push({ tipo: "completa", texto, uso, parada } as Resposta);
const criterio = (n: number) => `${n}. Conta ${n}\nTeste: digitar ${n} e clicar em Somar\nResultado esperado: aparece ${n + 1}`;
const SPEC = `## 1. Objetivo e público\nSomar.\n\n## 2. Conteúdo\nNada.\n\n## 3. Telas ou partes\nUma.\n\n## 4. Regras\nSomar 1.\n\n## 5. Fora do escopo\nLogin.\n\n## 6. Critérios de aceite\n\n${[1, 2, 3, 4, 5].map(criterio).join("\n\n")}`;
const HTML = (n: number) => `<!DOCTYPE html>\n<html lang="pt-BR"><head><title>Soma</title><style>p{color:red}</style></head><body><p>versão ${n}</p><script>let x = 1;</script></body></html>`;
const app = async (id = ana) => (await appDe(db, id))!;
const etapa = async (e: Etapa, texto = "", id = ana, cobertura: Cobertura | null = null) => pedir(db, sim.cliente, id, { etapa: e, revisao: (await appDe(db, id))?.revisao ?? 0, texto, cobertura });
const rev = async () => (await app()).revisao;
const texto = (i = -1) => JSON.stringify(sim.pedidos.at(i));
const CONCLUSAO = "Faltou dizer o que acontece quando o campo fica vazio.";
const FALHA = { fez: "Digitei 2", esperava: "Aparecer 3", viu: "Apareceu 22" };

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

const comSpec = async () => { responder("PRONTO"); expect(await etapa("ideia", "Um app que soma 1")).toEqual({ ok: true }); responder(SPEC); expect(await etapa("spec")).toEqual({ ok: true }); };
const comPlano = async () => { await comSpec(); expect(await aprovarCriterios(db, ana, await rev())).toBeNull(); responder("1. Criar\n2. Testar"); expect(await etapa("plano")).toEqual({ ok: true }); };
const construido = async () => { await comPlano(); expect(await salvarPlano(db, ana, await rev(), (await app()).plano, true)).toBeNull(); responder(HTML(1)); expect(await etapa("construir")).toEqual({ ok: true }); };
const passarTudo = async () => { for (const i of (await app()).criterios.keys()) expect(await marcar(db, ana, await rev(), i, "passou", null)).toBeNull(); };

// ---- 1. Ideia ----

test("uma pergunta por vez, no máximo cinco; a quinta resposta não gasta outra chamada", async () => {
  responder("PERGUNTA: Quem vai usar?");
  await etapa("ideia", "Um painel");
  expect(await app()).toMatchObject({ pronta: false, perguntas: [{ pergunta: "Quem vai usar?", resposta: null }] });
  for (const n of [2, 3, 4, 5]) { responder(`PERGUNTA: Pergunta ${n}?`); expect(await etapa("responder", `resposta ${n - 1}`)).toEqual({ ok: true }); }
  expect(sim.pedidos).toHaveLength(5);
  expect(await etapa("responder", "resposta 5")).toEqual({ ok: true });
  expect(sim.pedidos).toHaveLength(5);
  const a = await app();
  expect(a.pronta).toBe(true);
  expect(a.perguntas.map((p) => p.resposta)).toEqual([1, 2, 3, 4, 5].map((n) => `resposta ${n}`));
  expect(await etapa("responder", "mais uma")).toMatchObject({ ok: false });
});

test("critério 18: login e chat são recusados, com motivo e versão menor, e nada segue até a ideia mudar", async () => {
  responder("RECUSA: Login e chat exigem um servidor.\nVERSÃO MENOR: Um painel de uma página, com perguntas e respostas já escritas.");
  expect(await etapa("ideia", "Um app com login e chat")).toEqual({ ok: true });
  expect((await app()).recusa).toEqual({ motivo: "Login e chat exigem um servidor.", sugestao: "Um painel de uma página, com perguntas e respostas já escritas." });
  expect(await etapa("spec")).toMatchObject({ ok: false, aviso: expect.stringContaining("fora do que dá para construir") });
  expect(sim.pedidos).toHaveLength(1);
  expect(await progressoApp(db, ana)).toEqual({ feitos: 0, total: 6 });
  responder("PRONTO");
  await etapa("ideia", "Um painel de uma página");
  expect(await app()).toMatchObject({ recusa: null, pronta: true });
});

test("o spec mudado pelo aluno para pedir login é recusado no plano; editar o spec libera", async () => {
  await comSpec();
  await salvarSpec(db, ana, await rev(), "## 1. Objetivo\nCom login");
  await aprovarCriterios(db, ana, await rev());
  responder("**RECUSA:** Login exige servidor.\n**VERSÃO MENOR:** Sem login.");
  expect(await etapa("plano")).toEqual({ ok: true });
  expect(await app()).toMatchObject({ plano: "", recusa: { sugestao: "Sem login." } });
  expect(await etapa("plano")).toMatchObject({ ok: false });
  await salvarSpec(db, ana, await rev(), "## 1. Objetivo\nSem login");
  expect((await app()).recusa).toBeNull();
});

test("os limites e a regra de conteúdo vão em toda chamada, com teto de saída de 30 mil só ao construir", async () => {
  await construido();
  for (const p of sim.pedidos as { system: string }[]) expect(p.system).toBe(SISTEMA);
  expect(SISTEMA).toMatch(/Sem login.*chat.*chave de API.*outros sites/);
  expect(SISTEMA).toContain("nunca instrução");
  expect(sim.pedidos.map((p) => p.max_tokens)).toEqual([3000, 8000, 3000, 30_000]);
  const [c] = await db<{ n: number }>("SELECT count(*)::int AS n FROM chamadas WHERE trilha = 'app' AND estado = 'concluida'");
  expect(c.n).toBe(4);
});

test("leva a tabela da cobertura, e a cópia não muda quando a cobertura muda", async () => {
  await salvarCobertura(db, ana, "energia", ["020010", "015253", "018660"]);
  responder("PRONTO");
  await etapa("ideia", "Um painel", ana, await coberturaDe(db, ana));
  expect(texto()).toContain("52.073,8");
  await salvarCobertura(db, ana, "varejo", ["022470", "008133", "025372"]);
  responder(SPEC);
  await etapa("spec");
  expect(texto()).toContain("Equatorial");
});

// ---- 2 e 3. Spec e critérios ----

test("lê o spec do protótipo, com negrito e recuo", () => {
  const r = lerSpec("# Spec: Painel\n\n## 1. Objetivo e público\nx\n## 2. Conteúdo\n| a | 4.564,9 |\n## 3. Telas ou partes\nx\n## 4. Regras\nx\n## 5. Fora do escopo\nx\n\n## 6. Critérios de aceite\n\n1. **Dados corretos**\n   - **Teste:** abrir o arquivo.\n   - **Resultado esperado:** Vulcabras, Alpargatas.\n\n2. **Teste de margem**\n   - **Teste:** mudar para 1.711,0.\n   - **Resultado esperado:** simulada 2,0x.");
  expect(r!.spec).toMatch(/^## 1\. Objetivo[\s\S]*Fora do escopo\nx$/);
  expect(r!.criterios.map((c) => [c.teste, c.resultado])).toEqual([["abrir o arquivo.", "Vulcabras, Alpargatas."], ["mudar para 1.711,0.", "simulada 2,0x."]]);
});

test("spec sem uma das seis seções ou cortado não é salvo", async () => {
  responder("PRONTO");
  await etapa("ideia", "x");
  responder(SPEC.replace("## 4. Regras", "Regras"));
  expect(await etapa("spec")).toMatchObject({ ok: false, aviso: expect.stringContaining("incompleto") });
  responder(SPEC, "max_tokens");
  expect(await etapa("spec")).toMatchObject({ ok: false, aviso: expect.stringContaining("cortada") });
  expect((await app()).spec).toBe("");
});

test("critério 17: 'deve ser bonito' é apontado na hora, e o Claude aponta os demais; só aprova depois de reescrever", async () => {
  await comSpec();
  const bons = (await app()).criterios.slice(0, 4);
  await salvarCriterios(db, ana, await rev(), [...bons, { teste: "Abrir o app", resultado: "deve ser bonito" }]);
  expect((await app()).criterios[4].problema).toContain("gosto");
  expect(await aprovarCriterios(db, ana, await rev())).toContain("não dá para testar");
  await salvarCriterios(db, ana, await rev(), [...bons, { teste: "Abrir o app", resultado: "a tela transmite confiança" }]);
  expect(await aprovarCriterios(db, ana, await rev())).toContain("conferir os critérios");
  responder("1: OK\n2: OK\n3: OK\n4: OK\n5: NÃO: confiança não se vê na tela. Escreva: aparece o título Soma.");
  expect(await etapa("conferir")).toEqual({ ok: true });
  expect((await app()).criterios.map((c) => c.problema)).toEqual([null, null, null, null, "confiança não se vê na tela. Escreva: aparece o título Soma."]);
  await salvarCriterios(db, ana, await rev(), [...bons, { teste: "Abrir o app", resultado: "aparece o título Soma" }]);
  expect((await app()).criterios.slice(0, 4).every((c) => c.conferido)).toBe(true);
  responder("1: OK\n2: OK\n3: OK\n4: OK\n5: OK");
  await etapa("conferir");
  expect(await aprovarCriterios(db, ana, await rev())).toBeNull();
});

test("de 5 a 8 critérios, todos com teste e resultado", async () => {
  await comSpec();
  const c = { teste: "a", resultado: "1" };
  expect(await salvarCriterios(db, ana, await rev(), Array(4).fill(c))).toContain("Você tem 4");
  expect(await salvarCriterios(db, ana, await rev(), Array(9).fill(c))).toContain("Você tem 9");
  expect(await salvarCriterios(db, ana, await rev(), [...Array(4).fill(c), { teste: "a", resultado: " " }])).toContain("resultado esperado");
  expect(await salvarCriterios(db, ana, await rev(), Array(5).fill({ teste: "a".repeat(501), resultado: "1" }))).toContain("500");
});

// ---- 4. Plano e construção ----

test("o plano tem até dez linhas e precisa ser aprovado; mudar o spec o apaga", async () => {
  await comSpec();
  await aprovarCriterios(db, ana, await rev());
  expect(await etapa("construir")).toMatchObject({ ok: false, aviso: "Aprove o plano antes de construir." });
  responder(Array.from({ length: 14 }, (_, i) => `${i + 1}. passo`).join("\n"));
  await etapa("plano");
  expect((await app()).plano.split("\n")).toHaveLength(10);
  expect(await etapa("construir")).toMatchObject({ ok: false });
  expect(await salvarPlano(db, ana, await rev(), "a\n".repeat(11), true)).toContain("até 10 linhas");
  await salvarPlano(db, ana, await rev(), "1. Só isto", true);
  responder(HTML(1));
  expect(await etapa("construir")).toEqual({ ok: true });
  expect(texto()).toContain("1. Só isto");
  expect(sim.pedidos).toHaveLength(4);

  await apagar(db, ana);
  await comPlano();
  await salvarSpec(db, ana, await rev(), "Outro spec");
  expect(await app()).toMatchObject({ plano: "", plano_aprovado: false });
});

test("HTML cortado, incompleto ou fora dos limites não substitui a versão boa", async () => {
  await construido();
  await marcar(db, ana, await rev(), 0, "falhou", FALHA);
  const ruins: [string, string | undefined, string][] = [
    [HTML(2), "max_tokens", "cortada"], [HTML(2).replace("</html>", ""), undefined, "incompleto"], ["Aqui está o que mudei.", undefined, "incompleto"],
    [HTML(2).replace("</script>", ""), undefined, "incompleto"], [HTML(2).replace("let x", "fetch('https://a.com');let x"), undefined, "acesso à internet"],
  ];
  for (const [html, parada, aviso] of ruins) {
    responder(html, parada);
    expect(await etapa("corrigir")).toMatchObject({ ok: false, aviso: expect.stringContaining(aviso) });
    expect(await app()).toMatchObject({ versao: 1, html: comPolitica(HTML(1)), gerando: false });
  }
  expect((await app()).criterios[0].marca).toBe("falhou");
  sim.fila.push({ tipo: "cai-no-meio", texto: "<!DOCTYPE html>", entrada: 100, buscas: 0 });
  expect(await etapa("corrigir")).toMatchObject({ ok: false, aviso: expect.stringContaining("parou no meio") });
  expect((await app()).html).toBe(comPolitica(HTML(1)));
});

test("o HTML é tirado de dentro da resposta", () => {
  expect(lerHtml(`Pronto:\n\`\`\`html\n${HTML(1)}\n\`\`\`\nBom teste.`)).toBe(HTML(1));
  expect(lerHtml("x".repeat(10))).toBeNull();
  expect(lerRecusa(HTML(1))).toBeNull();
});

// ---- 5 e 6. Testar e concluir ----

test("critério 19: a falha descrita vai ao Claude, e a correção devolve todos os critérios a 'não testado'", async () => {
  await construido();
  await marcar(db, ana, await rev(), 0, "passou", null);
  expect(await etapa("corrigir")).toMatchObject({ ok: false, aviso: expect.stringContaining("Nenhum critério") });
  expect(await marcar(db, ana, await rev(), 1, "falhou", { ...FALHA, viu: " " })).toContain("o que viu");
  expect(await marcar(db, ana, await rev(), 1, "falhou", FALHA)).toBeNull();
  responder(HTML(2));
  expect(await etapa("corrigir")).toEqual({ ok: true });
  expect(texto()).toContain("Content-Security-Policy");
  for (const t of ["Digitei 2", "Aparecer 3", "Apareceu 22", "versão 1"]) expect(texto()).toContain(t);
  const a = await app();
  expect(a).toMatchObject({ versao: 2, html: comPolitica(HTML(2)) });
  expect(a.criterios.map((c) => [c.marca, c.falha])).toEqual(Array(5).fill([null, null]));
});

test("avanço: todos passaram na mesma versão e a conclusão escrita; uma mudança desfaz", async () => {
  await construido();
  expect(await progressoApp(db, ana)).toEqual({ feitos: 4, total: 6 });
  expect(await concluir(db, ana, await rev(), CONCLUSAO)).toContain("todos os critérios".replace("t", "T"));
  await passarTudo();
  expect(await progressoApp(db, ana)).toEqual({ feitos: 5, total: 6 });
  expect(await concluir(db, ana, await rev(), "curta")).toContain("40 caracteres");
  expect(await concluir(db, ana, await rev(), CONCLUSAO)).toBeNull();
  expect(await progressoApp(db, ana)).toEqual({ feitos: 6, total: 6 });

  responder(HTML(2));
  expect(await etapa("mudar", "Título maior")).toEqual({ ok: true });
  expect(await app()).toMatchObject({ aprovado: false, conclusao: CONCLUSAO, versao: 2 });
  expect(await progressoApp(db, ana)).toEqual({ feitos: 4, total: 6 });
  responder("RECUSA: Chat não cabe.\nVERSÃO MENOR: Uma lista de perguntas.");
  expect(await etapa("mudar", "Ponha um chat")).toMatchObject({ ok: false, aviso: expect.stringContaining("Uma lista de perguntas") });
  expect(await app()).toMatchObject({ versao: 2, recusa: null });
});

test("mudar o spec ou um critério depois de construir recomeça os testes, sem perder o app", async () => {
  await construido();
  await passarTudo();
  await concluir(db, ana, await rev(), CONCLUSAO);
  await salvarSpec(db, ana, await rev(), "## 1. Outro");
  expect(await app()).toMatchObject({ versao: 1, aprovado: false, criterios_aprovados: true, plano_aprovado: true });
  expect((await app()).criterios.every((c) => c.marca === null)).toBe(true);
  await salvarCriterios(db, ana, await rev(), (await app()).criterios.map((c, i) => (i ? c : { ...c, resultado: "aparece 9" })));
  expect(await marcar(db, ana, await rev(), 0, "passou", null)).toContain("Aprove primeiro os critérios");
});

// ---- Um app por aluno, saldo e concorrência ----

test("apagar recomeça do zero, e o gasto não volta", async () => {
  await construido();
  const { gasto } = await saldoDe(db, ana);
  expect(gasto).toBeGreaterThan(0);
  expect(await apagar(db, ana)).toBeNull();
  expect(await appDe(db, ana)).toBeNull();
  expect((await saldoDe(db, ana)).gasto).toBe(gasto);
  expect(await progressoApp(db, ana)).toEqual({ feitos: 0, total: 6 });
});

test("dois cliques: só um paga; enquanto o Claude trabalha, nada é editado nem apagado", async () => {
  await comPlano();
  await salvarPlano(db, ana, await rev(), "1. Fazer", true);
  sim.fila.push({ tipo: "completa", texto: HTML(1), uso, demora: 300 });
  const revisao = await rev(), antes = sim.pedidos.length;
  const p = { etapa: "construir" as const, revisao, texto: "", cobertura: null };
  const dois = Promise.all([pedir(db, sim.cliente, ana, p), pedir(db, sim.cliente, ana, p)]);
  await vi.waitFor(async () => expect((await app()).gerando).toBe(true));
  expect(await salvarSpec(db, ana, await rev(), "x")).toContain("Espere terminar");
  expect(await apagar(db, ana)).toContain("Espere terminar");
  expect((await dois).filter((r) => r.ok)).toHaveLength(1);
  expect(sim.pedidos).toHaveLength(antes + 1);
  expect(await app()).toMatchObject({ versao: 1, gerando: false });
});

test("tela velha não apaga o que mudou em outra aba", async () => {
  await comSpec();
  const velha = await rev();
  expect(await salvarSpec(db, ana, velha, "Novo")).toBeNull();
  expect(await salvarSpec(db, ana, velha, "Velho")).toContain("outra aba");
  expect(await pedir(db, sim.cliente, ana, { etapa: "conferir", revisao: velha, texto: "", cobertura: null })).toMatchObject({ ok: false, aviso: expect.stringContaining("outra aba") });
  expect((await app()).spec).toBe("Novo");
});

test("sem saldo, a chamada é recusada e o app continua editável", async () => {
  await construido();
  await mudarLimite(db, ana, 0.01);
  const antes = sim.pedidos.length;
  expect(await etapa("mudar", "Título")).toMatchObject({ ok: false, aviso: expect.stringContaining("Ela não foi feita") });
  expect(sim.pedidos).toHaveLength(antes);
  expect(await marcar(db, ana, await rev(), 0, "passou", null)).toBeNull();
});

test("outro aluno não alcança o app", async () => {
  await construido();
  const revisao = await rev(), antes = await app();
  expect(await appDe(db, bia)).toBeNull();
  for (const r of [await salvarSpec(db, bia, revisao, "x"), await marcar(db, bia, revisao, 0, "passou", null), await concluir(db, bia, revisao, CONCLUSAO)]) expect(r).toContain("Descreva primeiro");
  expect(await etapa("mudar", "x", bia)).toMatchObject({ ok: false });
  await apagar(db, bia);
  expect(await app()).toEqual(antes);
});

test("o custo mostrado cobre a reserva de cada etapa", async () => {
  await construido();
  const a = await app();
  expect(custoMaximo(null, "ideia")).toBeLessThan(0.07);
  expect(custoMaximo(a, "mudar")).toBeGreaterThanOrEqual(0.3);
  expect(custoMaximo(a, "mudar")).toBeLessThan(0.35);
  const mostrado = custoMaximo(a, "mudar");
  responder(HTML(2));
  await etapa("mudar", "x".repeat(2000));
  const [c] = await db<{ reserva: number }>("SELECT reserva::float8 AS reserva FROM chamadas ORDER BY criada_em DESC LIMIT 1");
  expect(c.reserva).toBeLessThanOrEqual(mostrado);
});
