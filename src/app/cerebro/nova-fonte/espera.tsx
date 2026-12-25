"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import type { Aberta } from "@/lib/nova-fonte";
import { useEspera } from "../paginas/pedir";

// A mudança que ainda não foi decidida.
export function EmEspera({ id, tipo, titulo, planejando }: Aberta) {
  const revisao = tipo === "revisao";
  useEspera(planejando);
  return (
    <section className="mt-8 rounded-lg border bg-card p-6 [overflow-wrap:anywhere]" aria-busy={planejando}>
      <h2 className="font-heading text-xl font-semibold">{!planejando ? "Uma mudança espera você" : revisao ? "Revisão em andamento" : "Fonte em comparação"}</h2>
      {planejando
        ? <p role="status" className="mt-2">{revisao ? "O Claude está revisando a sua wiki." : `O Claude está comparando “${titulo}” com as suas páginas.`} O resultado aparece {revisao ? "em “Revisar”" : "aqui"}.</p>
        : (
          <>
            <p className="mt-2">{revisao ? `${titulo}.` : `Fonte: “${titulo}”.`} Nada muda nas páginas até você decidir. Depois, você pode incluir outra fonte ou revisar de novo.</p>
            <Link href={`/cerebro/mudancas/${id}`} className={buttonVariants({ className: "mt-4 h-11 px-6 text-base" })}>Ver a mudança</Link>
          </>
        )}
    </section>
  );
}
