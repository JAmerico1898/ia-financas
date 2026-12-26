// Monta o exemplo da aula, sem chamar o Claude para escrever: a wiki do professor, com as citações apontando para o texto das fontes.
// O conteúdo fica em uma pasta fora do repositório, que é público: ../exemplo/{roteiro.json, fontes/, pdfs/}.
//   node --env-file=../prototipo/.env scripts/exemplo.ts fontes   guarda pela API as fontes que faltam, com teto de gasto
//   node scripts/exemplo.ts montar                                junta tudo em ../exemplo/exemplo.json e lista o que conferir
//   DATABASE_URL=... node scripts/exemplo.ts gravar               grava no banco; repetir substitui o exemplo
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import type { Banco } from "../src/lib/banco.ts";
import { cerebroDe, criarCerebro, type Entrada } from "../src/lib/cerebro.ts";
import type { PaginaDePdf } from "../src/lib/citacoes.ts";
import { clienteDoClaude } from "../src/lib/claude.ts";
import { porCodigo } from "../src/lib/empresas.ts";
import { ESQUEMA } from "../src/lib/esquema.ts";
import { gravarExemplo, type Exemplo, type VersaoDoExemplo } from "../src/lib/exemplo.ts";
import { emBlocos, fontesDe, MAXIMO_DA_FONTE, type FonteBruta, type TipoDeFonte } from "../src/lib/fontes.ts";
import { PAGINAS_POR_PDF } from "../src/lib/fontes-pedido.ts";
import { guardarDaWeb } from "../src/lib/fontes-web.ts";
import { mudarLimite, saldoDe } from "../src/lib/gasto.ts";
import { fonteDaCvm } from "../src/lib/guardar-na-wiki.ts";
import { paraRegistro } from "../src/lib/nova-fonte.ts";
import { lerPdf } from "../src/lib/pdf.ts";
import { setorPorId } from "../src/lib/setores.ts";
import { cadastrar, listarAlunos } from "../src/lib/turma.ts";

const TETO = 2; // US$, somando todas as vezes em que o script rodar
const PASTA = join(import.meta.dirname, "../../exemplo");
const WIKI = join(import.meta.dirname, "../../../../E1_Cerebro_e_Skill/1.1_Wiki_Modelo/wiki");

// "trechos" é só da notícia, que não entra com o texto. "soPdf": a página citada passa do que a API guarda, e o arquivo vem à mão.
export type FonteDoRoteiro = { id: string; titulo: string; url: string | null; tipo: TipoDeFonte; trechos?: string[]; empresas?: string[]; soPdf?: boolean };
// Cada citação: o trecho da wiki e de onde ele vem, "id p22" (página do PDF) ou "id ~texto a achar".
type Citacoes = [trecho: string, refs: string[]][];
type Mapa = { trocas: [de: string, para: string][]; citacoes: Citacoes };
export type Roteiro = {
  assunto: string; objetivo: string; regras: string; fontes: FonteDoRoteiro[];
  paginas: ({ arquivo: string; titulo: string; pergunta: string } & Mapa)[];
  mudanca: { fonte: string; acesso: string; comentario: string; contradicoes: Exemplo["mudanca"]["contradicoes"]; paginas: ({ slug: string; porque: string } & Mapa)[] };
};
export type Lida = Omit<FonteBruta, "id">;
export type Pendencia = { trecho: string; ref: string; motivo: string };

// ---- Da wiki para o exemplo ----

const junto = (t: string) => t.replace(/\s+/g, " ").toLowerCase();
const nomeDoArquivo = (caminho: string) => caminho.split("/").at(-1)!.replace(/\.md$/, "");

function unico(texto: string, trecho: string): number {
  const i = texto.indexOf(trecho);
  if (i < 0) throw new Error(`Este trecho não está na página: ${trecho}`);
  if (texto.indexOf(trecho, i + 1) >= 0) throw new Error(`Este trecho aparece mais de uma vez: ${trecho}`);
  return i;
}

// A página sem o que o app já mostra em outro lugar: título, situação, histórico e endereços das fontes.
function semCabecalho(md: string, trocas: Mapa["trocas"]): string {
  let t = md.replace(/\r\n/g, "\n");
  for (const [de, para] of trocas) { const i = unico(t, de); t = t.slice(0, i) + para + t.slice(i + de.length); }
  t = t.replace(/^# .*\n/, "").replace(/^> Situação:.*\n/m, "").replace(/^## Histórico\n(?:(?!## ).*\n?)*/m, "")
    .replace(/\]\((?:[\w.-]+\/)*([\w-]+\.md)\)/g, "]($1)")
    .replace(/^(?:Fontes?\b[^|\n]*:.*|Prazos?:.*|Acesso em .*|- https?:\S+)$/gm, "")
    .replace(/[ \t]*\bFontes?(?: d[oae] [\p{L} ]+)?: https?:.*$/gmu, "")
    .replace(/:? *\(https?:[^)\s]*\)/g, "").replace(/: https?:[^)\s]*(?=\))/g, "")
    .replace(/\n{3,}/g, "\n\n").trim();
  const sobrou = /https?:\S+/.exec(t);
  if (sobrou) throw new Error(`Sobrou um endereço no texto: ${sobrou[0]}`);
  return t;
}

function acharBloco(ref: string, fontes: Record<string, Lida>): { fonte: string; bloco: number } | string {
  const [, id, pagina, texto] = /^(\S+) (?:p(\d+)|~([\s\S]+))$/.exec(ref) ?? [];
  if (!id) throw new Error(`Referência fora do formato: ${ref}`);
  const f = fontes[id];
  if (!f) return "a fonte não foi guardada";
  const bloco = f.blocos.findIndex((b) => (pagina ? b.rotulo === `página ${pagina}` : junto(b.texto).includes(junto(texto))));
  return bloco < 0 ? (pagina ? "a fonte não tem essa página" : "o texto não está na fonte") : { fonte: f.slug, bloco };
}

export function converter(md: string, mapa: Mapa, fontes: Record<string, Lida>): VersaoDoExemplo & { pendencias: Pendencia[] } {
  const texto = semCabecalho(md, mapa.trocas), pendencias: Pendencia[] = [], citacoes: VersaoDoExemplo["citacoes"] = [];
  const lugares = mapa.citacoes.map(([trecho, refs]) => ({ fim: unico(texto, trecho) + trecho.length, trecho, refs })).sort((a, b) => a.fim - b.fim);
  let saida = "", ate = 0;
  for (const { fim, trecho, refs } of lugares) {
    const numeros = new Set<number>();
    for (const ref of refs) {
      const achado = acharBloco(ref, fontes);
      if (typeof achado === "string") { pendencias.push({ trecho, ref, motivo: achado }); continue; }
      const i = citacoes.findIndex((c) => c.fonte === achado.fonte && c.bloco === achado.bloco);
      numeros.add(i < 0 ? citacoes.push(achado) : i + 1);
    }
    saida += `${texto.slice(ate, fim)} ${numeros.size ? [...numeros].map((n) => `[${n}]`).join(" ") : "[sem fonte]"}`;
    ate = fim;
  }
  return { texto: saida + texto.slice(ate), citacoes, pendencias };
}

// As páginas de um PDF longo que entram: as citadas, a de antes e a de depois, e o começo do documento.
export function paginasQueVao(paginas: PaginaDePdf[], citadas: number[]): PaginaDePdf[] {
  const perto = new Set(citadas.flatMap((n) => [n - 1, n, n + 1]));
  const escolhidas = [...paginas.filter((p) => perto.has(p.numero)), ...paginas.filter((p) => !perto.has(p.numero))].slice(0, PAGINAS_POR_PDF);
  let letras = 0;
  return escolhidas.filter((p) => (letras += p.texto.length) <= MAXIMO_DA_FONTE).sort((a, b) => a.numero - b.numero);
}

export const registroDaWiki = (md: string): Exemplo["registro"] => [...md.matchAll(/^\| (\d\d)\/(\d\d)\/(\d{4}) \| (.+?) \| (.+?) \| (.+?) \| (.+?) \|$/gm)].map(([, d, m, a, empresa, informe, paginas, mudou], i) => ({
  tipo: i ? "fonte" as const : "criacao" as const, titulo: i ? `${empresa}: ${informe}` : informe, linhas: [`Páginas: ${paginas}`, mudou], comentario: "", data: `${a}-${m}-${d}`,
}));

// "wiki": nome do arquivo → texto. A fonte que falta não entra, e a frase que dependia dela fica "[sem fonte]".
export function montarExemplo(r: Roteiro, wiki: Record<string, string>, fontes: Record<string, Lida>): { exemplo: Exemplo; pendencias: (Pendencia & { pagina: string })[] } {
  const pendencias: (Pendencia & { pagina: string })[] = [];
  const paginas = r.paginas.map(({ arquivo, titulo, pergunta, trocas, citacoes }) => {
    const slug = nomeDoArquivo(arquivo), md = wiki[arquivo], muda = r.mudanca.paginas.find((p) => p.slug === slug);
    const versao = (mapa: Mapa): VersaoDoExemplo => {
      const { pendencias: faltam, ...v } = converter(md, mapa, fontes);
      for (const p of faltam) if (!pendencias.some((x) => x.pagina === titulo && x.trecho === p.trecho && x.ref === p.ref)) pendencias.push({ pagina: titulo, ...p });
      return v;
    };
    const versoes = [versao({ trocas, citacoes })];
    if (muda) {
      const todas = [...trocas, ...muda.trocas], depois = semCabecalho(md, todas);
      versoes.push(versao({ trocas: todas, citacoes: [...citacoes.filter(([t]) => depois.includes(t) && !muda.citacoes.some(([x]) => x === t)), ...muda.citacoes] }));
    }
    return { slug, titulo, pergunta, versoes };
  });
  const nova = r.fontes.find((f) => f.id === r.mudanca.fonte)!;
  const mudadas = r.mudanca.paginas.map((m) => paginas.find((p) => p.slug === m.slug)!);
  const exemplo: Exemplo = {
    modelo: "cobertura", assunto: r.assunto, objetivo: r.objetivo, regras: r.regras,
    fontes: r.fontes.flatMap((f) => fontes[f.id] ?? []), paginas,
    mudanca: {
      fonte: fontes[r.mudanca.fonte].slug, comentario: r.mudanca.comentario, paginas: r.mudanca.paginas.map(({ slug, porque }) => ({ slug, porque })),
      contradicoes: r.mudanca.contradicoes.map((c) => ({ ...c, fontes: c.fontes.flatMap((id) => fontes[id]?.slug ?? []) })),
    },
    registro: [
      ...registroDaWiki(wiki["registro-de-atualizacoes.md"] ?? ""),
      {
        tipo: "fonte", titulo: nova.titulo, comentario: r.mudanca.comentario, data: r.mudanca.acesso,
        linhas: [`Páginas aceitas: ${mudadas.map((p) => p.titulo).join("; ")}`, ...mudadas.flatMap((p) => paraRegistro(p.titulo, { antes: p.versoes[0].texto, texto: p.versoes[1].texto })).slice(0, 5)],
      } satisfies Omit<Entrada, "criadaEm"> & { data: string },
    ],
  };
  return { exemplo, pendencias };
}

// ---- Guardar pela API ----

async function bancoNaMemoria(): Promise<Banco> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite();
  await pg.exec(ESQUEMA);
  return async <T>(sql: string, valores: unknown[] = []) => (await pg.query<T>(sql, valores)).rows;
}

// Usa o mesmo guardarDaWeb do aluno, uma fonte por vez, em um banco na memória. O teto é o saldo de um aluno de mentira.
export async function coletar(cliente: Anthropic, lista: FonteDoRoteiro[], g: { gasto: number; teto: number }, salvar: (id: string, f: Lida) => void) {
  const db = await bancoNaMemoria();
  await cadastrar(db, "exemplo@exemplo.com");
  const [{ id: usuario }] = await listarAlunos(db);
  await mudarLimite(db, usuario, Math.max(0, g.teto - g.gasto));
  await criarCerebro(db, usuario, { modelo: "cobertura", assunto: "Exemplo", objetivo: "Exemplo" });
  const cerebro = (await cerebroDe(db, usuario))!;
  const recusadas: { id: string; aviso: string }[] = [];
  for (const f of lista) {
    const r = await guardarDaWeb(db, cliente, usuario, { titulo: f.titulo, url: f.url!, tipo: f.tipo });
    if (!r.ok || r.aviso) { recusadas.push({ id: f.id, aviso: r.aviso! }); continue; } // com aviso: veio quase sem texto
    const { id: _, ...lida } = (await fontesDe(db, cerebro.id)).find((x) => x.id === r.id)!;
    salvar(f.id, lida);
  }
  return { recusadas, gasto: g.gasto + (await saldoDe(db, usuario)).gasto };
}

// ---- Arquivos ----

const lerJson = <T>(caminho: string, padrao?: T): T => (padrao !== undefined && !existsSync(caminho) ? padrao : JSON.parse(readFileSync(caminho, "utf8")));
const daPasta = (...partes: string[]) => join(PASTA, ...partes);
const citadasDe = (r: Roteiro, id: string) => [...r.paginas, ...r.mudanca.paginas].flatMap((p) => p.citacoes.flatMap(([, refs]) => refs)).flatMap((ref) => { const [x, onde] = ref.split(" "); return x === id && /^p\d+$/.test(onde) ? [+onde.slice(1)] : []; });

// O PDF que o professor baixou vale mais que o texto da API: traz as páginas citadas, mesmo depois da centésima.
async function lerFonte(r: Roteiro, f: FonteDoRoteiro): Promise<Lida | null> {
  const base = { titulo: f.titulo, url: f.url, tipo: f.tipo, cortada: false };
  const nome = (dia: string) => `${dia}_${f.id}`;
  if (f.empresas) return { ...base, slug: f.id, acesso: r.mudanca.acesso, resumo: "Demonstrações anuais de 2025 entregues à CVM.", blocos: fonteDaCvm({ setor: setorPorId("energia")!, empresas: f.empresas.map((c) => porCodigo(c)!) }) };
  if (f.trechos) return { ...base, slug: nome(r.mudanca.acesso), acesso: r.mudanca.acesso, resumo: "Só o trecho citado: o texto da notícia não é distribuído.", blocos: f.trechos.map((texto, i) => ({ rotulo: `trecho ${i + 1}`, texto })) };
  const pdf = daPasta("pdfs", `${f.id}.pdf`), txt = daPasta("pdfs", `${f.id}.txt`), json = daPasta("fontes", `${f.id}.json`);
  const dia = (caminho: string) => statSync(caminho).mtime.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  if (existsSync(pdf)) {
    const lido = await lerPdf(new Uint8Array(readFileSync(pdf)));
    if (!lido.ok) throw new Error(`${f.id}: ${lido.aviso}`);
    const vao = paginasQueVao(lido.paginas, citadasDe(r, f.id));
    return { ...base, slug: nome(dia(pdf)), acesso: dia(pdf), resumo: "", cortada: vao.length < lido.paginas.length, blocos: vao.map((p) => ({ rotulo: `página ${p.numero}`, texto: p.texto })) };
  }
  if (existsSync(txt)) return { ...base, slug: nome(dia(txt)), acesso: dia(txt), resumo: "", blocos: emBlocos(readFileSync(txt, "utf8")) };
  if (existsSync(json)) { const lida = lerJson<Lida>(json); return { ...lida, ...base, cortada: lida.cortada, slug: nome(lida.acesso) }; }
  return null;
}

async function principal(comando?: string) {
  if (comando === "gravar") {
    if (!process.env.DATABASE_URL) throw new Error("Defina DATABASE_URL");
    const { Client } = await import("pg"), { conexaoSegura } = await import("../src/lib/banco.ts");
    const cliente = new Client({ connectionString: conexaoSegura(process.env.DATABASE_URL) });
    await cliente.connect();
    await gravarExemplo(async <T>(sql: string, valores: unknown[] = []) => (await cliente.query(sql, valores)).rows as T[], lerJson<Exemplo>(daPasta("exemplo.json")));
    await cliente.end();
    return console.log("Exemplo gravado.");
  }
  const roteiro = lerJson<Roteiro>(daPasta("roteiro.json"));
  if (comando === "fontes") {
    mkdirSync(daPasta("fontes"), { recursive: true });
    const conta = daPasta("gasto.json"), falta = roteiro.fontes.filter((f) => f.url && !f.soPdf && !f.trechos && ![daPasta("fontes", `${f.id}.json`), daPasta("pdfs", `${f.id}.pdf`), daPasta("pdfs", `${f.id}.txt`)].some(existsSync));
    const so = process.argv.slice(3);
    for (const f of falta.filter((x) => !so.length || so.includes(x.id))) {
      const { gasto } = lerJson(conta, { gasto: 0 });
      const r = await coletar(clienteDoClaude(), [f], { gasto, teto: TETO }, (id, lida) => writeFileSync(daPasta("fontes", `${id}.json`), JSON.stringify(lida, null, 1)));
      writeFileSync(conta, JSON.stringify({ gasto: r.gasto }));
      console.log(`${f.id}: ${r.recusadas[0]?.aviso ?? "guardada"} US$ ${(r.gasto - gasto).toFixed(4)}`);
    }
    return console.log(`Gasto até aqui: US$ ${lerJson(conta, { gasto: 0 }).gasto.toFixed(4)} de ${TETO}`);
  }
  if (comando !== "montar") throw new Error("Use: fontes, montar ou gravar");
  const fontes = Object.fromEntries((await Promise.all(roteiro.fontes.map(async (f) => [f.id, await lerFonte(roteiro, f)] as const))).filter((x): x is [string, Lida] => x[1] !== null));
  const wiki = Object.fromEntries([...roteiro.paginas.map((p) => p.arquivo), "registro-de-atualizacoes.md"].map((a) => [a, readFileSync(join(WIKI, a), "utf8")]));
  const { exemplo, pendencias } = montarExemplo(roteiro, wiki, fontes);
  await gravarExemplo(await bancoNaMemoria(), exemplo); // confere tudo antes de escrever o arquivo
  writeFileSync(daPasta("exemplo.json"), JSON.stringify(exemplo, null, 1));
  const faltam = roteiro.fontes.filter((f) => !fontes[f.id]);
  console.log(`${exemplo.paginas.length} páginas, ${exemplo.fontes.length} fontes.`);
  console.log(`Fontes que faltam (${faltam.length}):\n${faltam.map((f) => `  ${f.id}: ${f.url}`).join("\n")}`);
  console.log(`Citações pendentes (${pendencias.length}):\n${pendencias.map((p) => `  ${p.pagina} | ${p.ref} | ${p.motivo} | ${p.trecho}`).join("\n")}`);
}

if (import.meta.main) await principal(process.argv[2]);
