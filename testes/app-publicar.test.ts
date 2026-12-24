import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { appDe } from "../src/lib/app.ts";
import { comPolitica, foraDosLimites } from "../src/lib/app-isolado.ts";
import { arquivosDe, empresasNoApp, guardarTela, lerRepositorio, lerSite, temChave, verificar, type Buscar } from "../src/lib/app-publicar.ts";
import type { Banco } from "../src/lib/banco.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";

let db: Banco, ana: string, bia: string;
const HTML = "<!DOCTYPE html>\n<html><head><title>Painel  de calçados</title></head><body>Alpargatas</body></html>";
const REPO = "https://github.com/ana/painel", SITE = "https://painel.vercel.app";
const CRUS = "https://raw.githubusercontent.com/ana/painel/HEAD/";
const certo = (): Record<string, () => Response> => ({
  [REPO]: () => new Response("<html>repositório</html>"), [`${SITE}/`]: () => new Response(HTML),
  [`${CRUS}index.html`]: () => new Response(HTML), [`${CRUS}SPEC.md`]: () => new Response("# Spec"), [`${CRUS}README.md`]: () => new Response("# Painel"),
});
// A rede é simulada: endereço que não está na lista responde 404 e fica registrado.
let pedidos: string[] = [];
const rede = (mudancas: Record<string, () => Response> = {}): Buscar => async (url, opcoes) => {
  pedidos.push(url);
  expect(opcoes).toMatchObject({ redirect: "manual", credentials: "omit" });
  expect(opcoes.signal).toBeInstanceOf(AbortSignal);
  return ({ ...certo(), ...mudancas }[url] ?? (() => new Response("", { status: 404 })))();
};
const desvio = (para: string) => () => new Response(null, { status: 302, headers: { location: para } });
const conferir = async (mudancas = {}, repo = REPO, site = SITE) => {
  const r = await verificar(db, ana, repo, site, rede(mudancas));
  if ("erro" in r) throw new Error(r.erro);
  return r;
};

beforeAll(async () => { db = await bancoDeTeste(); });
afterAll(() => vi.unstubAllGlobals());
beforeEach(async () => {
  pedidos = [];
  vi.stubGlobal("fetch", () => { throw new Error("teste não acessa a internet"); });
  await db("DELETE FROM usuarios");
  await cadastrar(db, "ana@exemplo.com bia@exemplo.com");
  [ana, bia] = (await listarAlunos(db)).map((a) => a.id);
  await db("INSERT INTO apps (usuario_id, ideia, spec, html, versao, aprovado, dados, criterios) VALUES ($1, 'x', '## 1. Objetivo', $2, 1, true, $3, $4::jsonb)", [ana, HTML, "Setor: Calçados.\n\n| Indicador | Alpargatas | Grendene |\n|---|---|---|", JSON.stringify([{ teste: "abrir", resultado: "aparece 1" }])]);
});

test("critério 22: só https em github.com e vercel.app, pelo host já interpretado", async () => {
  const repositorios = [
    "https://github.com.exemplo.com/ana/painel", "https://github.com@exemplo.com/ana/painel", "https://ana:senha@github.com/ana/painel", "https://github.com:8443/ana/painel", "http://github.com/ana/painel",
    "https://exemplo.com/github.com/ana/painel", "https://notgithub.com/ana/painel", "https://github.com./ana/painel", "https://gist.github.com/ana/painel", "https://github.com\\@exemplo.com/ana", "https://140.82.112.3/ana/painel",
    "https://127.0.0.1/ana/painel", "https://localhost/ana/painel", "https://[::1]/ana/painel", "https://2130706433/ana/painel", "https://gıthub.com/ana/painel", "file:///github.com/ana/painel", "javascript:alert(1)//github.com/a/b",
    "https://github.com/ana", "https://github.com/ana/..", "https://github.com/ana/painel/tree/main", "https://github.com/a%2Fb/painel", "https://github.com/ana/pai%6eel", "https://github.com/ana/painel%0d%0aHost:x", "github.com/ana/painel", "", SITE,
  ];
  for (const r of repositorios) expect(lerRepositorio(r), r).toBeNull();
  const sites = [
    "https://vercel.app.exemplo.com", "https://painel.vercel.app@exemplo.com", "https://exemplo.com#.vercel.app", "https://exemplo.com/.vercel.app", "https://exemplo.com?x=.vercel.app", "https://meuvercel.app", "http://painel.vercel.app",
    "https://painel.vercel.app:444", "https://169.254.169.254", "https://10.0.0.1", "https://[::ffff:127.0.0.1]", "https://painel.vercel.app.", "https://vercel.com", "ftp://painel.vercel.app", REPO,
  ];
  for (const s of sites) expect(lerSite(s), s).toBeNull();
  expect(lerRepositorio(" https://GitHub.com/ana/painel.git/?tab=readme#x ")).toEqual({ dono: "ana", nome: "painel" });
  expect(lerSite("https://painel-ana.vercel.app/index.html?a=1")).toBe("https://painel-ana.vercel.app");

  for (const r of repositorios) expect(await verificar(db, ana, r, SITE, rede()), r).toMatchObject({ erro: expect.stringContaining("repositório recusado") });
  for (const s of sites) expect(await verificar(db, ana, REPO, s, rede()), s).toMatchObject({ erro: expect.stringContaining("site recusado") });
  expect(pedidos).toEqual([]);
});

test("tudo certo: quatro verificações, só hosts fixos, e fica registrado que publicou", async () => {
  const r = await conferir();
  expect(r.itens.map((i) => i.ok)).toEqual([true, true, true, true]);
  expect(r).toMatchObject({ aviso: null, publicado: true });
  expect(pedidos.sort()).toEqual(Object.keys(certo()).sort());
  expect(await appDe(db, ana)).toMatchObject({ repositorio: REPO, site: SITE, publicado_em: expect.any(Date), aprovado: true });
});

test("desvio só é seguido dentro dos hosts permitidos, e no máximo três vezes", async () => {
  for (const para of ["https://exemplo.com/", "http://169.254.169.254/latest/meta-data", "https://vercel.com/login", "http://painel.vercel.app/", "//127.0.0.1/", "https://painel.vercel.app@exemplo.com/", "https://painel.vercel.app:8080/"]) {
    pedidos = [];
    const r = await conferir({ [`${SITE}/`]: desvio(para) });
    expect(r.itens[2], para).toMatchObject({ ok: false, texto: expect.stringContaining("outro endereço") });
    expect(r.publicado).toBe(false);
    expect(pedidos.every((p) => /^https:\/\/(github\.com|raw\.githubusercontent\.com|painel\.vercel\.app)\//.test(p))).toBe(true);
    expect(pedidos).toHaveLength(5);
  }
  expect((await conferir({ [`${SITE}/`]: desvio("https://painel-novo.vercel.app/"), "https://painel-novo.vercel.app/": () => new Response(HTML) })).publicado).toBe(true);
  pedidos = [];
  await conferir({ [`${SITE}/`]: desvio("/") });
  expect(pedidos.filter((p) => p === `${SITE}/`)).toHaveLength(4);
  // o arquivo do repositório não pode levar a outro host, nem ao próprio GitHub
  expect((await conferir({ [`${CRUS}SPEC.md`]: desvio("https://github.com/x") })).itens[1].ok).toBe(false);
});

test("arquivo grande é interrompido, e falha de rede vira aviso", async () => {
  let enviados = 0;
  const infinito = () => new Response(new ReadableStream({ pull(c) { enviados += 100_000; c.enqueue(new Uint8Array(100_000)); } }));
  const r = await conferir({ [`${CRUS}index.html`]: infinito });
  expect(r.itens[1].texto).toContain("index.html passa de 1 MB");
  expect(enviados).toBeLessThan(2_000_000);
  const caiu = await conferir({ [`${SITE}/`]: () => { throw new DOMException("tempo", "TimeoutError"); } });
  expect(caiu.itens[2].texto).toContain("não respondeu");
});

test("aponta repositório fechado, arquivo que falta e site diferente", async () => {
  expect((await conferir({ [REPO]: () => new Response("", { status: 404 }) })).itens[0]).toMatchObject({ ok: false, texto: expect.stringContaining("se ele é público") });
  expect((await conferir({ [`${CRUS}SPEC.md`]: () => new Response("", { status: 404 }) })).itens[1]).toMatchObject({ ok: false, texto: expect.stringContaining("SPEC.md não foi achado") });
  expect((await conferir({ [`${SITE}/`]: () => new Response(`${HTML}<p>x`) })).itens[2]).toMatchObject({ ok: false, texto: expect.stringContaining("diferente") });
  expect((await appDe(db, ana))!.publicado_em).toBeNull();
});

test("app mudado fora daqui: avisa, sem bloquear; quebra de linha do Windows não conta", async () => {
  const outro = () => new Response(HTML.replace("Alpargatas", "Grendene"));
  expect(await conferir({ [`${SITE}/`]: outro, [`${CRUS}index.html`]: outro })).toMatchObject({ publicado: true, aviso: expect.stringContaining("Você mudou o app fora daqui: refaça os testes") });
  const windows = () => new Response(`${HTML.replaceAll("\n", "\r\n")}\r\n`);
  expect(await conferir({ [`${CRUS}index.html`]: windows })).toMatchObject({ publicado: true, aviso: null });
});

test("critério 23: chave falsa em qualquer arquivo é apontada pelo nome", async () => {
  const chaves = [`sk-ant-api03-${"a1B2".repeat(8)}`, `ghp_${"a1B2".repeat(9)}`, `AKIA${"ABCD1234".repeat(2)}`, `AIza${"x9".repeat(18)}`, "-----BEGIN RSA PRIVATE KEY-----", `const apiKey = "${"q7".repeat(12)}"`, `github_pat_${"a1".repeat(12)}`];
  for (const c of chaves) expect(temChave(`texto ${c} fim`), c).toBe(true);
  for (const t of ["Sem chave de API.", "task-force-de-regulação-do-setor", "receita: 4564.9", 'const chave = "margem"', "sk-curto"]) expect(temChave(t), t).toBe(false);
  for (const nome of ["index.html", "SPEC.md", "README.md"]) {
    const r = await conferir({ [`${CRUS}${nome}`]: () => new Response(`x ${chaves[0]}`) });
    expect(r.itens[3]).toMatchObject({ ok: false, texto: expect.stringContaining(`em: ${nome}.`) });
    expect(r.publicado).toBe(false);
    expect(JSON.stringify(r)).not.toContain(chaves[0]);
  }
});

test("os três arquivos do ZIP e a lista do que vai a público", async () => {
  const a = (await appDe(db, ana))!, arquivos = arquivosDe(a);
  expect(Object.keys(arquivos)).toEqual(["index.html", "SPEC.md", "README.md"]);
  expect(arquivos["index.html"]).toBe(HTML);
  expect(arquivos["SPEC.md"]).toMatch(/^# Spec: Painel de calçados[\s\S]*## 1\. Objetivo[\s\S]*## 6\. Critérios de aceite[\s\S]*Resultado esperado: aparece 1/);
  expect(arquivos["README.md"]).toContain("Não é recomendação de investimento");
  expect(empresasNoApp(a)).toEqual(["Alpargatas"]);
});

test("publicar só depois de concluir, e só no próprio app", async () => {
  expect(await verificar(db, bia, REPO, SITE, rede())).toMatchObject({ erro: expect.stringContaining("Conclua") });
  expect(await guardarTela(db, bia, "A", 2)).toContain("Conclua");
  await db("UPDATE apps SET aprovado = false");
  expect(await guardarTela(db, ana, "A", 2)).toContain("Conclua");
  expect(await verificar(db, ana, REPO, SITE, rede())).toMatchObject({ erro: expect.stringContaining("Conclua") });
  await db("UPDATE apps SET aprovado = true");
  expect(await guardarTela(db, ana, "B", 2)).toBeNull();
  // quem já começou a publicar pede uma mudança, e o app volta a ser testado: a publicação continua aberta
  await db("UPDATE apps SET aprovado = false");
  expect(await guardarTela(db, ana, "A", 7)).toBeNull();
  expect(pedidos).toEqual([]);
});

test("o que o app não pode ter é recusado antes de salvar; link e SVG passam", () => {
  const recusados: [string, string][] = [
    ["<IFRAME srcdoc='x'>", "outra página"], ["<link rel=stylesheet href=a.css>", "outra página"], ["<script defer src='a.js'></script>", "código de outro"], ["<script>fetch ('x')</script>", "internet"], ["<script>new WebSocket(u)</script>", "internet"],
    ["<script>new RTCPeerConnection()</script>", "internet"], ["<img src=//a.com/x.png>", "outro site"], ["<style>@import 'x'</style>", "outro site"], ["<style>a{background:url( 'https://a.com')}</style>", "outro site"],
    ["<script>location = 'https://a.com'</script>", "desvio"], ["<script>window.location.href='x'</script>", "desvio"], ["<script>location.replace(u)</script>", "desvio"], ["<script>window.open(u)</script>", "desvio"],
    ["<meta http-equiv='refresh' content='0;url=x'>", "desvio"], ["<input type=password>", "senha"],
  ];
  for (const [html, motivo] of recusados) expect(foraDosLimites(html), html).toContain(motivo);
  expect(foraDosLimites(`${HTML}<a href="https://dados.cvm.gov.br">CVM</a><svg xmlns="http://www.w3.org/2000/svg"></svg><img src="data:image/png;base64,x"><script>const s = "prefetch"; const location = "x"; if (a.location == 1) window.location.hash = "b"; location.href = "#c"</script><p data-location="x">`)).toBeNull();
});

test("a política entra uma vez só, como primeiro elemento do head, e nada a afrouxa", () => {
  const META = /<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'">/;
  const uma = comPolitica(HTML);
  expect(uma).toMatch(META);
  expect(uma.replace(/<meta[^>]*>/, "")).toBe(HTML);
  expect(comPolitica(uma)).toBe(uma); // o Claude devolve o arquivo com a meta
  for (const outra of [`<meta http-equiv="Content-Security-Policy" content="default-src *">`, `<META content='default-src *' HTTP-EQUIV=content-security-policy>`]) {
    expect(comPolitica(HTML.replace("<head>", `<head>${outra}`))).toBe(uma);
    expect(comPolitica(uma.replace("</title>", `</title>${outra}`))).toBe(uma);
  }
  // sem um head simples no começo, ela vem logo depois do doctype, onde o navegador a põe no head
  for (const html of ["<!DOCTYPE html><!-- <head> --><p>x</p></html>", `<!DOCTYPE html><html x="><head>"><p>x</p></html>`, "<!doctype html><title>x</title></html>"]) expect(comPolitica(html)).toMatch(/^<!doctype html><meta http-equiv="Content-Security-Policy"/i);
});
