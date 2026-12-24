import type { Root } from "hast";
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
  span: ({ children }) => <span data-aviso="" className="mx-1 rounded-sm bg-error px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-on-error">{children}</span>,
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

// "fontes" é quantas a página tem. Sem ele, o texto aparece sem o destaque: é o caso da resposta que ainda está chegando.
export function Texto({ texto, fontes }: { texto: string; fontes?: number }) {
  return (
    <div className="max-w-none break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={fontes === undefined ? [nomearTabelas] : [nomearTabelas, [marcarFontes, { fontes }]]} disallowedElements={["img"]} skipHtml components={componentes}>{texto}</ReactMarkdown>
    </div>
  );
}
