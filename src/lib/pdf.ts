// Roda no navegador: o PDF não sai do computador do aluno, só o texto das páginas.
import type { PaginaDePdf } from "./citacoes.ts";

const MINIMO_POR_PAGINA = 40; // letras, em média; abaixo disso, é imagem escaneada

export const escaneado = (paginas: PaginaDePdf[]) => paginas.reduce((n, p) => n + p.texto.trim().length, 0) < paginas.length * MINIMO_POR_PAGINA;

export async function lerPdf(dados: Uint8Array): Promise<{ ok: true; paginas: PaginaDePdf[] } | { ok: false; aviso: string }> {
  const { extractText } = await import("unpdf");
  const lido = await extractText(dados, { mergePages: false }).catch(() => null);
  if (!lido) return { ok: false, aviso: "Não foi possível abrir este arquivo. Confira se é um PDF sem senha." };
  const paginas = lido.text.map((texto, i) => ({ numero: i + 1, texto }));
  return escaneado(paginas) ? { ok: false, aviso: "Este PDF parece escaneado: as páginas são imagens, sem texto. Procure uma versão com texto." } : { ok: true, paginas };
}
