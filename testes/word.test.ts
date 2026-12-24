import { strFromU8, unzipSync } from "fflate";
import { expect, test } from "vitest";
import { nomeDoArquivo, paraWord } from "../src/lib/word.ts";
import type { Fonte } from "../src/lib/texto.ts";

const fonte = (url: string): Fonte => ({ url, titulo: "ANEEL & Cia", trechos: [], acesso: "23/12/2026" });
const abrir = async (texto: string, fontes: Fonte[] = [], conferir = true) => {
  const zip = unzipSync(await paraWord([{ texto, conferir }], fontes));
  const xml = strFromU8(zip["word/document.xml"]);
  return { xml, ligacoes: strFromU8(zip["word/_rels/document.xml.rels"]), numeracao: strFromU8(zip["word/numbering.xml"]), texto: [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("") };
};

test("títulos, negrito, itálico e listas viram estilos do Word", async () => {
  const { xml, texto } = await abrir("# T\n\n## S\n\nUm **forte** e *leve*.\n\n- item\n  - dentro\n\n1. a\n2. b");
  for (const t of ['w:val="Heading1"', 'w:val="Heading2"', "<w:b/>", "<w:i/>", "<w:numPr>", '<w:ilvl w:val="1"/>']) expect(xml).toContain(t);
  expect(texto).not.toMatch(/[*#]/);
});

test("lista que começa em 3 continua em 3", async () => {
  expect((await abrir("3. três\n4. quatro")).numeracao).toContain('<w:start w:val="3"/>');
});

test("tabela mantém linhas e colunas, com cabeçalho que se repete", async () => {
  const { xml } = await abrir("| A | B |\n|---|---|\n| 1 [1] | **2** [1] |\n| 3 [1] | 4 [1] |", [fonte("https://a.com")]);
  expect(xml.match(/<w:tr[ >]/g)).toHaveLength(3);
  expect(xml.match(/<w:tc>/g)).toHaveLength(6);
  expect(xml).toContain("<w:tblHeader/>");
});

test("as fontes vão no fim, com endereço que abre, e o marcador leva até elas", async () => {
  const { xml, texto, ligacoes } = await abrir("Cresceu 5% [1]. Vendeu 10,0 [CVM].", [fonte("https://a.com/x?a=1&b=2")]);
  expect(texto).toMatch(/Cresceu 5% \[1\].*Fontes\[1\] ANEEL &amp; Cia.*https:\/\/a\.com\/x\?a=1&amp;b=2.*acesso em 23\/12\/2026.*\[CVM\].*CVM/);
  expect(ligacoes).toContain('Target="https://a.com/x?a=1&amp;b=2"');
  expect(xml).toMatch(/w:anchor="fonte-1"/);
  expect(xml).toMatch(/<w:bookmarkStart[^>]*w:name="fonte-1"/);
});

test("só aparece na lista a fonte citada", async () => {
  const { texto } = await abrir("Um [2].", [fonte("https://a.com"), fonte("https://b.com")]);
  expect(texto).toContain("https://b.com");
  expect(texto).not.toContain("https://a.com");
});

test("o aviso 'sem fonte' vai junto para o Word, menos na conclusão do aluno", async () => {
  expect((await abrir("Cresceu 5%.")).texto).toBe("Cresceu 5%. [sem fonte]");
  expect((await abrir("Cresceu 5%.", [], false)).texto).toBe("Cresceu 5%.");
});

test("caractere de controle e endereço inválido não corrompem o arquivo", async () => {
  const { xml, ligacoes } = await abrir("Um\u0001 dois\u000b [x](http://[invalido) [1]", [fonte("http://[ruim")]);
  // eslint-disable-next-line no-control-regex
  expect(xml).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/);
  expect(ligacoes).not.toMatch(/invalido|ruim/);
});

test("o nome do arquivo não leva acento nem caractere especial", () => {
  expect(nomeDoArquivo("Dossiê: Rede D'Or / São Luiz")).toBe("dossie-rede-d-or-sao-luiz.docx");
});
