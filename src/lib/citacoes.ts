// Documento enviado ao Claude com uma página por bloco, para cada citação apontar a página.
import type Anthropic from "@anthropic-ai/sdk";

export type PaginaDePdf = { numero: number; texto: string };
export type Citacao = { pagina: number; trecho: string };
export type Linha = { texto: string; citacoes: Citacao[] };

const comTexto = (paginas: PaginaDePdf[]) => paginas.filter((p) => p.texto.trim());

export const documentoDe = (titulo: string, paginas: PaginaDePdf[]): Anthropic.DocumentBlockParam => ({
  type: "document",
  title: titulo.slice(0, 200),
  source: { type: "content", content: comTexto(paginas).map((p) => ({ type: "text", text: p.texto })) },
  citations: { enabled: true },
});

// A resposta em linhas, cada uma com as páginas que a sustentam. Vale para um documento por chamada.
export function linhasCitadas(content: Anthropic.ContentBlock[], paginas: PaginaDePdf[]): Linha[] {
  const enviadas = comTexto(paginas);
  const linhas: Linha[] = [{ texto: "", citacoes: [] }];
  for (const b of content) {
    if (b.type !== "text") continue;
    const citacoes = (b.citations ?? []).flatMap((c): Citacao[] => {
      const pagina = c.type === "content_block_location" ? enviadas[c.start_block_index] : undefined;
      return pagina ? [{ pagina: pagina.numero, trecho: c.cited_text }] : [];
    });
    b.text.split("\n").forEach((parte, i) => {
      if (i) linhas.push({ texto: "", citacoes: [] });
      const linha = linhas.at(-1)!;
      linha.texto += parte;
      if (parte.trim()) linha.citacoes.push(...citacoes);
    });
  }
  return linhas.map((l) => ({ ...l, texto: l.texto.trim() })).filter((l) => l.texto);
}
