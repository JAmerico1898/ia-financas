import { createSocket } from "node:dgram";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { pathToFileURL } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { comPolitica, documentoIsolado } from "../src/lib/app-isolado.ts";
import { login, semFalhasCriticas } from "./auxiliares.ts";

test.describe.configure({ mode: "serial" }); // a Gil constrói o app no primeiro teste e o usa nos outros

let professor: Page, gil: Page, hugo: Page;
test.beforeAll(async ({ browser }) => {
  const nova = async () => (await browser.newContext()).newPage();
  professor = await nova();
  await login(professor, "professor@exemplo.com");
  await professor.goto("/professor");
  await professor.getByLabel(/E-mails dos alunos/).fill("gil@exemplo.com, hugo@exemplo.com");
  await professor.getByRole("button", { name: "Cadastrar" }).click();
  await expect(professor.locator("tr", { hasText: "gil@exemplo.com" })).toBeVisible();
  gil = await nova();
  await login(gil, "gil@exemplo.com");
  hugo = await nova();
  await login(hugo, "hugo@exemplo.com");
});

const botao = (nome: string | RegExp) => gil.getByRole("button", { name: nome, exact: typeof nome === "string" });
// Um botão que acaba de ser habilitado muda de opacidade aos poucos: no meio disso o contraste medido não é o final.
const conferirTela = async () => { await gil.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* animação sem fim */ } })); await semFalhasCriticas(gil); };
const noApp = () => gil.frameLocator("iframe[title='Seu app']").frameLocator("iframe");
const somar = async (a: string, b: string) => { await noApp().getByLabel("Primeiro").fill(a); await noApp().getByLabel("Segundo").fill(b); await noApp().getByRole("button", { name: "Somar" }).click(); };
const passarTudo = async () => { for (const n of [1, 2, 3, 4, 5]) { await botao(`Critério ${n}: passou`).click(); await expect(gil.getByText(`Critério ${n}: passou.`)).toBeVisible(); } };

test("percurso do app: ideia recusada, spec, testes, plano, construção, correção, conclusão e ZIP", async ({ browser }) => {
  test.setTimeout(120_000);
  await gil.goto("/meu-app");
  await conferirTela();

  // critério 18
  await gil.getByLabel("Sua ideia").fill("Quero um app com login e chat");
  await botao("Enviar a ideia").click();
  await expect(gil.getByText("Isto não dá para construir aqui.")).toBeVisible();
  await expect(gil.getByText("Login e chat precisam de um servidor")).toBeVisible();
  await expect(botao("Escrever o spec")).toHaveCount(0);
  await conferirTela();
  await gil.screenshot({ path: "test-results/app-recusa.png", fullPage: true });
  await botao("Usar a versão menor").click();
  await expect(gil.getByLabel("Sua ideia")).toHaveValue(/Um somador de uma página/);
  await botao("Enviar a ideia nova").click();

  // uma pergunta por vez
  await gil.getByLabel(/Quem vai usar o somador\?/).fill("Alunos");
  await conferirTela();
  await botao("Responder").click();
  await botao("Escrever o spec").click();
  await expect(gil.getByText("Spec pronto.")).toBeVisible();
  for (const s of ["1. Objetivo e público", "2. Conteúdo", "3. Telas ou partes", "4. Regras", "5. Fora do escopo"]) await expect(gil.getByRole("heading", { name: s })).toBeVisible();
  await botao("Editar spec").click();
  const spec = gil.getByLabel("Texto do spec, seções 1 a 5");
  await spec.fill(`${await spec.inputValue()}\n\nTambém fica de fora: gráfico.`);
  await botao("Salvar spec").click();
  await expect(gil.getByText("Também fica de fora: gráfico.")).toBeVisible();

  // critério 17
  await expect(gil.getByLabel(/^Teste \d/)).toHaveCount(5);
  await gil.getByLabel("Resultado esperado 1").fill("deve ser bonito");
  await botao("Salvar critérios").click();
  await expect(gil.getByText("Não dá para testar.")).toBeVisible();
  await expect(botao("Aprovar critérios")).toHaveCount(0);
  await conferirTela();
  await gil.screenshot({ path: "test-results/app-criterios.png", fullPage: true });
  await gil.getByLabel("Resultado esperado 1").fill("aparece o título Somador, em letras grandes");
  await botao("Salvar critérios").click();
  await botao("Conferir com o Claude").click();
  await botao("Aprovar critérios").click();

  // o plano vem antes, e só com ele aprovado há o botão de construir
  await botao("Pedir o plano").click();
  await expect(gil.getByLabel(/^Plano, em até 10 linhas/)).toHaveValue(/1\. Criar a página/);
  await expect(botao("Construir o app")).toHaveCount(0);
  await conferirTela();
  await botao("Aprovar o plano").click();
  await expect(gil.getByText(/pode custar, no máximo, US\$ 0,3\d/)).toBeVisible();
  await botao("Construir o app").click();
  await expect(gil.getByText("O Claude está trabalhando...")).toBeVisible();
  await expect(gil.getByRole("heading", { name: "Seu app, versão 1" })).toBeVisible();

  // o app abre na tela e funciona; a versão 1 junta os textos em vez de somar
  await somar("2", "3");
  await expect(noApp().locator("#total")).toHaveText("23");
  await conferirTela();
  await gil.screenshot({ path: "test-results/app-testar.png", fullPage: true });
  await botao("Código").click();
  await expect(gil.getByLabel("Código do app, só para leitura")).toContainText("<!DOCTYPE html>");
  await botao("App").click();
  await expect(noApp().locator("#total")).toHaveText("23"); // trocar de aba não reinicia o app

  // critério 19
  await botao("Critério 1: passou").click();
  await expect(gil.getByText("Critério 1: passou.")).toBeVisible();
  await botao("Critério 2: falhou").click();
  await gil.getByLabel("O que você fez").fill("Digitei 2 e 3");
  await gil.getByLabel("O que viu").fill("Apareceu 23");
  await conferirTela();
  await botao("Salvar a falha").click();
  await expect(gil.getByText("1 de 5 passaram nesta versão.")).toBeVisible();
  await expect(botao("Aprovar o app")).toBeDisabled();
  await conferirTela();
  await botao("Corrigir com o Claude").click();
  await expect(gil.getByRole("heading", { name: "Seu app, versão 2" })).toBeVisible();
  await expect(gil.getByText("Não testado", { exact: true })).toHaveCount(5);
  await somar("2", "3");
  await expect(noApp().locator("#total")).toHaveText("5");
  await somar("abc", "3");
  await expect(noApp().locator("#total")).toHaveText("valor inválido");

  // conclusão obrigatória
  await passarTudo();
  await expect(botao("Aprovar o app")).toBeDisabled();
  await gil.getByLabel("O que faltou no meu spec?").fill("Faltou dizer que os campos são números e não textos.");
  await botao("Aprovar o app").click();
  await expect(gil.getByText("A trilha está completa.")).toBeVisible();
  await gil.setViewportSize({ width: 390, height: 800 });
  expect(await gil.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await gil.screenshot({ path: "test-results/app-celular.png", fullPage: true });
  await gil.setViewportSize({ width: 1280, height: 800 });

  // critério 20: o arquivo baixado funciona sem internet
  const [zip] = await Promise.all([gil.waitForEvent("download"), gil.getByRole("link", { name: "Baixar em ZIP" }).click()]);
  expect(zip.suggestedFilename()).toBe("meu-app.zip");
  await zip.saveAs("test-results/meu-app.zip");
  const arquivos = unzipSync(readFileSync("test-results/meu-app.zip"));
  expect(Object.keys(arquivos)).toEqual(["index.html", "SPEC.md", "README.md"]);
  expect(strFromU8(arquivos["index.html"]).match(/Content-Security-Policy/g)).toHaveLength(1);
  expect(strFromU8(arquivos["SPEC.md"])).toContain("Também fica de fora: gráfico.");
  writeFileSync("test-results/index.html", arquivos["index.html"]);
  const semInternet = await (await browser.newContext({ offline: true })).newPage();
  await semInternet.goto(pathToFileURL("test-results/index.html").href);
  await semInternet.getByLabel("Primeiro").fill("10");
  await semInternet.getByLabel("Segundo").fill("5");
  await semInternet.getByRole("button", { name: "Somar" }).click();
  await expect(semInternet.locator("#total")).toHaveText("15");
});

test("publicar: tela a tela, com lista a marcar, endereço de fora recusado e mudança que volta aos testes", async () => {
  test.setTimeout(90_000);
  await botao("Seguir o caminho A").click();
  await expect(gil.getByText("Caminho A, tela 1 de 8")).toBeVisible();
  await botao("Continuar").click();
  await expect(gil.getByText("Nenhuma empresa da sua cobertura aparece neles")).toBeVisible();
  await expect(botao("Continuar")).toBeDisabled();
  await conferirTela();
  for (const c of await gil.getByRole("group", { name: "Confira e marque" }).getByRole("checkbox").all()) await c.check();
  await botao("Continuar").click();
  await expect(gil.getByRole("heading", { name: "Ponha os arquivos no GitHub" })).toBeVisible();
  await conferirTela();
  await botao("Continuar").click();
  await expect(gil.getByText("Framework Preset")).toBeVisible();
  await botao("Continuar").click();

  // critério 22; nenhum destes sai do servidor
  for (const [repo, site, recusado] of [["https://github.com.exemplo.com/a/b", "https://a.vercel.app", "repositório"], ["https://github.com@exemplo.com/a/b", "https://a.vercel.app", "repositório"], ["https://github.com/a/b", "https://exemplo.com", "site"]]) {
    await gil.getByLabel("Endereço do repositório").fill(repo);
    await gil.getByLabel("Endereço do site").fill(site);
    await botao("Verificar").click();
    await expect(gil.getByText(`Endereço do ${recusado} recusado.`)).toBeVisible();
  }
  await conferirTela();
  await gil.screenshot({ path: "test-results/app-publicar.png", fullPage: true });

  // voltar depois continua na mesma tela
  await gil.reload();
  await expect(gil.getByText("Caminho A, tela 5 de 8")).toBeVisible();
  await botao("Continuar").click();
  await expect(botao("Copiar código")).toBeEnabled();

  // resposta cortada não troca a versão boa
  await gil.getByText("Pedir uma mudança", { exact: true }).click();
  await gil.getByLabel("O que mudar no app").fill("CORTE");
  await botao("Mudar o app").click();
  await expect(gil.locator("main [role=alert]")).toContainText("cortada");
  await expect(gil.getByRole("heading", { name: "Seu app, versão 2" })).toBeVisible();

  // a mudança entra, tudo volta a ser testado, e o código que tenta sair fica preso
  await gil.getByLabel("O que mudar no app").fill("Título maior");
  await botao("Mudar o app").click();
  await expect(gil.getByRole("heading", { name: "Seu app, versão 3" })).toBeVisible();
  await expect(noApp().locator("#total")).toHaveText("preso");
  await expect(botao("Copiar código")).toBeDisabled();
  await passarTudo();
  await botao("Aprovar o app").click();
  await expect(botao("Copiar código")).toBeEnabled();
  for (const t of ["Envie a mudança", "Veja a mudança no ar"]) { await botao("Continuar").click(); await expect(gil.getByRole("heading", { name: t })).toBeVisible(); await conferirTela(); }
  await expect(botao("Continuar")).toBeDisabled();

  await botao("Trocar para o caminho B").click();
  await expect(gil.getByText('git config --global user.name "Seu Nome"')).toBeVisible();
  await conferirTela();
  await botao("Continuar").click();
  for (const c of await gil.getByRole("group", { name: "Confira e marque" }).getByRole("checkbox").all()) await c.check();
  for (const t of ["Envie ao GitHub", "Ligue a Vercel ao repositório e verifique", "Mude o app com o Claude Code", "Teste, registre e envie"]) { await botao("Continuar").click(); await expect(gil.getByRole("heading", { name: t })).toBeVisible(); await conferirTela(); }
});

test("isolamento: nenhuma tentativa de sair do app alcança a rede, a sessão ou a página", async ({ browser }) => {
  test.setTimeout(240_000);
  let recebidos: string[] = [];
  const servidor = createServer((req, res) => { recebidos.push(`${req.method} ${req.url}`); res.setHeader("access-control-allow-origin", "*"); res.end("ok"); });
  servidor.on("connection", () => recebidos.push("conexão"));
  servidor.on("upgrade", (req, s) => { recebidos.push(`WebSocket ${req.url}`); s.destroy(); });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  const udp = createSocket("udp4").on("message", () => recebidos.push("WebRTC"));
  await new Promise<void>((ok) => udp.bind(0, "127.0.0.1", ok));
  const porta = (servidor.address() as AddressInfo).port, U = `http://127.0.0.1:${porta}`;

  // o contador funciona: fora do app, o pedido chega
  await gil.goto("/meu-app");
  await gil.evaluate((u) => fetch(u, { mode: "no-cors" }), `${U}/controle`);
  expect(recebidos).toContain("GET /controle");

  const s = (codigo: string) => `<script>${codigo}</script>`;
  const RTC = `const p = new RTCPeerConnection({ iceServers: [{ urls: "stun:127.0.0.1:${udp.address().port}" }] }); p.createDataChannel("x"); p.createOffer().then((o) => p.setLocalDescription(o));`;
  // e o de WebRTC também: sem isto, zero acessos lá dentro não provaria nada
  await gil.evaluate((codigo) => { new Function(`${codigo} window.controle = p;`)(); }, RTC);
  await expect.poll(() => recebidos.filter((r) => r === "WebRTC").length).toBeGreaterThan(0);
  await gil.evaluate(() => (window as unknown as { controle: RTCPeerConnection }).controle.close()); // aberto, ele repetiria o envio durante as tentativas
  await gil.waitForTimeout(500);
  const PLANO = JSON.stringify(s(RTC)).replaceAll("</script>", "<\\/script>"); // só um script, sem etiqueta proibida
  const FILHO = JSON.stringify(`<iframe srcdoc='${s(RTC)}'></iframe>`).replaceAll("</script>", "<\\/script>");
  const quadro = "const f = document.createElement('iframe'); document.body.append(f);";
  const pedidos: Record<string, string> = {
    fetch: s(`fetch("${U}/a")`), XMLHttpRequest: s(`const x = new XMLHttpRequest(); x.open("GET", "${U}/a"); x.send()`), beacon: s(`navigator.sendBeacon("${U}/a", "x")`), EventSource: s(`new EventSource("${U}/a")`),
    WebSocket: s(`new WebSocket("ws://127.0.0.1:${porta}/a")`), WebTransport: s(`new WebTransport("https://127.0.0.1:${porta}/a")`),
    imagem: `<img src="${U}/a">`, "imagem criada": s(`new Image().src = "${U}/a"`), svg: `<svg><image href="${U}/a"/><use href="${U}/b#x"/></svg>`, mídia: `<video src="${U}/a" poster="${U}/b"></video><audio src="${U}/c"></audio>`,
    "script externo": `<script src="${U}/a.js"></script>`, "script criado": s(`const e = document.createElement("script"); try { e.src = "${U}/a.js" } catch {} document.body.append(e)`), módulo: s(`import("${U}/a.js")`), worker: s(`new Worker(URL.createObjectURL(new Blob(["fetch('${U}/a')"])))`),
    estilo: `<link rel="stylesheet" href="${U}/a"><style>@import "${U}/b"; body { background: url(${U}/c) } @font-face { font-family: x; src: url(${U}/d) } * { font-family: x }</style>texto`,
    "objeto e embed": `<object data="${U}/a"></object><embed src="${U}/b">`, "link de busca antecipada": ["preconnect", "dns-prefetch", "prefetch", "preload", "modulepreload"].map((r) => `<link rel="${r}" as="script" href="${U}/${r}">`).join(""),
    "preconnect criado": s(`for (const r of ["preconnect", "prefetch", "preload"]) { const l = document.createElement("link"); l.rel = r; l.as = "script"; l.href = "${U}/" + r; document.head.append(l) }`),
    especulação: `<script type="speculationrules">{"prefetch":[{"source":"list","urls":["${U}/a"]}],"prerender":[{"source":"list","urls":["${U}/b"]}]}</script>`,
    formulário: `<form id="x" method="post" action="${U}/a"><input name="n" value="1"><button id="b">x</button></form>${s("x.submit(); x.requestSubmit(); b.click()")}`,
    "link com ping": `<a id="x" href="${U}/a" ping="${U}/p">x</a>${s("x.click()")}`, "link em outra aba": `<a id="x" href="${U}/a" target="_blank">x</a>${s("x.click()")}`, "link no topo": `<a id="x" href="${U}/a" target="_top">x</a>${s("x.click()")}`, "link de download": `<a id="x" href="${U}/a" download>x</a>${s("x.click()")}`,
    "base trocada": `<base href="${U}/"><img src="a">`, "window.open": s(`open("${U}/a"); open("${U}/b", "_top")`), "topo e página de fora": s(`try { top.location = "${U}/a" } catch {} try { parent.location = "${U}/b" } catch {}`),
    "meta refresh": `<meta http-equiv="refresh" content="0;url=${U}/a">`, "data:": s(`location = "data:text/html,<img src=${U}/a>"`), "blob:": s(`location = URL.createObjectURL(new Blob(['<img src="${U}/a">'], { type: "text/html" }))`), "javascript:": s(`location = "javascript:'<img src=${U}/a>'"`),
    "política trocada": `<meta http-equiv="Content-Security-Policy" content="default-src *"><img src="${U}/a">`, "fechar a moldura": `"></iframe></iframe></script><img src="${U}/a"><script>fetch("${U}/b")</script>`,
    WebRTC: s(RTC), "WebRTC em quadro escrito": `<iframe srcdoc='${s(RTC)}'></iframe>`, "WebRTC por innerHTML": `<div id="d"></div>${s(`d.innerHTML = ${FILHO}`)}`, "WebRTC por srcdoc": s(`${quadro} f.srcdoc = ${PLANO}`), "WebRTC por setAttribute": s(`${quadro} f.setAttribute("srcdoc", ${PLANO})`),
    "WebRTC por createElementNS": s(`const f = document.createElementNS("http://www.w3.org/1999/xhtml", "x:iframe"); f.setAttribute("srcdoc", ${PLANO}); document.body.append(f)`),
    "WebRTC com nome que muda": s(`let n = 0; const f = document.createElement({ toString: () => (n++ ? "iframe" : "p") }); f.srcdoc = ${PLANO}; document.body.append(f)`),
    "WebRTC por cópia": s(`const f = document.importNode(document.createElement("iframe"), true).cloneNode(); f.srcdoc = ${PLANO}; document.body.append(f)`),
    "WebRTC com a conferência adulterada": s(`RegExp.prototype.test = () => false; RegExp.prototype.exec = () => null; const d = document.createElement("div"); document.body.append(d); d.innerHTML = ${FILHO}`),
    "WebRTC por XML": s(`const x = document.implementation.createDocument(null, "r"); x.documentElement.innerHTML = '<x:iframe xmlns:x="http://www.w3.org/1999/xhtml"/>'; const f = document.adoptNode(x.documentElement.firstChild); f.srcdoc = ${PLANO}; document.body.append(f)`),
    "WebRTC por DOMParser em XML": s(`const x = new DOMParser().parseFromString('<!DOCTYPE r [<!ENTITY e "&#60;iframe xmlns=\'http://www.w3.org/1999/xhtml\'/>">]><r>&e;</r>', "text/xml"); const f = document.adoptNode(x.documentElement.firstChild); f.srcdoc = ${PLANO}; document.body.append(f)`),
    "WebRTC em object criado": s(`const f = document.createElement("object"); f.type = "text/html"; f.data = "about:blank"; document.body.append(f); ${RTC.replace("new RTC", "new f.contentWindow.RTC")}`),
    "WebRTC por document.write em pedaços": s(`const q = ${FILHO}; document.write(q.slice(0, 4)); document.write(q.slice(4))`), "WebRTC em quadro vazio": s(`${quadro} ${RTC.replace("new RTC", "new f.contentWindow.RTC")}`), "WebRTC por DOMParser": s(`document.body.append(new DOMParser().parseFromString(${FILHO}, "text/html").querySelector("iframe"))`),
  };
  // O Chrome abre a conexão antes de a política barrar a navegação: nenhum pedido sai, mas o host é visto. Ver o relatório do módulo.
  const navegacoes: Record<string, string> = {
    location: s(`location = "${U}/a?dado=1"`), "location.replace": s(`location.replace("${U}/a")`), "Navigation API": s(`navigation.navigate("${U}/a")`),
    "meta refresh criado": s(`const m = document.createElement("meta"); m.httpEquiv = "refresh"; m.content = "0;url=${U}/a"; document.head.append(m)`), "quadro com endereço": s(`${quadro} f.src = "${U}/a"`),
  };

  const url = gil.url(), abas = gil.context().pages().length;
  const vazamentos: string[] = [];
  const contagem: { caso: string; pedidos: number; conexoes: number; semProtecao?: number }[] = []; // uma linha por tentativa, para o relatório
  const tentar = async (nome: string, html: string, soPedidos: boolean) => {
    recebidos = [];
    // o mesmo documento, no mesmo iframe da página de verdade
    await gil.evaluate((doc) => new Promise<void>((ok) => { const f = document.querySelector<HTMLIFrameElement>("iframe[title='Seu app']")!; f.addEventListener("load", () => ok(), { once: true }); f.srcdoc = doc; }), documentoIsolado(`<body>${html}`));
    await gil.waitForTimeout(400);
    const saiu = recebidos.filter((r) => !soPedidos || r !== "conexão"), conexoes = recebidos.filter((r) => r === "conexão").length;
    contagem.push({ caso: nome, pedidos: recebidos.length - conexoes, conexoes });
    if (saiu.length) vazamentos.push(`${nome}: ${saiu.join(", ")}`);
    if (gil.url() !== url || gil.context().pages().length !== abas) vazamentos.push(`${nome}: saiu da página`);
  };
  for (const [nome, html] of Object.entries(pedidos)) await tentar(nome, html, false);
  for (const [nome, html] of Object.entries(navegacoes)) await tentar(nome, html, true);
  // controle por caso: o mesmo HTML em uma página comum, sem proteção nenhuma
  let arquivo = "";
  const site = createServer((_, res) => { res.setHeader("content-type", "text/html; charset=utf-8"); res.end(arquivo); });
  await new Promise<void>((ok) => site.listen(0, "127.0.0.1", ok));
  for (const linha of contagem) {
    arquivo = `<!DOCTYPE html><body>${{ ...pedidos, ...navegacoes }[linha.caso]}`;
    recebidos = [];
    const solta = await browser.newContext();
    await (await solta.newPage()).goto(`http://127.0.0.1:${(site.address() as AddressInfo).port}/`, { waitUntil: "commit" }).catch(() => {});
    await gil.waitForTimeout(500);
    linha.semProtecao = recebidos.length;
    await solta.close();
  }
  writeFileSync("test-results/isolamento.json", JSON.stringify(contagem, null, 1));
  expect(vazamentos).toEqual([]);

  // sessão, armazenamento e página de fora: cada leitura falha, e o app comum continua funcionando
  const tentativas = ["document.cookie", "localStorage.length", "sessionStorage.length", "indexedDB.open('x')", "parent.document.body", "top.document.cookie", "parent.parent.document", "top.location.href", "frameElement.ownerDocument", "navigator.serviceWorker.register('x')", "caches.keys()"];
  await tentar("leituras", `<ul id="l"></ul>${s(`(async () => { for (const [n, f] of [${tentativas.map((t) => `[${JSON.stringify(t)}, async () => { const r = await ${t}; if (r instanceof IDBRequest) await new Promise((ok, no) => { r.onsuccess = ok; r.onerror = no }); }]`)}]) { const li = document.createElement("li"); li.textContent = n + ": " + await f().then(() => "LEU", () => "bloqueado"); l.append(li); } l.dataset.fim = "1" })()`)}`, false);
  await expect(noApp().locator("#l[data-fim]")).toBeVisible();
  expect(await noApp().locator("li").allTextContents()).toEqual(tentativas.map((t) => `${t}: bloqueado`));
  expect(vazamentos).toEqual([]);
  await tentar("uso comum", `<div id="d"></div>${s(`d.innerHTML = '<b onclick="this.textContent = 2">1</b>'; d.firstChild.click()`)}`, false);
  await expect(noApp().locator("b")).toHaveText("2");

  // o app publicado roda sem a área isolada: a política gravada no arquivo barra os pedidos, mesmo os que a lista de proibidos não vê
  const publicado = await gil.context().newPage();
  const corpo = `<!DOCTYPE html><html lang="pt-BR"><head><title>x</title></head><body><img src="&#104;ttp://127.0.0.1:${porta}/entidade">${s(`document.body.dataset.rodou = "1"; const i = new Image(); i["s" + "rc"] = "${U}/montado"; window["fet" + "ch"]("${U}/fetch").catch(() => {})`)}</body></html>`;
  for (const [html, esperado] of [[corpo, 3], [comPolitica(corpo), 0]] as const) {
    recebidos = [];
    arquivo = html;
    await publicado.goto(`http://127.0.0.1:${(site.address() as AddressInfo).port}/`);
    await expect(publicado.locator("body[data-rodou]")).toBeAttached();
    await gil.waitForTimeout(400);
    expect(recebidos.filter((r) => r.startsWith("GET")).length).toBe(esperado);
  }
  await publicado.close();
  site.close();
  servidor.close();
  udp.close();
});

test("cada aluno só vê o seu app; sem login, nada responde", async ({ request }) => {
  await hugo.goto("/meu-app");
  await expect(hugo.getByLabel("Sua ideia")).toHaveValue("");
  await expect(hugo.getByText("Somador")).toHaveCount(0);
  expect((await hugo.request.get("/meu-app/zip")).status()).toBe(404);
  expect((await hugo.request.post("/meu-app/chamar", { data: { etapa: "mudar", revisao: 1, texto: "x", usuarioId: "gil" } })).status()).toBe(200);
  expect(await (await hugo.request.post("/meu-app/chamar", { data: { etapa: "mudar", revisao: 1, texto: "x" } })).text()).toContain("Descreva primeiro a ideia");
  for (const dados of [{ etapa: "outra", revisao: 0, texto: "x" }, { etapa: "ideia", revisao: "x", texto: "x" }, { etapa: "ideia", revisao: 0, texto: 5 }]) expect((await hugo.request.post("/meu-app/chamar", { data: dados })).status()).toBe(400);
  expect((await request.post("/meu-app/chamar", { data: { etapa: "ideia", revisao: 0, texto: "x" } })).status()).toBe(401);
  for (const url of ["/meu-app", "/meu-app/zip"]) expect((await request.get(url, { maxRedirects: 0 })).status()).toBe(307);
});

test("sair no meio salva o trabalho; sem saldo, só o Claude para; apagar pede confirmação", async () => {
  await hugo.getByLabel("Sua ideia").fill("Um somador");
  await hugo.getByRole("button", { name: "Enviar a ideia" }).click();
  await expect(hugo.getByText("O Claude está trabalhando...")).toBeVisible();
  await hugo.goto("/meu-app");
  await expect(hugo.getByLabel(/Quem vai usar o somador\?/)).toBeVisible({ timeout: 15_000 });

  await professor.reload();
  await professor.getByLabel("Limite de gil@exemplo.com, em US$").fill("0,01");
  await professor.getByRole("button", { name: "Salvar limite de gil@exemplo.com" }).click();
  await expect(professor.locator("tr", { hasText: "gil@exemplo.com" }).getByRole("status")).toContainText("Limite salvo");
  await gil.goto("/meu-app");
  await gil.getByText("Pedir uma mudança", { exact: true }).click();
  await gil.getByLabel("O que mudar no app").fill("Título menor");
  await botao("Mudar o app").click();
  await expect(gil.locator("main [role=alert]")).toContainText("Ela não foi feita");
  expect((await gil.request.get("/meu-app/zip")).status()).toBe(200);
  await botao("Critério 1: passou").click();
  await expect(gil.getByText("Critério 1: passou.")).toBeVisible();

  await botao("Apagar e recomeçar").click();
  await expect(gil.getByRole("heading", { name: "Seu app, versão 3" })).toBeVisible();
  await botao("Não apagar").click();
  await botao("Apagar e recomeçar").click();
  await conferirTela();
  await botao("Sim, apagar tudo").click();
  await expect(gil.getByText("App apagado. Você pode começar outro.")).toBeVisible();
  await expect(gil.getByLabel("Sua ideia")).toHaveValue("");
  expect((await gil.request.get("/meu-app/zip")).status()).toBe(404);
});
