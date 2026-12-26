import type { Root } from "hast";
import Link from "next/link";
import { useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { marcarFontes } from "@/lib/texto";

const componentes: Components = {
  h1: ({ children }) => <h2 className="font-heading text-2xl font-bold text-primary">{children}</h2>,
  h2: ({ children }) => <h3 className="mt-8 font-heading text-xl font-semibold">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-6 font-heading text-lg font-semibold">{children}</h4>,
  h4: ({ children }) => <h5 className="mt-4 font-semibold">{children}</h5>,
  p: ({ children }) => <p className="mt-3">{children}</p>,
  ul: ({ children }) => <ul className="mt-3 list-disc space-y-1.5 pl-5">{children}</ul>,
  ol: ({ children, start }) => <ol start={start} className="mt-3 list-decimal space-y-1.5 pl-5">{children}</ol>,
  blockquote: ({ children }) => <blockquote className="mt-3 border-l-4 pl-4 text-muted-foreground">{children}</blockquote>,
  table: ({ children, "aria-label": nome }) => <div className="mt-4 overflow-x-auto rounded-lg border" tabIndex={0} role="region" aria-label={nome}><table className="w-full text-left text-sm">{children}</table></div>,
  thead: ({ children }) => <thead className="bg-muted">{children}</thead>,
  tr: ({ children }) => <tr className="border-b last:border-b-0">{children}</tr>,
  th: ({ children }) => <th className="p-3 align-top font-medium">{children}</th>,
  td: ({ children }) => <td className="min-w-32 p-3 align-top">{children}</td>,
  a: ({ children, href, "aria-label": rotulo }) => <a href={href} aria-label={rotulo} className="text-primary underline underline-offset-4" {...(/^https?:/i.test(href ?? "") && { target: "_blank", rel: "noreferrer" })}>{children}</a>,
  mark: ({ children }) => <mark className="rounded-sm bg-error-container text-on-error-container">{children}</mark>,
  span: ({ children, node }) => (node && "dataColado" in node.properties
    ? <span data-colado="" className="mx-1 rounded-sm bg-muted px-1.5 py-0.5 text-xs whitespace-nowrap text-muted-foreground">{children}</span>
    : <span data-aviso="" className="mx-1 rounded-sm bg-error px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-on-error">{children}</span>),
};

// Nome próprio para cada tabela, para o leitor de tela distinguir uma da outra.
const nomearTabelas = () => (raiz: Root) => {
  let n = 0;
  const andar = (pai: Root | Root["children"][number]) => {
    if (pai.type === "element" && pai.tagName === "table") pai.properties.ariaLabel = `Tabela ${++n}`;
    if ("children" in pai) pai.children.forEach(andar);
  };
  andar(raiz);
};

// Nas páginas do cérebro, [n] abre o trecho da fonte, e o link para outra página é o nome do arquivo dela.
const doCerebro = (citar: (n: number) => void, base: string): Components => ({
  ...componentes,
  a: ({ children, href = "", "aria-label": rotulo }) => {
    const n = /^#fonte-(\d+)$/.exec(href)?.[1], pagina = /^([a-z0-9-]+)\.md$/.exec(href)?.[1];
    const estilo = "text-primary underline underline-offset-4";
    if (n) return <button type="button" aria-label={rotulo} onClick={() => citar(+n)} className={`${estilo} cursor-pointer rounded-sm px-0.5 py-1 leading-none outline-none focus-visible:ring-3 focus-visible:ring-ring/50`}>{children}</button>;
    if (pagina) return <Link href={`${base}/${pagina}`} className={estilo}>{children}</Link>;
    return <a href={href} className={estilo} {...(/^https?:/i.test(href) && { target: "_blank", rel: "noreferrer" })}>{children}</a>;
  },
});

// "fontes" é quantas a página tem. Sem ele, o texto aparece sem o destaque: é o caso da resposta que ainda está chegando.
// "colado" é o texto que o aluno colou: número que está nele ganha outro selo.
// "base" é onde ficam as páginas do cérebro: o exemplo da aula tem as dele.
export function Texto({ texto, fontes, colado, citar, base = "/cerebro/paginas" }: { texto: string; fontes?: number; colado?: string; citar?: (n: number) => void; base?: string }) {
  const partes = useMemo(() => (citar ? doCerebro(citar, base) : componentes), [citar, base]); // refeitas a cada vez, o foco se perderia ao fechar o trecho
  return (
    <div className="max-w-none break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={fontes === undefined ? [nomearTabelas] : [nomearTabelas, [marcarFontes, { fontes, colado }]]} disallowedElements={["img"]} skipHtml components={partes}>{texto}</ReactMarkdown>
    </div>
  );
}
