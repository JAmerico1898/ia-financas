// Do Markdown para o Word, com o mesmo leitor e os mesmos avisos da tela.
import { AlignmentType, Bookmark, BorderStyle, Document, ExternalHyperlink, HeadingLevel, InternalHyperlink, LevelFormat, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType, type IRunOptions, type ParagraphChild } from "docx";
import type { Element, ElementContent, Root } from "hast";
import remarkRehype from "remark-rehype";
import { simples } from "./formato.ts";
import { leitor, marcarFontes, type Fonte } from "./texto.ts";

export type Parte = { texto: string; conferir: boolean; novaPagina?: boolean };
type Estilo = { bold?: boolean; italics?: boolean; strike?: boolean; superScript?: boolean; font?: string; size?: number; style?: string; shading?: IRunOptions["shading"] };
type Lista = { reference: string; instance: number; level: number };
type Bloco = Paragraph | Table;

const AZUL = "00314A", CINZA = "BFC9C4";
const LARGURA = 9638; // área útil da folha A4 com margem de 2 cm, em vigésimos de ponto
const TITULOS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];
const BLOCOS = new Set(["p", "ul", "ol", "table", "blockquote", "pre", "hr", "h1", "h2", "h3", "h4", "h5", "h6"]);

// O Word recusa o arquivo se houver caractere de controle.
// eslint-disable-next-line no-control-regex
const limpo = (t: string) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "");
const endereco = (url: unknown) => { try { const u = new URL(String(url)); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } };
export const nomeDoArquivo = (titulo: string) => `${simples(titulo).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "documento"}.docx`;

const ehElemento = (n: ElementContent): n is Element => n.type === "element";
const texto = (t: string, estilo: Estilo = {}) => new TextRun({ ...estilo, text: limpo(t) });

export async function paraWord(partes: Parte[], fontes: Fonte[]): Promise<Buffer> {
  const comecos = new Set([1]); // cada número inicial de lista precisa de uma numeração própria
  let listas = 0;

  function corrido(nos: ElementContent[], estilo: Estilo): ParagraphChild[] {
    return nos.flatMap((n): ParagraphChild[] => {
      if (n.type === "text") return n.value ? [texto(n.value.replace(/\n/g, " "), estilo)] : [];
      if (!ehElemento(n)) return [];
      const dentro = (mais: Estilo) => corrido(n.children, { ...estilo, ...mais });
      switch (n.tagName) {
        case "strong": return dentro({ bold: true });
        case "em": return dentro({ italics: true });
        case "del": return dentro({ strike: true });
        case "sup": return dentro({ superScript: true });
        case "code": return dentro({ font: "Consolas" });
        case "mark": return dentro({ shading: { type: ShadingType.CLEAR, color: "auto", fill: "FFDAD6" } });
        case "span": return "dataAviso" in n.properties ? [texto(" [sem fonte]", { ...estilo, bold: true })] : dentro({});
        case "br": return [new TextRun({ break: 1 })];
        case "img": case "input": return [];
        case "a": {
          const href = String(n.properties.href ?? ""), url = endereco(href);
          if (/^#fonte-\d+$/.test(href)) return [new InternalHyperlink({ anchor: href.slice(1), children: dentro({}) as TextRun[] })];
          return url ? [new ExternalHyperlink({ link: url, children: dentro({ style: "Hyperlink" }) as TextRun[] })] : dentro({});
        }
        default: return dentro({});
      }
    });
  }

  function tabela(t: Element): Table {
    const linhas = (e: Element): Element[] => e.children.filter(ehElemento).flatMap((c) => (c.tagName === "tr" ? [c] : linhas(c)));
    const celulas = linhas(t).map((l) => l.children.filter(ehElemento));
    const colunas = Math.max(1, ...celulas.map((c) => c.length));
    const largura = Math.floor(LARGURA / colunas);
    const borda = { style: BorderStyle.SINGLE, size: 4, color: CINZA };
    return new Table({
      width: { size: largura * colunas, type: WidthType.DXA },
      columnWidths: Array(colunas).fill(largura),
      borders: { top: borda, bottom: borda, left: borda, right: borda, insideHorizontal: borda, insideVertical: borda },
      margins: { top: 60, bottom: 60, left: 90, right: 90 },
      rows: celulas.map((linha, i) => new TableRow({
        tableHeader: i === 0,
        cantSplit: true,
        children: Array.from({ length: colunas }, (_, j) => new TableCell({
          width: { size: largura, type: WidthType.DXA },
          ...(i === 0 && { shading: { type: ShadingType.CLEAR, color: "auto", fill: "EDEEEF" } }),
          children: [new Paragraph({ spacing: { after: 0 }, children: corrido(linha[j]?.children ?? [], { size: 17, bold: i === 0 || undefined }) })],
        })),
      })),
    });
  }

  function blocos(nos: ElementContent[], lista?: Lista, recuo = 0): Bloco[] {
    const saida: Bloco[] = [];
    let linha: ElementContent[] = [];
    let marcada = false; // só o primeiro parágrafo do item leva o marcador
    const paragrafo = (filhos: ElementContent[]) => {
      const children = corrido(filhos, {});
      if (!filhos.some((f) => f.type !== "text" || f.value.trim())) return;
      saida.push(new Paragraph({ children, spacing: { after: lista ? 60 : 120 }, ...(lista && !marcada ? { numbering: lista } : lista || recuo ? { indent: { left: recuo || 360 * (lista!.level + 1) } } : {}) }));
      marcada = true;
    };
    const fechar = () => { paragrafo(linha); linha = []; };
    for (const n of nos) {
      if (!ehElemento(n) || !BLOCOS.has(n.tagName)) { linha.push(n); continue; }
      fechar();
      if (n.tagName === "p") paragrafo(n.children);
      else if (n.tagName === "table") saida.push(tabela(n), new Paragraph({ spacing: { after: 60 } }));
      else if (n.tagName === "ul" || n.tagName === "ol") {
        const comeco = n.tagName === "ol" ? Number(n.properties.start ?? 1) : 0;
        if (n.tagName === "ol") comecos.add(comeco);
        const nova = { reference: n.tagName === "ul" ? "pontos" : `numeros-${comeco}`, instance: ++listas, level: Math.min((lista?.level ?? -1) + 1, 3) };
        for (const item of n.children.filter(ehElemento)) saida.push(...blocos(item.children, nova));
      } else if (n.tagName === "blockquote") saida.push(...blocos(n.children, undefined, 360));
      else if (n.tagName === "hr") saida.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: CINZA, space: 1 } } }));
      else if (n.tagName === "pre") saida.push(new Paragraph({ children: corrido(n.children, { font: "Consolas" }) }));
      else saida.push(new Paragraph({ heading: TITULOS[Number(n.tagName[1]) - 1], keepNext: true, children: corrido(n.children, {}) }));
    }
    fechar();
    return saida;
  }

  const processador = leitor().use(remarkRehype);
  const corpo = partes.flatMap((p): Bloco[] => {
    const raiz = processador.runSync(processador.parse(p.texto)) as Root;
    if (p.conferir) marcarFontes({ fontes: fontes.length })(raiz);
    const feitos = blocos(raiz.children as ElementContent[]);
    return p.novaPagina ? [new Paragraph({ pageBreakBefore: true, spacing: { after: 0, line: 20 } }), ...feitos] : feitos;
  });

  const conferidas = partes.filter((p) => p.conferir).map((p) => p.texto).join("\n");
  const citadas = fontes.map((f, i) => ({ ...f, n: i + 1 })).filter((f) => conferidas.includes(`[${f.n}]`));
  const lista = citadas.map((f) => {
    const url = endereco(f.url);
    return new Paragraph({ spacing: { after: 60 }, children: [
      new Bookmark({ id: `fonte-${f.n}`, children: [texto(`[${f.n}] `, { size: 18 })] }),
      texto(`${f.titulo}. `, { size: 18 }),
      // Texto colado e PDF enviado não têm endereço.
      ...(f.url ? [url ? new ExternalHyperlink({ link: url, children: [texto(url, { size: 18, style: "Hyperlink" })] }) : texto("Endereço inválido", { size: 18 })] : []),
      texto(`${f.url ? ", acesso" : "Acesso"} em ${f.acesso}${f.foraDoAr ? " (o link não abre)" : ""}.`, { size: 18 }),
    ] });
  });
  if (conferidas.includes("[CVM]")) lista.push(new Paragraph({ children: [texto("[CVM] Demonstrações anuais de 2025 entregues à CVM, em R$ milhões, critério contábil: ", { size: 18 }), new ExternalHyperlink({ link: "https://dados.cvm.gov.br/dados/CIA_ABERTA/", children: [texto("https://dados.cvm.gov.br/dados/CIA_ABERTA/", { size: 18, style: "Hyperlink" })] })] }));
  if (lista.length) corpo.push(new Paragraph({ heading: HeadingLevel.HEADING_2, keepNext: true, children: [texto("Fontes")] }), ...lista);

  const nivel = (format: (typeof LevelFormat)[keyof typeof LevelFormat], simbolo: (n: number) => string, start: number) => [0, 1, 2, 3].map((level) => ({
    level, format, start: level ? 1 : start, text: simbolo(level), alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360 * (level + 1), hanging: 360 } } },
  }));
  const titulo = (size: number, before: number) => ({ run: { font: "Calibri", size, bold: true, color: AZUL }, paragraph: { spacing: { before, after: 80 } } });
  return Packer.toBuffer(new Document({
    creator: "Oficina de IA para Finanças",
    styles: { default: { document: { run: { font: "Calibri", size: 21, language: { value: "pt-BR" } } }, heading1: titulo(34, 0), heading2: titulo(26, 200), heading3: titulo(23, 160), heading4: titulo(21, 120) } },
    numbering: { config: [
      { reference: "pontos", levels: nivel(LevelFormat.BULLET, () => "•", 1) },
      ...[...comecos].map((n) => ({ reference: `numeros-${n}`, levels: nivel(LevelFormat.DECIMAL, (l) => `%${l + 1}.`, n) })),
    ] },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, children: corpo }],
  }));
}

export async function baixar(documento: { partes: Parte[]; fontes: Fonte[] } | null, titulo: string): Promise<Response> {
  if (!documento) return new Response("Ainda não há texto para baixar.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(new Uint8Array(await paraWord(documento.partes, documento.fontes)), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "content-disposition": `attachment; filename="${nomeDoArquivo(titulo)}"`,
      "cache-control": "no-store",
    },
  });
}
