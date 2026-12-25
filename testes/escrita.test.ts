import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { apagarCerebro, cerebroDe, criarCerebro, passosDoCerebro, registroDe, salvarRegras } from "../src/lib/cerebro.ts";
import { compactar, faltasDe, montarPagina, trechosCitados } from "../src/lib/cerebro-texto.ts";
import { aceitarPaginas, custoDaPagina, editarPagina, escreverPagina, paginasDoCerebro, versoesDaPagina, voltarPagina } from "../src/lib/escrita.ts";
import { aprovarEstrutura, indiceDe, salvarPagina } from "../src/lib/estrutura.ts";
import { fontesDe, guardarFonte, retirarFonte, type FonteBruta } from "../src/lib/fontes.ts";
import { mudarLimite, saldoDe } from "../src/lib/gasto.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";
import { claudeSimulado, type Bloco } from "./claude-simulado.ts";

let db: Banco;
let ana: string, bia: string, cerebro: string, fontes: FonteBruta[];
let sim: Awaited<ReturnType<typeof claudeSimulado>>;
const USO = { input_tokens: 9000, output_tokens: 1000 };
const cita = (documento: number, bloco: number) => ({ documento, bloco, cited_text: "x" });
const responder = (blocos: Bloco[], extra: { parada?: string; demora?: number } = {}) => sim.fila.push({ tipo: "completa", texto: "", blocos, uso: USO, ...extra });
const gerar = (slug: string) => escreverPagina(db, sim.cliente, ana, slug, "gerar");
const pagina = async (slug: string) => (await paginasDoCerebro(db, cerebro)).find((p) => p.slug === slug)!;
const bruto = (texto: string, citacoes?: { documento: number; bloco: number }[]) => ({ type: "text", text: texto, citations: citacoes?.map((c) => ({ type: "content_block_location", document_index: c.documento, document_title: null, start_block_index: c.bloco, end_block_index: c.bloco + 1, cited_text: "x" })) ?? null }) as never;

beforeAll(async () => { db = await bancoDeTeste(); sim = await claudeSimulado(); });
afterAll(() => sim.fechar());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  sim.fila.length = sim.pedidos.length = 0;
  await db("DELETE FROM chamadas");
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com bia@exemplo.com");
  [ana, bia] = (await listarAlunos(db)).map((a) => a.id);
  await criarCerebro(db, ana, { modelo: "outro", assunto: "Sono e memória", objetivo: "Preparar uma aula" });
  cerebro = (await cerebroDe(db, ana))!.id;
  for (const [titulo, tipo] of [["Lei do sono", "oficial"], ["Jornal da noite", "noticia"], ["Estudo", "artigo"]] as const)
    await guardarFonte(db, ana, { titulo, tipo, blocos: [1, 2, 3].map((n) => ({ rotulo: `trecho ${n}`, texto: `${titulo}, parte ${n}. ${"Dormir ajuda. ".repeat(40)}` })) }, true);
  fontes = await fontesDe(db, cerebro);
  for (const t of ["Visão geral", "Fases", "Riscos"]) await salvarPagina(db, ana, { titulo: t, pergunta: `O que é ${t}?`, fontes: fontes.slice(0, 2).map((f) => f.slug) });
  await aprovarEstrutura(db, ana);
});

// ---- Texto ----

test("citação de duas fontes vira [1] e [2], cada uma com o bloco certo", async () => {
  responder([{ texto: "O sono tem fases" , citacoes: [cita(1, 2), cita(0, 0)] }, { texto: ". Dormir ajuda" }, { texto: " a memória", citacoes: [cita(1, 2)] }, { texto: "." }]);
  expect(await gerar("fases")).toEqual({ ok: true });
  expect(await pagina("fases")).toMatchObject({
    texto: "O sono tem fases [1] [2]. Dormir ajuda a memória [1].",
    citacoes: [{ fonteId: fontes[1].id, bloco: 2 }, { fonteId: fontes[0].id, bloco: 0 }],
    versao: 1, estado: "revisao", escrevendo: false,
  });
});

test("fonte que contém '[1]', '[[x]]' e '<script>' não cria citação, link nem código", () => {
  const { texto, citacoes } = montarPagina([
    bruto("Copiado [1] e \\[2\\], [[fases]] e [[1]], [[a|b]].\n\n<script>alert(1)</script>\n\n<div>Texto útil</div>\n\n<!-- oculto > -->Fim &#91;3&#93; ![foto](https://mal.example/x.png) e [clique](javascript:alert(1)). 3 < 5."),
    bruto("Verdade", [{ documento: 0, bloco: 1 }]),
  ], fontes, [], ["fases"]);
  expect(citacoes).toEqual([{ fonteId: fontes[0].id, bloco: 1 }]);
  expect(texto).not.toMatch(/\[\[|<\w|<\/|<!--|mal\.example|javascript|oculto|!\[|\]\(/);
  expect([...texto.matchAll(/\[\d+\]/g)].map((m) => m[0])).toEqual(["[1]"]);
  expect(texto).toMatch(/Verdade \[1\]$/);
  expect(texto).toContain("Texto útil");
  expect(texto).toContain("3 < 5");
});

test("link para página inexistente vira texto; para existente, fica", () => {
  const { texto } = montarPagina([bruto("Veja [Fases](fases.md), [Nada](nada.md), [fora](https://x.example) e [raiz](../fases.md).")], fontes, [], ["fases"]);
  expect(texto).toBe("Veja [Fases](fases.md), Nada, fora e raiz.");
});

test("título que o Claude repete no começo sai: quem mostra o título é o app", () => {
  expect(montarPagina([bruto("# Fases\n\n## Leve\n\nTexto")], fontes, [], []).texto).toBe("## Leve\n\nTexto");
});

test("marcador escrito pelo Claude só vale se a versão anterior tinha", () => {
  const antes = [{ fonteId: fontes[2].id, bloco: 0 }, { fonteId: fontes[0].id, bloco: 0 }];
  const r = montarPagina([bruto("Mantida [2]. Inventada [7]. "), bruto("Nova", [{ documento: 0, bloco: 1 }]), bruto(" e repetida", [{ documento: 0, bloco: 0 }])], fontes, antes, []);
  expect(r.citacoes).toEqual([{ fonteId: fontes[0].id, bloco: 0 }, { fonteId: fontes[0].id, bloco: 1 }]);
  expect(r.texto).toBe("Mantida [1]. Inventada. Nova [2] e repetida [1]"); // a citação que saiu do texto sai da lista
});

test("o Claude mantém o marcador e cita o mesmo trecho: o número aparece uma vez", () => {
  expect(montarPagina([bruto("Mantida [1]", [{ documento: 0, bloco: 0 }]), bruto(".")], fontes, [{ fonteId: fontes[0].id, bloco: 0 }], []).texto).toBe("Mantida [1].");
});

test("citação de documento ou bloco que não existe é ignorada", () => {
  expect(montarPagina([bruto("a", [{ documento: 9, bloco: 0 }, { documento: 0, bloco: 99 }])], fontes, [], [])).toEqual({ texto: "a", citacoes: [] });
});

test("compactar renumera sem mexer em link nem em ano entre colchetes", () => {
  const c = ["a", "b", "c"].map((fonteId) => ({ fonteId, bloco: 0 }));
  expect(compactar("x [3] [2024] [1](a.md) y [3]", c)).toEqual({ texto: "x [1] [2024] [1](a.md) y [1]", citacoes: [c[2]] });
});

test("'O que falta' lista a frase inteira de cada [sem fonte] e [a preencher], sem marcação", () => {
  const texto = "## Prazos\n\nO prazo é de 30 dias [1]. O **custo** é [sem fonte]. Veja [Fases](fases.md).\n\n- Multa: [a preencher]\n\n| Item | Valor |\n|---|---|\n| Taxa | [sem fonte] |\n| Juros | 2% [1] |\n";
  expect(faltasDe(texto)).toEqual(["O custo é", "Multa", "Taxa"]);
  expect(faltasDe("Tudo certo [1].")).toEqual([]);
  expect(faltasDe("[sem fonte]")).toEqual(["Trecho sem texto"]);
});

test("cada citação leva ao bloco, com um pouco do que vem antes e depois", () => {
  const blocos = [{ rotulo: "página 1", texto: "a".repeat(500) }, { rotulo: "página 2", texto: "<b>meio</b> [1]" }, { rotulo: "página 3", texto: "c".repeat(500) }];
  const [t, sumida] = trechosCitados([{ ...fontes[0], blocos }], [{ fonteId: fontes[0].id, bloco: 1 }, { fonteId: "outra", bloco: 0 }]);
  expect(t).toMatchObject({ titulo: "Lei do sono", tipo: "Documento oficial", acesso: fontes[0].acesso, url: null, rotulo: "página 2", texto: "<b>meio</b> [1]" });
  expect([t!.antes, t!.depois]).toEqual([`…${"a".repeat(300)}`, `${"c".repeat(300)}…`]);
  expect(sumida).toBeNull();
});

// ---- Pedido ----

test("a chamada não leva ferramenta nenhuma; a fonte vai em documento, com citações, e nunca no system", async () => {
  responder([{ texto: "Texto" }]);
  await gerar("fases");
  const [p] = sim.pedidos as { model: string; system: string; tools?: unknown; messages: { content: { type: string; title?: string; context?: string; citations?: unknown; source?: { type: string; content: { text: string }[] }; text?: string }[] }[] }[];
  expect(p.model).toBe("claude-sonnet-5-6");
  expect(p.tools).toBeUndefined();
  const [a, b, pedido, ...resto] = p.messages[0].content;
  expect(resto).toEqual([]);
  expect(a).toMatchObject({ type: "document", title: "Lei do sono", citations: { enabled: true }, source: { type: "content" } });
  expect(a.source!.content.map((x) => x.text)).toEqual(fontes[0].blocos.map((x) => x.texto));
  expect(b.context).toContain("Notícia");
  expect(pedido.text).toContain("O que é Fases?");
  expect(p.system).not.toContain("Dormir ajuda");
  expect(p.system).toContain("[Visão geral](visao-geral.md)");
});

test("regra do aluno 'pode estimar números' vai abaixo das fixas no system", async () => {
  await salvarRegras(db, ana, "Pode estimar números.");
  responder([{ texto: "Texto" }]);
  await gerar("fases");
  const { system } = sim.pedidos[0] as { system: string };
  expect(system).toContain("as REGRAS FIXAS valem sobre as do aluno");
  expect(system.indexOf("Nunca é estimado")).toBeGreaterThan(0);
  expect(system.indexOf("Pode estimar números.")).toBeGreaterThan(system.indexOf("Nunca é estimado"));
});

test("fontes acima de 120 mil tokens: pede ao aluno para escolher", async () => {
  for (const t of ["Grande um", "Grande dois"]) await guardarFonte(db, ana, { titulo: t, tipo: "artigo", blocos: [{ rotulo: "trecho 1", texto: "palavra ".repeat(16_000) }] }, true);
  const grandes = (await fontesDe(db, cerebro)).slice(3).map((f) => f.slug);
  const { id } = await pagina("fases");
  await salvarPagina(db, ana, { id, titulo: "Fases", pergunta: "?", fontes: grandes });
  expect(await gerar("fases")).toMatchObject({ ok: false, aviso: expect.stringMatching(/120 mil tokens.*[Ee]scolha/) });
  expect(sim.pedidos).toHaveLength(0);
  await salvarPagina(db, ana, { id, titulo: "Fases", pergunta: "?", fontes: grandes.slice(1) });
  responder([{ texto: "Texto" }]);
  expect(await gerar("fases")).toEqual({ ok: true });
});

test("sem fonte marcada, sem aprovação, sem pedido ou de outra aluna: nada é chamado", async () => {
  await salvarPagina(db, ana, { titulo: "Vazia", pergunta: "?", fontes: [] });
  expect(await gerar("vazia")).toMatchObject({ ok: false, aviso: expect.stringMatching(/fonte/) });
  expect(await gerar("nada")).toMatchObject({ ok: false, aviso: expect.stringMatching(/não está na sua lista/) });
  expect(await escreverPagina(db, sim.cliente, ana, "fases", "revisar", "Encurte")).toMatchObject({ ok: false, aviso: expect.stringMatching(/ainda não tem texto/) });
  expect(await escreverPagina(db, sim.cliente, ana, "fases", "revisar", " ")).toEqual({ ok: false, aviso: "Escreva o que mudar." });
  expect(await escreverPagina(db, sim.cliente, ana, "fases", "revisar", "a".repeat(4001))).toMatchObject({ ok: false, aviso: expect.stringMatching(/4\.000/) });
  expect(await escreverPagina(db, sim.cliente, bia, "fases", "gerar")).toEqual({ ok: false, aviso: "Você ainda não tem um cérebro." });
  await db("UPDATE cerebros SET estrutura_aprovada = false");
  expect(await gerar("fases")).toMatchObject({ ok: false, aviso: expect.stringMatching(/Aprove a estrutura/) });
  expect(sim.pedidos).toHaveLength(0);
});

test("não escreve enquanto a estrutura está sendo proposta", async () => {
  await db("UPDATE cerebros SET gerando_ate = now() + interval '5 minutes'");
  expect(await gerar("fases")).toEqual({ ok: false, aviso: "O Claude está montando a estrutura. Espere terminar." });
  expect(sim.pedidos).toHaveLength(0);
});

test("dois cliques: só uma chamada chega ao Claude", async () => {
  responder([{ texto: "Texto" }], { demora: 400 });
  const primeira = gerar("fases");
  await vi.waitFor(() => expect(sim.pedidos).toHaveLength(1));
  expect((await pagina("fases")).escrevendo).toBe(true);
  expect(await gerar("fases")).toEqual({ ok: false, aviso: "Esta página já está sendo escrita. Espere terminar." });
  expect(await aceitarPaginas(db, ana, ["fases"])).toMatch(/Fases/);
  expect(await primeira).toEqual({ ok: true });
  expect(sim.pedidos).toHaveLength(1);
});

test("sem saldo na terceira página: as duas primeiras ficam, e a terceira diz por quê", async () => {
  const c = (await cerebroDe(db, ana))!, p = await pagina("fases");
  const custo = custoDaPagina(c, p, await indiceDe(db, cerebro), fontes, "gerar");
  expect(custo).toBeLessThan(0.2);
  await mudarLimite(db, ana, custo + 0.04); // cada página custa 0,028
  for (const t of ["Um", "Dois"]) responder([{ texto: t }]);
  expect(await gerar("visao-geral")).toEqual({ ok: true });
  expect(await gerar("fases")).toEqual({ ok: true });
  expect(await gerar("riscos")).toMatchObject({ ok: false, aviso: expect.stringMatching(/seu saldo é de/) });
  expect((await paginasDoCerebro(db, cerebro)).map((x) => [x.texto, x.escrevendo])).toEqual([["Um", false], ["Dois", false], ["", false]]);
  expect((await saldoDe(db, ana)).reservado).toBe(0);
});

test("resposta vazia, recusada ou com erro não vira versão, e a página volta a ficar livre", async () => {
  responder([{ texto: " " }]);
  expect(await gerar("fases")).toMatchObject({ ok: false, aviso: expect.stringMatching(/descontada/) });
  responder([{ texto: "Não posso" }], { parada: "refusal" });
  expect(await gerar("fases")).toMatchObject({ ok: false });
  sim.fila.push({ tipo: "erro", status: 500 });
  expect(await gerar("fases")).toMatchObject({ ok: false, aviso: expect.stringMatching(/Nada foi descontado/) });
  expect(await pagina("fases")).toMatchObject({ versao: null, escrevendo: false });
  responder([{ texto: "Cortado" }], { parada: "max_tokens" });
  expect(await gerar("fases")).toMatchObject({ ok: true, aviso: expect.stringMatching(/cortado/) });
});

test("pedir uma mudança leva o texto, as citações antigas e as fontes, e mantém os números", async () => {
  responder([{ texto: "Um", citacoes: [cita(0, 0)] }, { texto: ". Dois", citacoes: [cita(1, 1)] }]);
  await gerar("fases");
  await editarPagina(db, ana, "fases", 1, "Um [1]. Dois [2]. Veja [meu link](https://aluno.example).");
  responder([{ texto: "Um [1]. Veja [meu link](https://aluno.example) e [outro](https://mal.example). Três" }, { texto: " novo", citacoes: [cita(1, 2)] }]);
  expect(await escreverPagina(db, sim.cliente, ana, "fases", "revisar", "Tire o dois")).toEqual({ ok: true });
  const [, p] = sim.pedidos as { messages: { content: { type: string; text?: string }[] }[] }[];
  expect(p.messages[0].content.filter((b) => b.type === "document")).toHaveLength(2);
  expect(p.messages[0].content.at(-1)!.text).toMatch(/Um \[1\]\. Dois \[2\][\s\S]*Tire o dois/);
  expect(await pagina("fases")).toMatchObject({
    versao: 3, texto: "Um [1]. Veja [meu link](https://aluno.example) e outro. Três novo [2]",
    citacoes: [{ fonteId: fontes[0].id, bloco: 0 }, { fonteId: fontes[1].id, bloco: 2 }],
  });
  expect((await versoesDaPagina(db, (await pagina("fases")).id)).map((v) => [v.numero, v.origem])).toEqual([[3, "revisar"], [2, "editar"], [1, "gerar"]]);
});

// ---- Aluno ----

test("editar página aceita devolve para revisão; aceitar sem comentário funciona", async () => {
  responder([{ texto: "Um", citacoes: [cita(0, 0)] }, { texto: ". Dois", citacoes: [cita(1, 1)] }]);
  await gerar("fases");
  expect(await aceitarPaginas(db, ana, ["fases"])).toBeNull();
  expect((await pagina("fases")).estado).toBe("aceita");
  expect(await editarPagina(db, ana, "fases", 1, "Só o dois [2]. Nada [9]. Ano [2024]. [Some](nada.md)")).toBeNull();
  expect(await pagina("fases")).toMatchObject({ estado: "revisao", versao: 2, texto: "Só o dois [1]. Nada [sem fonte]. Ano [2024]. Some", citacoes: [{ fonteId: fontes[1].id, bloco: 1 }] });
  expect(await editarPagina(db, ana, "fases", 1, "Outra aba")).toMatch(/mudou em outra aba/);
  expect(await editarPagina(db, ana, "fases", 2, " ")).toBe("O texto está vazio.");
  expect(await editarPagina(db, ana, "fases", 2, "a".repeat(40_001))).toMatch(/40 mil/);
  await aceitarPaginas(db, ana, ["fases"]);
  expect(await editarPagina(db, ana, "fases", 2, (await pagina("fases")).texto)).toBeNull(); // igual: não cria versão nem desfaz o aceite
  expect(await pagina("fases")).toMatchObject({ versao: 2, estado: "aceita" });
  expect(await editarPagina(db, bia, "fases", 2, "x")).toBe("Você ainda não tem um cérebro.");
});

test("aceitar várias: as que têm texto ficam aceitas, e o aviso diz quais não", async () => {
  for (const s of ["visao-geral", "fases"]) { responder([{ texto: "Texto" }]); await gerar(s); }
  expect(await aceitarPaginas(db, ana, [])).toMatch(/Marque/);
  expect(await aceitarPaginas(db, ana, ["visao-geral", "fases", "riscos"])).toBe("Não foi possível aceitar: Riscos. Uma página só pode ser aceita com texto e quando o Claude não está escrevendo nela.");
  expect((await paginasDoCerebro(db, cerebro)).map((p) => p.estado)).toEqual(["aceita", "aceita", "revisao"]);
  expect((await passosDoCerebro(db, ana))[3]).toBe(false);
  responder([{ texto: "Texto" }]);
  await gerar("riscos");
  expect(await aceitarPaginas(db, ana, ["riscos"])).toBeNull();
  expect((await passosDoCerebro(db, ana))[3]).toBe(true);
  expect(await aceitarPaginas(db, bia, ["riscos"])).toBe("Você ainda não tem um cérebro.");
});

test("voltar a uma versão devolve para revisão; se ela cita fonte retirada, a citação vira [sem fonte]", async () => {
  responder([{ texto: "Um", citacoes: [cita(0, 0)] }, { texto: ". Dois", citacoes: [cita(1, 1)] }]);
  await gerar("fases");
  await editarPagina(db, ana, "fases", 1, "Só o dois [2]");
  await aceitarPaginas(db, ana, ["fases"]);
  expect(await voltarPagina(db, ana, "fases", 9)).toBe("Essa versão não existe.");
  expect(await voltarPagina(db, ana, "fases", 1)).toBeNull();
  expect(await pagina("fases")).toMatchObject({ versao: 1, estado: "revisao", texto: "Um [1]. Dois [2]" });
  await voltarPagina(db, ana, "fases", 2);
  expect(await retirarFonte(db, ana, fontes[0].id)).toBeNull(); // a versão em uso não a cita
  expect(await voltarPagina(db, ana, "fases", 1)).toBeNull();
  expect(await pagina("fases")).toMatchObject({ versao: 3, estado: "revisao", texto: "Um [sem fonte]. Dois [1]", citacoes: [{ fonteId: fontes[1].id, bloco: 1 }] });
  expect((await db<{ texto: string }>("SELECT texto FROM cerebro_versoes WHERE numero = 1"))[0].texto).toBe("Um [1]. Dois [2]"); // a antiga não é reescrita
});

test("fonte retirada da página e do cérebro no meio da escrita não deixa citação quebrada", async () => {
  responder([{ texto: "Um", citacoes: [cita(0, 0)] }, { texto: ". Dois", citacoes: [cita(1, 1)] }], { demora: 400 });
  const escrita = gerar("fases");
  await vi.waitFor(() => expect(sim.pedidos).toHaveLength(1));
  const { id } = await pagina("fases");
  await salvarPagina(db, ana, { id, titulo: "Fases", pergunta: "?", fontes: [fontes[1].slug] });
  expect(await retirarFonte(db, ana, fontes[0].id)).toBeNull();
  expect(await escrita).toEqual({ ok: true });
  expect(await pagina("fases")).toMatchObject({ texto: "Um [sem fonte]. Dois [1]", citacoes: [{ fonteId: fontes[1].id, bloco: 1 }] });
});

test("o que muda entra no registro", async () => {
  const antes = (await registroDe(db, cerebro)).length;
  responder([{ texto: "Um" }]);
  await gerar("fases");
  responder([{ texto: "Dois" }]);
  await escreverPagina(db, sim.cliente, ana, "fases", "revisar", "Mude\ntudo");
  await editarPagina(db, ana, "fases", 2, "Três");
  await voltarPagina(db, ana, "fases", 1);
  await aceitarPaginas(db, ana, ["fases"]);
  await aceitarPaginas(db, ana, ["fases"]); // já aceita: não repete
  expect((await registroDe(db, cerebro)).slice(antes).map((r) => [r.tipo, r.titulo, r.linhas])).toEqual([
    ["edicao", "Página escrita: Fases", []], ["edicao", "Página mudada pelo Claude: Fases", ["Pedido: Mude tudo"]], ["edicao", "Página editada: Fases", []],
    ["edicao", "Volta à versão 1: Fases", []], ["edicao", "Páginas aceitas: Fases", []],
  ]);
});

test("escrever, editar e voltar não mudam o texto das fontes", async () => {
  responder([{ texto: "Um", citacoes: [cita(0, 0)] }]);
  await gerar("fases");
  await editarPagina(db, ana, "fases", 1, "Dois");
  await voltarPagina(db, ana, "fases", 1);
  expect(await fontesDe(db, cerebro)).toEqual(fontes);
});

test("apagar o cérebro no meio da escrita não derruba a chamada", async () => {
  responder([{ texto: "Um" }], { demora: 400 });
  const escrita = gerar("fases");
  await vi.waitFor(() => expect(sim.pedidos).toHaveLength(1));
  await apagarCerebro(db, ana);
  expect(await escrita).toMatchObject({ ok: false });
});
