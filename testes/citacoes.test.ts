import type Anthropic from "@anthropic-ai/sdk";
import { expect, test } from "vitest";
import { documentoDe, linhasCitadas } from "../src/lib/citacoes.ts";
import { escaneado, lerPdf } from "../src/lib/pdf.ts";

const paginas = [{ numero: 3, texto: "Capa" }, { numero: 4, texto: "  " }, { numero: 7, texto: "EBITDA de 10" }];
const texto = (text: string, bloco?: number) => ({
  type: "text", text, citations: bloco === undefined ? null : [{ type: "content_block_location", cited_text: "trecho", document_index: 0, document_title: null, start_block_index: bloco, end_block_index: bloco + 1, file_id: null }],
}) as Anthropic.ContentBlock;

test("uma página por bloco, sem as vazias", () => {
  expect(documentoDe("Release", paginas)).toMatchObject({ title: "Release", citations: { enabled: true }, source: { content: [{ text: "Capa" }, { text: "EBITDA de 10" }] } });
});

test("a citação aponta o número da página do PDF, mesmo com página vazia no meio", () => {
  expect(linhasCitadas([texto("ebitda: "), texto("10", 1), texto("\nmargem: não informado\n\n")], paginas)).toEqual([
    { texto: "ebitda: 10", citacoes: [{ pagina: 7, trecho: "trecho" }] }, { texto: "margem: não informado", citacoes: [] },
  ]);
});

test("PDF sem texto é escaneado; arquivo que não é PDF é recusado", async () => {
  expect(escaneado([{ numero: 1, texto: "" }, { numero: 2, texto: "3" }])).toBe(true);
  expect(escaneado([{ numero: 1, texto: "x".repeat(500) }])).toBe(false);
  expect(await lerPdf(new TextEncoder().encode("não sou um PDF"))).toMatchObject({ ok: false });
});
