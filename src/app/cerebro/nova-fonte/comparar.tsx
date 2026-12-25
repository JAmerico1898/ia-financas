"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { planejar } from "@/lib/nova-fonte";
import { dolares } from "@/lib/formato";
import { enviar, Erro } from "../acao";

type Fonte = { id: string; titulo: string; tipo: string; guardada: string; comeco: string; custo: number };

export function Comparar({ fontes, saldo }: { fontes: Fonte[]; saldo: number }) {
  const router = useRouter();
  const [lendo, setLendo] = useState<string | null>(null);
  const [erro, setErro] = useState("");

  async function comparar(id: string) {
    setLendo(id); setErro("");
    const r = await enviar<Awaited<ReturnType<typeof planejar>>>("/cerebro/nova-fonte/planejar", { fonteId: id });
    if (r.ok) return router.push(`/cerebro/mudancas/${r.mudancaId}`);
    setErro(r.aviso); setLendo(null);
    router.refresh();
  }

  return (
    <>
      <Erro texto={erro} />
      <ul className="mt-4 space-y-4">
        {fontes.map((f) => (
          <li key={f.id} className="rounded-lg border bg-card p-5 [overflow-wrap:anywhere]" aria-busy={lendo === f.id}>
            <h3 className="font-heading text-lg font-semibold">{f.titulo}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{f.tipo} · guardada em {f.guardada}</p>
            <p className="mt-2 text-sm text-muted-foreground">{f.comeco}</p>
            {lendo === f.id
              ? <p role="status" className="mt-4 font-medium">O Claude está comparando a fonte com as suas páginas. Leva cerca de um minuto. Se você sair desta tela, o plano será salvo mesmo assim.</p>
              : (
                <>
                  <p className="mt-3 text-sm">Comparar custa, no máximo, <strong>{dolares(f.custo)}</strong>. Seu saldo: {dolares(saldo)}.</p>
                  <Button type="button" disabled={lendo !== null} onClick={() => comparar(f.id)} className="mt-3 h-11 px-6 text-base">Comparar<span className="sr-only"> {f.titulo}</span> com as páginas</Button>
                </>
              )}
          </li>
        ))}
      </ul>
    </>
  );
}
