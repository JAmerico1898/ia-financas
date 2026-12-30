import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { login } from "./auxiliares.ts";

const TAMANHOS = [{ width: 1280, height: 800 }, { width: 390, height: 800 }];

// Mais exigente que semFalhasCriticas: qualquer falha das regras WCAG A e AA, e nada cortado na largura.
async function conferir(page: Page, url: string) {
  const problemas: string[] = [];
  await page.emulateMedia({ reducedMotion: "reduce" }); // as aulas animam a entrada do texto: mede-se a tela parada
  for (const tamanho of TAMANHOS) {
    await page.setViewportSize(tamanho);
    await page.goto(url);
    await expect(page).toHaveTitle(/./);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    problemas.push(...violations.map((v) => `${url} ${tamanho.width}px ${v.impact} ${v.id}: ${v.nodes[0].html}`));
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) problemas.push(`${url} ${tamanho.width}px: passa da largura da tela`);
  }
  return problemas;
}

// Um acesso só para o arquivo todo: o app limita a 5 pedidos de código por hora.
let professor: BrowserContext;
test.beforeAll(async ({ browser }) => {
  professor = await browser.newContext();
  await login(await professor.newPage(), "professor@exemplo.com");
});
test.afterAll(() => professor.close());

test("o site não abre dentro de outro e não revela a tecnologia", async ({ request }) => {
  for (const url of ["/entrar", "/wiki/word", "/nao-existe"]) {
    const cabecalhos = (await request.get(url, { maxRedirects: 0 })).headers();
    expect(cabecalhos["content-security-policy"], url).toBe("frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'");
    expect(cabecalhos["x-content-type-options"], url).toBe("nosniff");
    expect(cabecalhos["referrer-policy"], url).toBe("same-origin");
    expect(cabecalhos["x-powered-by"], url).toBeUndefined();
  }
});

test("todas as telas, no computador e no celular", async ({ page: visitante }) => {
  test.setTimeout(90_000);
  const problemas = await conferir(visitante, "/entrar");
  const page = await professor.newPage();
  problemas.push(...await conferir(page, "/cobertura"));
  await page.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
  await page.getByRole("button", { name: "Salvar cobertura" }).click();
  await expect(page.getByText(/Energia elétrica:/)).toBeVisible();
  for (const url of ["/", "/cobertura", "/numeros", "/dossie", "/chat", "/comparaveis", "/contrato", "/skill", "/meu-app", "/cerebro/assunto", "/cobertura?cerebro=novo", "/wiki/dossie-020010", "/professor", "/videos", "/aulas", "/aulas/cerebro.html", "/aulas/skill.html", "/aulas/app.html", "/nao-existe"]) problemas.push(...await conferir(page, url));
  expect(problemas).toEqual([]);
});

test("endereço errado explica em português e leva ao início", async () => {
  const page = await professor.newPage();
  expect((await page.goto("/nao-existe"))!.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  await page.getByRole("link", { name: "Voltar ao início" }).click();
  await expect(page.getByRole("heading", { name: "Bem-vindo à Oficina" })).toBeVisible();
});

test("só com o teclado: tudo é alcançado e o foco aparece", async () => {
  const page = await professor.newPage();
  await page.goto("/cobertura");
  await page.getByLabel("1. Setor").selectOption({ label: "Mineração" });
  for (const url of ["/", "/cobertura", "/professor"]) {
    await page.goto(url);
    const total = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, summary")].filter((e) => e.checkVisibility() && !(e as HTMLButtonElement).disabled && (e as HTMLInputElement).type !== "hidden").length);
    const vistos = new Set<string>(), semFoco: string[] = [];
    for (let i = 0; i < total + 5; i++) {
      await page.keyboard.press("Tab");
      const e = await page.evaluate(() => {
        const a = document.activeElement as HTMLElement | null;
        if (!a || a === document.body) return null;
        a.dataset.ordem ??= String(document.querySelectorAll("[data-ordem]").length);
        const alvos = [a, ...a.querySelectorAll("*"), a.parentElement!];
        return { id: a.dataset.ordem, html: a.outerHTML.slice(0, 120), visivel: alvos.some((x) => { const s = getComputedStyle(x); return (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none"; }) };
      });
      if (!e) continue;
      vistos.add(e.id);
      if (!e.visivel) semFoco.push(e.html);
    }
    expect(semFoco, url).toEqual([]);
    expect(vistos.size, url).toBeGreaterThanOrEqual(total);
  }
});
