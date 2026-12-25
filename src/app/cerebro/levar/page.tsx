import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { cerebroDe } from "@/lib/cerebro";
import { paginasDoCerebro } from "@/lib/escrita";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDoCerebro } from "@/lib/trilhas";

const DENTRO: [string, string][] = [
  ["COMECE_AQUI.md", "O passo a passo para abrir e testar"],
  ["CLAUDE.md", "As regras fixas, as suas regras e o mapa da pasta"],
  ["index.md", "A lista de páginas e de fontes"],
  ["log.md", "O que entrou e o que mudou, por data"],
  ["raw/", "O texto de cada fonte"],
  ["wiki/", "As suas páginas, com links para as fontes"],
  [".claude/skills/", "Três skills: nova-fonte, perguntar e revisar"],
];
const codigo = "whitespace-nowrap rounded bg-muted px-1.5 py-0.5 font-mono text-sm";
const PASSOS: ReactNode[] = [
  <>Extraia o ZIP para uma pasta sua, como Documentos.</>,
  <>No VS Code, instale a extensão “Claude Code”, da Anthropic, e abra a pasta <code className={codigo}>meu-cerebro</code>. Se preferir o terminal, abra-o nessa pasta e digite <code className={codigo}>claude</code>.</>,
  <>Entre com a sua conta do Claude.</>,
  <>Pergunte: “Quais páginas existem neste cérebro?”.</>,
  <>Depois, inclua uma fonte com <code className={codigo}>/nova-fonte</code>. O Claude mostra o que mudaria e espera a sua aprovação.</>,
];
const contar = (n: number, um: string, varias: string) => (n === 1 ? `1 página ${um}` : `${n} páginas ${varias}`);

export default async function Levar() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cerebro = await cerebroDe(db, usuario.id);
  if (!cerebro) redirect("/cerebro/assunto");
  const [paginas, trilha] = await Promise.all([paginasDoCerebro(db, cerebro.id), trilhaDoCerebro(db, usuario.id)]);
  const escritas = paginas.filter((p) => p.versao !== null), revisar = escritas.filter((p) => p.estado !== "aceita").length, faltam = paginas.length - escritas.length;
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/cerebro/levar" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{cerebro.assunto}</p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Levar</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Baixe o seu cérebro em uma pasta e continue a usá-lo no Claude Code, depois do curso. Baixar não gasta saldo, e você pode repetir quantas vezes quiser.</p>

        <section className="mt-8 max-w-2xl rounded-lg border bg-card p-6">
          <p role="status" className="font-medium">{escritas.length ? `Vão na pasta: ${contar(escritas.length, "escrita", "escritas")}.` : "Nenhuma página foi escrita ainda. A pasta sai só com as fontes, as instruções e as skills."}</p>
          {!cerebro.estruturaAprovada && <p className="mt-2 text-sm text-muted-foreground">As suas regras só vão na pasta depois que você <Link href="/cerebro/estrutura" className="text-primary underline underline-offset-4">aprovar a estrutura</Link>.</p>}
          {(revisar > 0 || (escritas.length > 0 && faltam > 0)) && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {revisar > 0 && <li>{contar(revisar, "sai marcada", "saem marcadas")} como “não revisada”.</li>}
              {faltam > 0 && <li>{contar(faltam, "ainda sem texto não vai", "ainda sem texto não vão")}.</li>}
            </ul>
          )}
          {(revisar > 0 || faltam > 0) && <Link href="/cerebro/paginas" className="mt-3 inline-block text-primary underline underline-offset-4">Ver as páginas</Link>}
          <div className="mt-5 flex flex-wrap gap-3">
            <a href="/cerebro/levar/zip" className={buttonVariants({ className: "h-11 px-6 text-base" })}>Baixar meu cérebro</a>
            {escritas.length > 0 && <a href="/cerebro/levar/word" className={buttonVariants({ variant: "outline", className: "h-11 px-6 text-base" })}>Baixar as páginas em Word</a>}
          </div>
        </section>

        <section className="mt-6 max-w-2xl rounded-lg bg-primary-fixed p-4 text-sm text-on-primary-fixed">
          <h2 className="font-semibold">Antes de incluir documento de trabalho</h2>
          <p className="mt-1">Confira as regras do seu empregador. No Claude Code, o texto que o Claude lê é enviado à Anthropic, pela sua conta.</p>
        </section>

        <section className="mt-10 max-w-2xl">
          <h2 className="font-heading text-xl font-semibold">Como usar</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5">{PASSOS.map((p, i) => <li key={i}>{p}</li>)}</ol>
          <p className="mt-4 text-sm text-muted-foreground">O Claude Code depende de uma conta sua, com plano pago ou créditos, e não usa o saldo do curso. O app não recebe a pasta de volta.</p>
        </section>

        <section className="mt-10 max-w-2xl">
          <h2 className="font-heading text-xl font-semibold">O que vem na pasta</h2>
          <dl className="mt-3 divide-y rounded-lg border bg-card px-5">
            {DENTRO.map(([nome, oque]) => (
              <div key={nome} className="py-3 sm:flex sm:gap-4"><dt className="shrink-0 font-mono text-sm sm:w-40 sm:pt-0.5">{nome}</dt><dd className="text-muted-foreground">{oque}</dd></div>
            ))}
          </dl>
        </section>
        <Continuidade trilha={trilha} aqui="/cerebro/levar" />
      </main>
    </>
  );
}
