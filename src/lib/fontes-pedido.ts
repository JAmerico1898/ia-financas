// O que o aluno envia ou cola como fonte. Vale no navegador, que mostra antes de enviar, e no servidor, que confere tudo de novo.
import type { PaginaDePdf } from "./citacoes.ts";
import { emBlocos, TIPOS_DO_ALUNO, type Bloco, type TipoDeFonte } from "./fontes.ts";

export const PAGINAS_POR_PDF = 100;

export type Envio = { titulo: string; url?: string; tipo: TipoDeFonte; blocos: Bloco[]; cortada: boolean };

// "1-3, 7" vira [1, 2, 3, 7]. null se não der para entender ou se a página não existir.
export function lerPaginas(pedido: string, total: number): number[] | null {
  const escolhidas = new Set<number>();
  for (const parte of pedido.split(",")) {
    const m = /^\s*(\d{1,6})(?:\s*[-–]\s*(\d{1,6}))?\s*$/.exec(parte);
    if (!m) return null;
    const de = Number(m[1]), ate = Number(m[2] ?? m[1]);
    if (de < 1 || de > ate || ate > total) return null;
    for (let n = de; n <= ate; n++) escolhidas.add(n);
  }
  return [...escolhidas].sort((a, b) => a - b);
}

// Confere só a forma do pedido. Título, tamanho e limite de fontes ficam com guardarFonte.
export function lerEnvio(corpo: unknown): { ok: true; fonte: Envio; confirmou: boolean } | { ok: false; aviso: string } {
  const recusar = (aviso = "Pedido inválido.") => ({ ok: false as const, aviso });
  const { titulo, tipo, url, texto, paginas, total, confirmou } = (corpo ?? {}) as Record<string, unknown>;
  if (typeof titulo !== "string" || !TIPOS_DO_ALUNO.includes(tipo as TipoDeFonte)) return recusar();
  const comum = { titulo, tipo: tipo as TipoDeFonte };
  const sim = confirmou === true;
  if (typeof texto === "string") {
    const endereco = typeof url === "string" ? url.trim() : "";
    return { ok: true, confirmou: sim, fonte: { ...comum, ...(endereco ? { url: endereco } : {}), cortada: false, blocos: emBlocos(texto.replace(/\r\n?/g, "\n").trim()) } };
  }
  if (!Array.isArray(paginas) || !paginas.length || typeof total !== "number") return recusar();
  if (paginas.length > PAGINAS_POR_PDF) return recusar(`São até ${PAGINAS_POR_PDF} páginas por PDF. Escolha quais guardar.`);
  let ultima = 0;
  for (const p of paginas) {
    if (!Number.isInteger(p?.numero) || p.numero <= ultima || p.numero > total || typeof p.texto !== "string") return recusar();
    ultima = p.numero;
  }
  return { ok: true, confirmou: sim, fonte: { ...comum, cortada: paginas.length < total, blocos: (paginas as PaginaDePdf[]).map((p) => ({ rotulo: `página ${p.numero}`, texto: p.texto })) } };
}
