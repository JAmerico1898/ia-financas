import type { Banco } from "./banco.ts";
import { appDe, listaDeCriterios, specCompleto, type App } from "./app.ts";

// ---- Os três arquivos ----

export const ARQUIVOS = ["index.html", "SPEC.md", "README.md"] as const;

export const tituloDo = (html: string) => /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1].replace(/\s+/g, " ").trim() || "Meu app";

export const arquivosDe = (a: Pick<App, "html" | "spec" | "criterios" | "versao" | "dados">): Record<(typeof ARQUIVOS)[number], string> => ({
  "index.html": a.html,
  "SPEC.md": `# Spec: ${tituloDo(a.html)}\n\n${specCompleto(a)}`,
  "README.md": `# ${tituloDo(a.html)}

App de uma página, sem servidor. Funciona sem internet: basta abrir o \`index.html\`.

- O que faz e as regras: \`SPEC.md\`.
${a.dados ? "- Dados: demonstrações de 2025, dados abertos da CVM, em R$ milhões, critério contábil.\n" : ""}- Uso didático. Não é recomendação de investimento.

## Como testar

${listaDeCriterios(a.criterios)}
`,
});

// Os dados da cobertura que irão a público: as empresas da tabela que aparecem no app ou no spec.
export function empresasNoApp(a: Pick<App, "dados" | "html" | "spec">): string[] {
  const cabecalho = a.dados.split("\n").find((l) => l.startsWith("| Indicador |")) ?? "";
  return cabecalho.split("|").slice(2, -1).map((n) => n.trim()).filter((n) => a.html.includes(n) || a.spec.includes(n));
}

// ---- Onde o aluno parou na publicação ----

export async function guardarTela(db: Banco, usuarioId: string, caminho: "A" | "B", tela: number): Promise<string | null> {
  const [salvo] = await db("UPDATE apps SET caminho = $2, tela = $3 WHERE usuario_id = $1 AND (aprovado OR caminho IS NOT NULL) RETURNING tela", [usuarioId, caminho, tela]);
  return salvo ? null : "Conclua o app antes de publicar.";
}

// ---- Verificação ----

const TEMPO = 15_000; // ms, para a verificação toda
const TAMANHO = 1_000_000; // bytes por arquivo
const DESVIOS = 3;

const doGitHub = (host: string) => host === "github.com";
const dosArquivos = (host: string) => host === "raw.githubusercontent.com";
const daVercel = (host: string) => host === "vercel.app" || host.endsWith(".vercel.app");

// Confere o endereço já interpretado, e não o texto: "https://github.com@exemplo.com" tem host exemplo.com.
function endereco(texto: string, aceita: (host: string) => boolean, base?: URL): URL | null {
  if (texto.length > 2000) return null;
  let url: URL;
  try { url = new URL(texto.trim(), base); } catch { return null; }
  return url.protocol === "https:" && !url.username && !url.password && !url.port && aceita(url.hostname) ? url : null;
}

export function lerRepositorio(texto: string): { dono: string; nome: string } | null {
  const url = endereco(texto, doGitHub);
  const [, dono, nome, ...resto] = url?.pathname.replace(/\/$/, "").replace(/\.git$/, "").split("/") ?? [];
  return dono && nome && !resto.length && /^[a-z\d-]{1,39}$/i.test(dono) && /^[\w.-]{1,100}$/.test(nome) && !/^\.+$/.test(nome) ? { dono, nome } : null;
}

// Só o começo do endereço: a página inicial é o index.html.
export const lerSite = (texto: string) => endereco(texto, daVercel)?.origin ?? null;

export type Buscar = (url: string, opcoes: RequestInit) => Promise<Response>;
type Busca = { situacao: "ok"; texto: string } | { situacao: "nao-achou" | "desviou" | "grande" | "falha" };

// Cada desvio é conferido antes de ser seguido, com os mesmos hosts.
async function trazer(buscar: Buscar, inicio: string, aceita: (host: string) => boolean, signal: AbortSignal): Promise<Busca> {
  try {
    let url = endereco(inicio, aceita);
    for (let i = 0; i <= DESVIOS; i++) {
      if (!url) return { situacao: "desviou" };
      const r = await buscar(url.href, { redirect: "manual", signal, credentials: "omit", cache: "no-store", headers: { "user-agent": "verificador-de-publicacao" } });
      if (r.status >= 300 && r.status < 400) {
        await r.body?.cancel();
        url = endereco(r.headers.get("location") ?? "", aceita, url);
        continue;
      }
      if (!r.ok) {
        await r.body?.cancel();
        return { situacao: r.status === 404 ? "nao-achou" : r.status === 401 || r.status === 403 ? "desviou" : "falha" };
      }
      const partes: Uint8Array[] = [];
      let total = 0;
      if (r.body) for await (const parte of r.body as unknown as AsyncIterable<Uint8Array>) { // sair do laço cancela o resto
        total += parte.length;
        if (total > TAMANHO) return { situacao: "grande" };
        partes.push(parte);
      }
      return { situacao: "ok", texto: Buffer.concat(partes).toString("utf8") };
    }
    return { situacao: "desviou" };
  } catch {
    return { situacao: "falha" };
  }
}

const CHAVES = [
  /\bsk-[\w-]{16,}/, /\b(AKIA|ASIA)[A-Z\d]{16}\b/, /\bgh[pousr]_[A-Za-z\d]{20,}/, /\bgithub_pat_\w{20,}/, /\bAIza[\w-]{30,}/, /\bxox[abeprs]-[\w-]{10,}/, /\b(sk|rk|pk)_(live|test)_\w{10,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\b(api|access|secret|auth)[\w-]{0,12}(key|token|secret)["']?\s*[:=]\s*["'][\w./+=-]{16,}["']/i,
];
export const temChave = (texto: string) => CHAVES.some((c) => c.test(texto));

// O Git pode trocar a quebra de linha, e o editor, a do fim do arquivo.
const igualar = (texto: string) => texto.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trimEnd();

export type Verificacao = { erro: string } | { itens: { ok: boolean; texto: string }[]; aviso: string | null; publicado: boolean };

export async function verificar(db: Banco, usuarioId: string, repositorio: string, site: string, buscar: Buscar = fetch): Promise<Verificacao> {
  const a = await appDe(db, usuarioId);
  if (!a?.versao || !(a.aprovado || a.caminho)) return { erro: "Conclua o app antes de publicar." };
  const repo = lerRepositorio(repositorio);
  if (!repo) return { erro: "Endereço do repositório recusado. Só vale o formato https://github.com/sua-conta/seu-repositorio." };
  const origem = lerSite(site);
  if (!origem) return { erro: "Endereço do site recusado. Só vale o formato https://seu-app.vercel.app." };

  const signal = AbortSignal.timeout(TEMPO), raiz = `${repo.dono}/${repo.nome}`;
  const [pagina, noSite, ...arquivos] = await Promise.all([
    trazer(buscar, `https://github.com/${raiz}`, doGitHub, signal),
    trazer(buscar, `${origem}/`, daVercel, signal),
    ...ARQUIVOS.map((nome) => trazer(buscar, `https://raw.githubusercontent.com/${raiz}/HEAD/${nome}`, dosArquivos, signal)),
  ]);
  const naoAbriu = (b: Busca) => (b.situacao === "grande" ? "passa de 1 MB" : b.situacao === "nao-achou" ? "não foi achado" : "não respondeu; tente de novo em alguns minutos");
  const itens: { ok: boolean; texto: string }[] = [];

  const publico = pagina.situacao === "ok" || pagina.situacao === "grande"; // a página do GitHub pode ser grande; basta abrir
  itens.push({ ok: publico, texto: publico ? "O repositório é público." : pagina.situacao === "nao-achou" ? "O repositório não foi achado. Confira o endereço e se ele é público." : "O GitHub não abriu o repositório. Tente de novo em alguns minutos." });
  const faltam = ARQUIVOS.flatMap((nome, i) => (arquivos[i].situacao === "ok" ? [] : [`${nome} ${naoAbriu(arquivos[i])}`]));
  itens.push({ ok: !faltam.length, texto: faltam.length ? `Nos arquivos do repositório: ${faltam.join("; ")}. Os nomes precisam ser iguais, com as mesmas maiúsculas.` : "Os três arquivos estão no repositório." });

  const [doRepo] = arquivos;
  const iguais = doRepo.situacao === "ok" && noSite.situacao === "ok" && igualar(doRepo.texto) === igualar(noSite.texto);
  itens.push({ ok: iguais, texto: iguais ? "O site mostra o mesmo index.html do repositório."
    : noSite.situacao === "desviou" ? "O site pede login ou leva a outro endereço. Na Vercel, abra o projeto e copie o endereço em Domains."
    : noSite.situacao !== "ok" ? `O site ${naoAbriu(noSite)}.`
    : doRepo.situacao !== "ok" ? "Sem o index.html do repositório, não dá para comparar com o site."
    : "O index.html do site é diferente do que está no repositório. Se você acabou de enviar, espere um minuto e verifique de novo." });

  const lidos = [...ARQUIVOS.map((nome, i) => [nome, arquivos[i]] as const), ["index.html do site", noSite] as const];
  const comChave = lidos.filter(([, b]) => b.situacao === "ok" && temChave(b.texto)).map(([nome]) => nome);
  itens.push(comChave.length
    ? { ok: false, texto: `Texto com formato de chave de API em: ${comChave.join(", ")}. Cancele essa chave no serviço que a criou: apagar o texto não basta, porque o histórico do GitHub guarda tudo.` }
    : lidos.every(([, b]) => b.situacao === "ok") ? { ok: true, texto: "Nenhum arquivo tem texto com formato de chave de API." } : { ok: false, texto: "Nem todos os arquivos puderam ser lidos para procurar chaves de API." });

  const mudou = [doRepo, noSite].some((b) => b.situacao === "ok" && igualar(b.texto) !== igualar(a.html));
  const publicado = itens.every((i) => i.ok);
  await db("UPDATE apps SET repositorio = $2, site = $3, publicado_em = CASE WHEN $4 THEN now() ELSE publicado_em END WHERE usuario_id = $1", [usuarioId, `https://github.com/${raiz}`, origem, publicado]);
  return { itens, publicado, aviso: mudou ? "Você mudou o app fora daqui: refaça os testes. Se a mudança foi feita aqui, envie a versão nova ao GitHub." : null };
}
