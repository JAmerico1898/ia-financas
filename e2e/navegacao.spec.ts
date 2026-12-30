import { expect, test, type Page } from "@playwright/test";
import { login, semFalhasCriticas } from "./auxiliares.ts";

const barra = (page: Page) => page.locator("header").getByRole("navigation");
const TRILHAS = ["Meu Segundo Cérebro", "Minha Skill", "Meu App"];
const MATERIAIS = ["Aula Interativa", "Vídeos Explicativos"];

test("três trilhas independentes, e o segundo cérebro segue de um passo ao outro sem voltar", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await login(page, "professor@exemplo.com");
  await page.goto("/professor");
  await page.getByLabel(/E-mails dos alunos/).fill("nina@exemplo.com");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.locator("tr", { hasText: "nina@exemplo.com" })).toBeVisible();

  const nina = await (await browser.newContext()).newPage();
  await login(nina, "nina@exemplo.com");
  await expect(nina.locator("main h2")).toHaveText([...TRILHAS, ...MATERIAIS, "Saldo para usar o Claude"]);
  // os cinco cartões têm o mesmo tamanho
  const tamanhos = await nina.locator("main section", { has: nina.locator("a") }).evaluateAll((l) => l.slice(0, 5).map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; }));
  expect(tamanhos).toHaveLength(5);
  expect(new Set(tamanhos).size, tamanhos.join(" ")).toBe(1);
  await expect(barra(nina).getByRole("link")).toHaveText([...TRILHAS, ...MATERIAIS]);
  await semFalhasCriticas(nina);
  await nina.screenshot({ path: "test-results/nav-inicio.png", fullPage: true });

  // dentro de uma trilha, as outras duas não aparecem, e as aulas e os vídeos continuam no menu
  for (const [i, nome] of TRILHAS.entries()) {
    await nina.goto("/");
    await nina.getByRole("link", { name: `Começar: ${nome}` }).click();
    await expect(nina.locator("header").getByText(nome, { exact: true })).toBeVisible();
    for (const outra of TRILHAS.filter((t) => t !== nome)) await expect(nina.getByText(outra, { exact: true })).toHaveCount(0);
    for (const m of MATERIAIS) await expect(nina.locator("header").getByRole("link", { name: m })).toBeVisible();
    await semFalhasCriticas(nina);
    await nina.screenshot({ path: `test-results/nav-trilha-${i + 1}.png`, fullPage: true });
    await nina.getByRole("link", { name: "Trocar de trilha" }).click();
    await expect(nina.getByRole("heading", { name: "Bem-vindo à Oficina" })).toBeVisible();
  }

  // as três aulas abrem do menu, avançam e voltam ao início
  for (const aula of ["Segundo Cérebro", "Skill", "App"]) {
    await barra(nina).getByRole("link", { name: "Aula Interativa" }).click();
    await nina.getByRole("link", { name: `Abrir a aula: ${aula}` }).click();
    await expect(nina).toHaveTitle(`Aula interativa: ${aula}`);
    const antes = await nina.locator('[data-player="caption"]').textContent();
    await expect(async () => { // durante a animação, o primeiro clique só a completa
      await nina.getByRole("button", { name: /^Continuar/ }).click();
      await expect(nina.locator('[data-player="caption"]')).not.toHaveText(antes!, { timeout: 500 });
    }).toPass();
    await nina.getByRole("link", { name: "Voltar à Oficina" }).click();
    await expect(nina.getByRole("heading", { name: "Bem-vindo à Oficina" })).toBeVisible();
  }

  // o cartão leva aos três vídeos; cada um toca e tem legenda
  await nina.getByRole("link", { name: "Ver os vídeos" }).click();
  await expect(nina.locator("main h2")).toHaveText(["Segundo Cérebro", "Skill", "App"]);
  for (const nome of ["Segundo Cérebro", "Skill", "App"]) {
    const [largura, duracao, falas] = await nina.getByLabel(`Vídeo: ${nome}`).evaluate(async (v: HTMLVideoElement) => {
      v.muted = true;
      await v.play();
      v.pause();
      for (let i = 0; i < 50 && !v.textTracks[0].cues?.length; i++) await new Promise((r) => setTimeout(r, 100));
      return [v.videoWidth, v.duration, v.textTracks[0].cues!.length];
    });
    expect(largura).toBe(1920);
    expect(duracao).toBeGreaterThan(50);
    expect(falas).toBeGreaterThan(10);
  }
  await nina.goto("/");

  // os sete passos, um a um, só com "Próxima"
  await nina.getByRole("link", { name: "Começar: Meu Segundo Cérebro" }).click();
  await expect(nina).toHaveURL(/\/cerebro\/assunto$/);
  await nina.getByLabel("Outro assunto").check();
  await nina.getByLabel("2. Sobre o que é?").fill("Sono e memória");
  await nina.getByLabel("3. Para que você vai usar?").fill("Preparar uma aula");
  await nina.getByRole("button", { name: "Criar meu cérebro" }).click();
  await expect(nina).toHaveURL(/\/cerebro\/fontes$/);
  for (const passo of ["estrutura", "paginas", "nova-fonte", "chat", "levar"]) {
    await nina.getByRole("link", { name: /^Próxima: / }).click();
    await expect(nina).toHaveURL(new RegExp(`/${passo}$`));
  }

  // o card retoma do ponto certo, e os endereços da wiki antiga levam ao cérebro
  await nina.goto("/");
  await expect(nina.getByText("1 de 7 passos feitos")).toBeVisible();
  await nina.getByRole("link", { name: "Continuar: Meu Segundo Cérebro" }).click();
  await expect(nina).toHaveURL(/\/cerebro\/fontes$/);
  for (const antigo of ["/wiki", "/wiki/visao"]) {
    await nina.goto(antigo);
    await expect(nina).toHaveURL(/\/cerebro\/fontes$/);
  }

  await nina.setViewportSize({ width: 390, height: 800 });
  for (const [i, url] of ["/", "/cerebro/fontes", "/meu-app", "/aulas", "/videos"].entries()) {
    await nina.goto(url);
    await nina.screenshot({ path: `test-results/nav-celular-${i + 1}.png`, fullPage: true });
    expect(await nina.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await nina.locator("main a").evaluateAll((l) => l.filter((a) => a.clientWidth > 0 && a.scrollWidth > a.clientWidth).map((a) => a.textContent))).toEqual([]); // texto não vaza do botão
  }
});
