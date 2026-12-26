"use client";

import { useCallback, useState } from "react";
import { Texto } from "@/components/texto";
import type { Trecho } from "@/lib/cerebro-texto";
import { Painel } from "../../../paginas/[slug]/painel";

export function Leitura({ texto, trechos }: { texto: string; trechos: (Trecho | null)[] }) {
  const [citada, setCitada] = useState<number | null>(null);
  const citar = useCallback((n: number) => setCitada(n), []);
  return (
    <>
      <article className="mt-6 rounded-lg border bg-card p-6"><Texto texto={texto} fontes={trechos.length} citar={citar} base="/cerebro/exemplo/paginas" /></article>
      {citada && <Painel numero={citada} trecho={trechos[citada - 1] ?? null} fechar={() => setCitada(null)} />}
    </>
  );
}
