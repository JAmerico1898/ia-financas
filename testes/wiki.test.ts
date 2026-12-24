import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { coberturaDe, salvarCobertura, type Cobertura } from "../src/lib/cobertura.ts";
import { mudarLimite, saldoDe } from "../src/lib/gasto.ts";
import { paginasDe, promptPadrao, sistema } from "../src/lib/paginas.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { concluir, custoMaximo, editar, estados, gerar, paginaDe, versoesDe, voltar } from "../src/lib/wiki.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";
import { claudeSimulado, type Bloco } from "./claude-simulado.ts";

let db: Banco, ana: string, bia: string, cob: Cobertura;
let sim: Awaited<ReturnType<typeof claudeSimulado>>;
const uso = { input_tokens: 1000, output_tokens: 1000 };
const cita = (url: string) => ({ url, title: "Título", cited_text: "trecho da fonte" });
const PAGINA: Bloco[] = [{ busca: true }, { texto: "# Visão do setor\n\n" }, { texto: "Cresceu 5%", citacoes: [cita("https://a.com")] }, { texto: "." }];
const responder = (...blocos: Bloco[]) => sim.fila.push({ tipo: "completa", texto: "", blocos, uso });
const pedir = (modo: "gerar" | "revisar" | "pesquisar", pedido: string, chave = "visao") => gerar(db, sim.cliente, ana, cob, chave, { modo, pedido });
const pagina = (chave = "visao", id = ana) => paginaDe(db, id, cob.setor.id, chave);
const CONCLUSAO = "O setor depende de reajuste, então o contrato vem antes do balanço.";

beforeAll(async () => { db = await bancoDeTeste(); sim = await claudeSimulado(); });
afterAll(() => sim.fechar());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  sim.fila.length = sim.pedidos.length = 0;
  await db("DELETE FROM chamadas");
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com bia@exemplo.com");
  [ana, bia] = (await listarAlunos(db)).map((a) => a.id);
  await salvarCobertura(db, ana, "energia", ["020010", "015253", "018660"]);
  cob = (await coberturaDe(db, ana))!;
});

const gerada = async () => { responder(...PAGINA); expect(await pedir("gerar", "Escreva a página do setor")).toEqual({ ok: true }); };

// ---- Prompts ----

test("as páginas são as cinco do setor e uma ficha por empresa", () => {
  expect(paginasDe(cob).map((p) => p.titulo)).toEqual(["Visão do setor", "Como o negócio ganha dinheiro", "Regulação e contratos", "Drivers e macro", "Operações e estrutura de custos", "Equatorial", "Energisa", "CPFL Energia"]);
});

test("Visão do setor usa a versão regulada ou a não regulada, conforme o setor", async () => {
  expect(promptPadrao(cob, "visao")).toContain("quem regula cada um e como cada elo é remunerado");
  await salvarCobertura(db, ana, "vestuario", ["010456", "019615", "011762"]);
  const calcados = (await coberturaDe(db, ana))!;
  expect(promptPadrao(calcados, "visao")).toContain("como cada elo ganha dinheiro e o que define preço e margem");
  expect(promptPadrao(calcados, "regulacao")).not.toContain("concessão");
});

test("setor não regulado: o mapa parte das empresas do aluno e só traz elo com fonte", async () => {
  await salvarCobertura(db, ana, "varejo", ["022470", "008133", "025372"]);
  const p = promptPadrao((await coberturaDe(db, ana))!, "visao");
  expect(p).toContain("a partir do elo em que estão Magazine Luiza, Lojas Renner, Assaí (Sendas)");
  expect(p).toContain("Só ponha na tabela o elo que tiver fonte");
});

test("setor não regulado: as quatro perguntas vêm com resposta, e parte das buscas vai para os contratos", async () => {
  await salvarCobertura(db, ana, "varejo", ["022470", "008133", "025372"]);
  const p = promptPadrao((await coberturaDe(db, ana))!, "regulacao");
  expect(p).toContain("São quatro buscas: duas para as normas e o que está mudando, duas para as leis dos contratos");
  expect(p).toContain("Responda cada pergunta");
  expect(promptPadrao(cob, "regulacao")).not.toContain("São quatro buscas");
});

test("setor regulado: o mapa e as normas ficam nas atividades das empresas do aluno", () => {
  expect(promptPadrao(cob, "visao")).toContain("a partir do elo em que estão Equatorial, Energisa, CPFL Energia");
  expect(promptPadrao(cob, "visao")).toContain("Só ponha na tabela o elo que tiver fonte");
  expect(promptPadrao(cob, "regulacao")).toContain("Trate só das atividades de Equatorial, Energisa, CPFL Energia");
});

test("nenhum prompt sai com colchete por preencher", () => {
  for (const p of paginasDe(cob)) expect(promptPadrao(cob, p.chave).replaceAll("[a preencher]", ""), p.chave).not.toMatch(/\[/);
});

test("as regras dizem a data de hoje", () => {
  expect(sistema(cob)).toContain(`Hoje é ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`);
});

test("as regras levam setor, empresas, citação e os números da CVM com os avisos", async () => {
  const s = sistema(cob);
  expect(s).toContain("Equatorial, Energisa, CPFL Energia");
  expect(s).toContain("Toda afirmação de fato traz a fonte");
  expect(s).toMatch(/\| Receita líquida \| 52\.073,8 \| 35\.441,4 \| 44\.367,8 \|/);
  await salvarCobertura(db, ana, "agro", ["020745", "020516", "025496"]);
  expect(sistema((await coberturaDe(db, ana))!)).toContain("São Martinho: O exercício terminou em 31/03/2025");
});

// ---- Gerar ----

test("gerar pesquisa, guarda texto, fontes, prompt e versão", async () => {
  await gerada();
  expect(await pagina()).toMatchObject({ texto: "# Visão do setor\n\nCresceu 5% [1].", versao: 1, estado: "revisao", prompt: "Escreva a página do setor", gerando: false, fontes: [{ url: "https://a.com", acesso: expect.stringMatching(/^\d\d\/\d\d\/\d{4}$/) }] });
  expect(sim.pedidos[0]).toMatchObject({ system: sistema(cob), tools: [{ max_uses: 4 }] });
  expect((sim.pedidos[0].messages as { content: string }[])[0].content).toContain("Escreva a página do setor");
});

test("o texto chega aos poucos, e a busca é avisada", async () => {
  responder(...PAGINA);
  const eventos: unknown[] = [];
  await gerar(db, sim.cliente, ana, cob, "visao", { modo: "gerar", pedido: "Escreva a página" }, (e) => eventos.push(e));
  expect(eventos[0]).toEqual({ busca: true });
  expect(eventos.slice(1).map((e) => (e as { texto: string }).texto).join("")).toBe("# Visão do setor\n\nCresceu 5%.");
});

test("critério 12: sem saldo, a chamada é recusada; ler, editar e aprovar continuam", async () => {
  await gerada();
  await mudarLimite(db, ana, 0.01);
  sim.pedidos.length = 0;
  expect(await pedir("gerar", "Escreva a página")).toMatchObject({ ok: false, aviso: expect.stringContaining("Ela não foi feita") });
  expect(sim.pedidos).toHaveLength(0);
  expect((await pagina())!.gerando).toBe(false);
  expect(await editar(db, ana, cob.setor.id, "visao", 1, "# Outro")).toBeNull();
  expect(await concluir(db, ana, cob.setor.id, "visao", 2, CONCLUSAO, true)).toBeNull();
});

test("se a chamada falha, a página anterior fica como estava e é possível tentar de novo", async () => {
  await gerada();
  sim.fila.push({ tipo: "cai-no-meio", texto: "# Metade", entrada: 10, buscas: 0 });
  expect(await pedir("gerar", "Outro prompt")).toMatchObject({ ok: false });
  expect(await pagina()).toMatchObject({ versao: 1, gerando: false, estado: "revisao" });
  await gerada();
});

test("resposta vazia ou recusada não vira versão", async () => {
  responder({ texto: "  " });
  expect(await pedir("gerar", "Escreva a página")).toMatchObject({ ok: false });
  sim.fila.push({ tipo: "completa", texto: "Não posso.", parada: "refusal", uso });
  expect(await pedir("gerar", "Escreva a página")).toMatchObject({ ok: false });
  expect((await pagina())!.versao).toBeNull();
});

test("resposta cortada no limite é guardada, com aviso", async () => {
  sim.fila.push({ tipo: "completa", texto: "# V\n\nMetade", parada: "max_tokens", uso });
  expect(await pedir("gerar", "Escreva a página")).toMatchObject({ ok: true, aviso: expect.stringContaining("cortado") });
  expect((await pagina())!.versao).toBe(1);
});

test("duas gerações da mesma página ao mesmo tempo: só uma é paga; outra página pode", async () => {
  sim.fila.push({ tipo: "completa", texto: "# V", uso, demora: 300 }, { tipo: "completa", texto: "# D", uso, demora: 300 });
  const primeira = pedir("gerar", "Escreva a página");
  await vi.waitFor(() => expect(sim.pedidos).toHaveLength(1));
  expect((await pagina())!.gerando).toBe(true);
  expect(await pedir("gerar", "Escreva a página")).toMatchObject({ ok: false, aviso: expect.stringContaining("já está") });
  expect(await pedir("gerar", "Escreva a página", "drivers")).toEqual({ ok: true });
  expect(await primeira).toEqual({ ok: true });
  expect(sim.pedidos).toHaveLength(2);
});

test("com a geração em andamento, editar, voltar e aprovar são recusados", async () => {
  await gerada();
  await db("UPDATE paginas SET gerando_ate = now() + interval '1 minute'");
  expect(await editar(db, ana, "energia", "visao", 1, "# X")).toMatch(/andamento/);
  expect(await voltar(db, ana, "energia", "visao", 1)).toMatch(/andamento/);
  expect(await concluir(db, ana, "energia", "visao", 1, CONCLUSAO, true)).toMatch(/andamento/);
  await db("UPDATE paginas SET gerando_ate = now() - interval '1 second'"); // o servidor caiu: a trava vence
  expect(await editar(db, ana, "energia", "visao", 1, "# X")).toBeNull();
});

test("pedido vazio, longo demais ou de página que não existe é recusado sem gastar", async () => {
  await gerada();
  expect(await pedir("gerar", "  ")).toMatchObject({ ok: false });
  expect(await pedir("gerar", "a".repeat(4001))).toMatchObject({ ok: false });
  expect(await pedir("gerar", "Escreva a página", "empresa-010456")).toMatchObject({ ok: false });
  expect(await pedir("revisar", "Mude", "drivers")).toMatchObject({ ok: false }); // ainda não tem texto
  expect(sim.pedidos).toHaveLength(1);
});

// ---- Revisar ----

test("pedir mudança não pesquisa: vão o texto e os trechos das fontes, e os números ficam", async () => {
  await gerada();
  responder({ texto: "# Visão do setor\n\nSubiu 5% [1]. Inventado [2]." });
  expect(await pedir("revisar", "Troque cresceu por subiu")).toEqual({ ok: true });
  const p = sim.pedidos[1] as { tools?: unknown; messages: { content: string }[] };
  expect(p.tools).toBeUndefined();
  for (const t of ["Cresceu 5% [1].", "trecho da fonte", "https://a.com", "Troque cresceu por subiu"]) expect(p.messages[0].content).toContain(t);
  expect(await pagina()).toMatchObject({ texto: "# Visão do setor\n\nSubiu 5% [1]. Inventado.", versao: 2, prompt: "Escreva a página do setor", fontes: [{ url: "https://a.com" }] });
});

test("pesquisar de novo usa a busca e soma as fontes novas às antigas", async () => {
  await gerada();
  responder({ busca: true }, { texto: "# Visão do setor\n\nCresceu 5% [1]. " }, { texto: "Caiu 2%", citacoes: [cita("https://b.com")] });
  expect(await pedir("pesquisar", "Procure dados mais novos")).toEqual({ ok: true });
  expect(sim.pedidos[1]).toMatchObject({ tools: [{ max_uses: 4 }] });
  const p = (await pagina())!;
  expect(p.texto).toBe("# Visão do setor\n\nCresceu 5% [1]. Caiu 2% [2]");
  expect(p.fontes.map((f) => f.url)).toEqual(["https://a.com", "https://b.com"]);
});

test("o custo máximo mostrado cobre a reserva, e a revisão sem busca custa bem menos", async () => {
  await gerada();
  const p = (await pagina())!;
  const maximo = (modo: "gerar" | "revisar" | "pesquisar") => custoMaximo(cob, p, modo);
  for (const modo of ["gerar", "revisar", "pesquisar"] as const) {
    responder(...PAGINA);
    await pedir(modo, `${"\n".repeat(1900)}Mude isto`);
    const [{ reserva }] = await db<{ reserva: number }>("SELECT reserva::float8 AS reserva FROM chamadas ORDER BY criada_em DESC LIMIT 1");
    expect(reserva).toBeLessThanOrEqual(maximo(modo) + 0.005);
  }
  expect(maximo("revisar")).toBeLessThan(maximo("pesquisar") / 3);
});

// ---- Editar, voltar, concluir, aprovar ----

test("editar cria versão, e voltar recupera a anterior com as fontes dela", async () => {
  await gerada();
  expect(await editar(db, ana, "energia", "visao", 1, "# Meu texto")).toBeNull();
  expect(await pagina()).toMatchObject({ texto: "# Meu texto", versao: 2 });
  expect((await versoesDe(db, ana, "energia", "visao")).map((v) => [v.numero, v.origem])).toEqual([[2, "editar"], [1, "gerar"]]);
  expect(await voltar(db, ana, "energia", "visao", 1)).toBeNull();
  expect(await pagina()).toMatchObject({ texto: "# Visão do setor\n\nCresceu 5% [1].", versao: 1, fontes: [{ url: "https://a.com" }] });
  expect(await editar(db, ana, "energia", "visao", 1, "# Terceiro")).toBeNull();
  expect((await pagina())!.versao).toBe(3);
  expect(await voltar(db, ana, "energia", "visao", 9)).toMatch(/versão/);
});

test("critério 6: não aprova sem conclusão de 40 caracteres", async () => {
  await gerada();
  for (const c of ["", "curta", ` ${"a ".repeat(3)}${" ".repeat(60)}`, "a".repeat(39)]) expect(await concluir(db, ana, "energia", "visao", 1, c, true)).toMatch(/40/);
  expect((await pagina())!.estado).toBe("revisao");
  expect(await concluir(db, ana, "energia", "visao", 1, "a".repeat(40), true)).toBeNull();
  expect((await pagina())!.estado).toBe("aprovada");
});

test("a conclusão pode ser salva incompleta, sem aprovar", async () => {
  await gerada();
  expect(await concluir(db, ana, "energia", "visao", 1, "ideia", false)).toBeNull();
  expect(await pagina()).toMatchObject({ conclusao: "ideia", estado: "revisao" });
});

test("critério 7: editar, voltar versão, revisar ou mudar a conclusão devolve a página aprovada para revisão", async () => {
  await gerada();
  const aprovar = async () => { const p = (await pagina())!; expect(await concluir(db, ana, "energia", "visao", p.versao!, CONCLUSAO, true)).toBeNull(); expect((await pagina())!.estado).toBe("aprovada"); };
  const devolvida = async () => expect(await pagina()).toMatchObject({ estado: "revisao" });
  await aprovar();
  await editar(db, ana, "energia", "visao", 1, "# Novo"); await devolvida();
  await aprovar();
  await voltar(db, ana, "energia", "visao", 1); await devolvida();
  await aprovar();
  responder(...PAGINA); await pedir("revisar", "Mude algo"); await devolvida();
  await aprovar();
  await concluir(db, ana, "energia", "visao", (await pagina())!.versao!, `${CONCLUSAO} Mais.`, false); await devolvida();
});

test("salvar sem mudar o texto não cria versão nem desfaz a aprovação", async () => {
  await gerada();
  await concluir(db, ana, "energia", "visao", 1, CONCLUSAO, true);
  expect(await editar(db, ana, "energia", "visao", 1, "# Visão do setor\r\n\r\nCresceu 5% [1].\n")).toBeNull();
  expect(await pagina()).toMatchObject({ versao: 1, estado: "aprovada" });
});

test("mudança feita sobre uma versão antiga, em outra aba, é recusada", async () => {
  await gerada();
  await editar(db, ana, "energia", "visao", 1, "# Da aba 1");
  expect(await editar(db, ana, "energia", "visao", 1, "# Da aba 2")).toMatch(/outra aba/);
  expect(await concluir(db, ana, "energia", "visao", 1, CONCLUSAO, true)).toMatch(/outra aba/);
  expect((await pagina())!.texto).toBe("# Da aba 1");
});

test("texto vazio ou longo demais não é salvo", async () => {
  await gerada();
  expect(await editar(db, ana, "energia", "visao", 1, "  ")).toMatch(/vazio/);
  expect(await editar(db, ana, "energia", "visao", 1, "a".repeat(40_001))).toMatch(/40/);
});

test("critério 14: uma aluna não lê nem muda a página da outra", async () => {
  await gerada();
  expect(await pagina("visao", bia)).toBeNull();
  expect(await editar(db, bia, "energia", "visao", 1, "# X")).not.toBeNull();
  expect(await voltar(db, bia, "energia", "visao", 1)).not.toBeNull();
  expect(await versoesDe(db, bia, "energia", "visao")).toEqual([]);
  expect((await pagina())!.versao).toBe(1);
});

test("trocar de setor não apaga as páginas; voltar ao setor as recupera", async () => {
  await gerada();
  expect(await paginaDe(db, ana, "vestuario", "visao")).toBeNull();
  expect(await estados(db, ana, "vestuario")).toEqual({});
  expect(await estados(db, ana, "energia")).toEqual({ visao: "revisao" });
});

test("remover a aluna apaga as páginas e mantém só o gasto", async () => {
  await gerada();
  expect((await saldoDe(db, ana)).gasto).toBeGreaterThan(0);
  await db("DELETE FROM usuarios WHERE id = $1", [ana]);
  expect(await db("SELECT 1 FROM paginas")).toEqual([]);
  expect(await db("SELECT 1 FROM versoes")).toEqual([]);
  expect(await db("SELECT 1 FROM chamadas")).toHaveLength(1);
});

test("os links são conferidos antes de salvar, e só os novos", async () => {
  await gerada();
  responder({ texto: "# Visão do setor\n\nCresceu 5% [1]. " }, { texto: "Caiu 3%", citacoes: [cita("https://b.com")] }, { texto: "." });
  let conferidas: string[] = [];
  await gerar(db, sim.cliente, ana, cob, "visao", { modo: "pesquisar", pedido: "Atualize" }, undefined, async (fontes, antes) => { conferidas = antes.map((f) => f.url); return fontes.map((f) => (f.url === "https://b.com" ? { ...f, foraDoAr: true } : f)); });
  expect(conferidas).toEqual(["https://a.com"]);
  expect((await pagina())!.fontes.map((f) => [f.url, f.foraDoAr])).toEqual([["https://a.com", undefined], ["https://b.com", true]]);
});
