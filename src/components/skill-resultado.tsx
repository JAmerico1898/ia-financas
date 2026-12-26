"use client";

import { Texto } from "@/components/texto";
import type { Escrito } from "@/lib/skill";

// Há mais de um resultado na mesma tela, cada um com a sua fonte 1: o marcador leva à lista do próprio resultado, e não a um endereço da página.
export function Resultado({ escrito, caso }: { escrito: Escrito; caso: string }) {
  const citadas = escrito.fontes.map((f, i) => ({ ...f, n: i + 1 })).filter((f) => escrito.texto.includes(`[${f.n}]`));
  return (
    <div onClick={(e) => {
      const n = (e.target as Element).closest("a")?.getAttribute("href")?.match(/^#fonte-(\d+)$/)?.[1];
      if (!n) return;
      e.preventDefault();
      e.currentTarget.querySelector<HTMLElement>(`[data-fonte="${n}"]`)?.focus();
    }}>
      <Texto texto={escrito.texto} fontes={escrito.fontes.length} colado={caso} />
      {citadas.length > 0 && (
        <div className="mt-6 border-t pt-4">
          <p className="font-heading font-semibold">Fontes</p>
          <ol className="mt-2 space-y-2 text-sm">
            {citadas.map((f) => (
              <li key={f.n} data-fonte={f.n} tabIndex={-1} className="scroll-mt-6 rounded-sm break-words outline-none focus:bg-primary-fixed focus:ring-3 focus:ring-ring/50">
                [{f.n}] {f.url ? <a href={f.url} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">{f.titulo}</a> : f.titulo}
                <span className="text-muted-foreground"> · {f.url && `${new URL(f.url).hostname} · `}acesso em {f.acesso}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
