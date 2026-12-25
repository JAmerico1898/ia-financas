"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { useEspera } from "../paginas/pedir";

// A mudança que ainda não foi decidida.
export function EmEspera({ id, titulo, planejando }: { id: string; titulo: string; planejando: boolean }) {
  useEspera(planejando);
  return (
    <section className="mt-8 rounded-lg border bg-card p-6 [overflow-wrap:anywhere]" aria-busy={planejando}>
      <h2 className="font-heading text-xl font-semibold">{planejando ? "Fonte em comparação" : "Uma mudança espera você"}</h2>
      {planejando
        ? <p role="status" className="mt-2">O Claude está comparando “{titulo}” com as suas páginas. O resultado aparece aqui.</p>
        : (
          <>
            <p className="mt-2">Fonte: “{titulo}”. Nada muda nas páginas até você decidir. Depois, você pode incluir outra fonte.</p>
            <Link href={`/cerebro/mudancas/${id}`} className={buttonVariants({ className: "mt-4 h-11 px-6 text-base" })}>Ver a mudança</Link>
          </>
        )}
    </section>
  );
}
