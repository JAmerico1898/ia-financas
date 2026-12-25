"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { Gerada } from "@/lib/escrita";

const CAIU = { ok: false as const, caiu: true, aviso: "A conexão caiu. O Claude pode ainda estar escrevendo: espere um pouco antes de pedir de novo." };

// Pede a página e devolve como terminou. "aoChegar" recebe o texto aos poucos.
export async function pedirPagina(slug: string, corpo: { modo: "gerar" | "revisar"; pedido?: string }, aoChegar: (texto: string) => void = () => {}): Promise<Gerada & { caiu?: boolean }> {
  try {
    const r = await fetch(`/cerebro/paginas/${slug}/gerar`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
    if (!r.ok || !r.body) return { ok: false, aviso: r.status === 401 ? "Sua sessão terminou. Entre de novo." : "O app não respondeu. Recarregue a página e tente de novo." };
    const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let resto = "", fim: Gerada | null = null;
    for (let p = await leitor.read(); !p.done; p = await leitor.read()) {
      const linhas = (resto + p.value).split("\n");
      resto = linhas.pop()!;
      for (const e of linhas.map((l) => JSON.parse(l))) {
        if ("ok" in e) fim = e;
        else if (e.texto) aoChegar(e.texto);
      }
    }
    return fim ?? CAIU;
  } catch {
    return CAIU;
  }
}

// Escrita começada em outra aba, ou antes de recarregar: confere até terminar.
export function useEspera(esperando: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!esperando) return;
    const relogio = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(relogio);
  }, [esperando, router]);
}
