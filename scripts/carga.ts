// 20 alunos ao mesmo tempo, com login, em cópia local: servidor de produção, Postgres local e Claude simulado. Não usa o banco publicado.
// Antes: npm run build (a porta 3211 precisa estar livre). Depois: node scripts/carga.ts [alunos]
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";
import EmbeddedPostgres from "embedded-postgres";
import { Pool } from "pg";
import { PAGINAS as CONTRATO } from "../e2e/respostas/contrato.ts";
import { PAGINAS as RELEASE } from "../e2e/respostas/release.ts";
import { gerarCodigo } from "../src/lib/acesso.ts";
import type { Banco } from "../src/lib/banco.ts";
import { ESQUEMA } from "../src/lib/esquema.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";

const ALUNOS = Number(process.argv[2] ?? 20), BASE = "http://localhost:3220", BANCO = 5499;
const pasta = await mkdtemp(join(tmpdir(), "oficina-carga-"));
const pg = new EmbeddedPostgres({ databaseDir: pasta, port: BANCO, user: "teste", password: "teste", persistent: true, onLog: () => {}, onError: () => {} });
await pg.initialise(); await pg.start();
const DATABASE_URL = `postgres://teste:teste@127.0.0.1:${BANCO}/postgres`;
const pool = new Pool({ connectionString: DATABASE_URL, max: 5 });
await pool.query(ESQUEMA);
const db: Banco = async <T>(sql: string, valores: unknown[] = []) => (await pool.query(sql, valores)).rows as T[];
await cadastrar(db, Array.from({ length: ALUNOS }, (_, i) => `aluno${String(i + 1).padStart(2, "0")}@exemplo.com`).join(" "));
const alunos = await listarAlunos(db);

const erros: string[] = [], tempos: Record<string, number[]> = {};
const env = { ...process.env, DATABASE_URL, ANTHROPIC_BASE_URL: "http://127.0.0.1:3211", ANTHROPIC_API_KEY: "chave-de-teste", BANCO_LOCAL: "" };
const processos = [spawn(process.execPath, ["e2e/claude.ts"], { stdio: "ignore" }), spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3220"], { env, stdio: ["ignore", "ignore", "pipe"] })];
processos[1].stderr!.on("data", (d) => erros.push(`servidor: ${String(d).trim().slice(0, 300)}`));
for (let i = 0; i < 60 && !(await fetch(`${BASE}/entrar`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 500));

const navegador = await chromium.launch({ channel: "chrome" });
async function aluno(id: string, email: string) {
  const contexto = await navegador.newContext({ baseURL: BASE });
  const page: Page = await contexto.newPage();
  page.setDefaultTimeout(60_000);
  page.on("response", (r) => { if (r.status() >= 500) erros.push(`${email}: ${r.status()} ${new URL(r.url()).pathname}`); });
  const medir = async (etapa: string, fazer: () => Promise<unknown>) => { const t = performance.now(); await fazer(); (tempos[etapa] ??= []).push(performance.now() - t); };
  // Rotas do Claude: JSON simples ou uma linha por evento; a última diz se deu certo.
  const pedir = async (url: string, data: object) => {
    const r = await page.request.post(url, { data, timeout: 60_000 });
    const fim = JSON.parse((await r.text()).trim().split("\n").at(-1)!);
    if (!r.ok() || !fim.ok) throw new Error(`${url}: ${r.status()} ${fim.aviso}`);
  };
  try {
    await medir("entrar com código", async () => {
      await page.goto("/entrar");
      await page.getByLabel("Seu e-mail").fill(email);
      await page.getByRole("button", { name: "Já tenho um código" }).click();
      await page.getByLabel("Código de 6 dígitos").fill(await gerarCodigo(db, id, "professor"));
      await page.getByRole("button", { name: "Entrar", exact: true }).click();
      await page.getByRole("heading", { name: "Bem-vindo à Oficina" }).waitFor();
    });
    await medir("criar o cérebro", async () => {
      await page.goto("/cobertura?cerebro=novo");
      await page.getByLabel("1. Setor").selectOption({ label: "Energia elétrica" });
      await page.getByLabel("3. Para que você vai usar?").fill(`Trabalho de ${email}`);
      await page.getByRole("button", { name: "Criar meu cérebro" }).click();
      await page.waitForURL(/\/cerebro\/fontes$/);
    });
    await medir("guardar 3 fontes", async () => {
      for (const n of ["um", "dois", "três"]) await pedir("/cerebro/fontes/guardar", { titulo: `Artigo ${n}`, tipo: "artigo", confirmou: true, texto: Array.from({ length: 30 }, (_, i) => `Parágrafo ${i} do artigo ${n} de ${email}. ${"A tarifa define a receita. ".repeat(12)}`).join("\n\n") });
    });
    await medir("propor a estrutura", () => pedir("/cerebro/estrutura/propor", {}));
    await medir("aprovar a estrutura", async () => {
      await page.goto("/cerebro/estrutura");
      await page.getByRole("button", { name: "Aprovar a estrutura" }).click();
      await page.getByText(/^Estrutura aprovada\./).waitFor();
    });
    const paginas = ["visao-geral", "fases-do-sono", "memoria"].map((slug) => `/cerebro/paginas/${slug}`); // as que o Claude simulado propõe com fonte
    await medir("escrever 3 páginas de uma vez", () => Promise.all(paginas.map((p) => pedir(`${p}/gerar`, { modo: "gerar" }))));
    await medir("ler um release", () => pedir("/comparaveis/ler", { empresa: "020010", arquivo: "release.pdf", endereco: "", paginas: RELEASE.slice(1, 3).map((texto, i) => ({ numero: i + 2, texto })) }));
    await medir("montar o contrato", () => pedir("/contrato/gerar", { nome: "Contrato.pdf", publico: true, paginas: CONTRATO.map((l, i) => ({ numero: i + 1, texto: l.join("\n") })) }));
    for (const url of ["/", "/cerebro/paginas", "/cerebro/paginas/numeros", "/comparaveis", "/contrato", "/dossie"])
      await medir("abrir uma página", async () => { if (!(await page.goto(url))!.ok()) throw new Error(`${url} não abriu`); });
    await page.goto("/cerebro/fontes");
    await medir("baixar o Excel", async () => { if (!(await page.request.get("/comparaveis/excel")).ok()) throw new Error("Excel falhou"); });
  } catch (e) {
    erros.push(`${email}: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
  }
  await contexto.close();
}
try {
  const inicio = performance.now();
  await Promise.all(alunos.map((a) => aluno(a.id, a.email)));
  console.log(`${ALUNOS} alunos, ${((performance.now() - inicio) / 1000).toFixed(0)} s`);
  const s = (ms: number) => (ms / 1000).toFixed(1);
  console.table(Object.fromEntries(Object.entries(tempos).map(([k, v]) => { v.sort((a, b) => a - b); return [k, { vezes: v.length, "mediana (s)": s(v[v.length >> 1]), "pior (s)": s(v.at(-1)!) }]; })));
  // Cada aluno com o seu trabalho, e a conta do saldo batendo com as chamadas.
  const [conta] = await db(`SELECT (SELECT count(*) FROM cerebros c JOIN usuarios u ON u.id = c.usuario_id WHERE c.objetivo = 'Trabalho de ' || u.email)::int AS cerebros_do_dono,
    (SELECT count(*) FROM cerebro_fontes f JOIN cerebros c ON c.id = f.cerebro_id JOIN usuarios u ON u.id = c.usuario_id WHERE f.tipo = 'artigo' AND f::text LIKE '%' || u.email || '%')::int AS fontes_do_dono,
    (SELECT count(*) FROM contratos)::int AS contratos, (SELECT count(*) FROM comparaveis_releases)::int AS releases,
    (SELECT count(*) FROM chamadas)::int AS chamadas, (SELECT count(*) FROM chamadas WHERE estado <> 'concluida')::int AS nao_concluidas,
    (SELECT count(*) FROM usuarios u WHERE u.comprometido <> (SELECT coalesce(sum(custo), 0) FROM chamadas WHERE usuario_id = u.id))::int AS saldos_errados`);
  console.log(conta);
  console.log(erros.length ? `${erros.length} erros:\n${[...new Set(erros)].slice(0, 20).join("\n")}` : "nenhum erro");
} finally {
  await navegador.close();
  processos.forEach((p) => p.kill());
  await pool.end(); await pg.stop();
  await rm(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
}
