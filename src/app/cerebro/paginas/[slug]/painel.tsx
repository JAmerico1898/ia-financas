"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { Trecho } from "@/lib/cerebro-texto";

// O trecho citado, como está guardado: texto puro, sem virar link nem formatação.
export function Painel({ numero, trecho, fechar }: { numero: number; trecho: Trecho | null; fechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null), marca = useRef<HTMLElement>(null);
  useEffect(() => {
    dialogo.current?.showModal();
    marca.current?.scrollIntoView({ block: "center" });
  }, []);
  return (
    <dialog ref={dialogo} onClose={fechar} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }} aria-labelledby="titulo-do-trecho" className="m-0 ml-auto h-dvh max-h-none w-full max-w-xl border-l bg-card text-foreground backdrop:bg-black/40">
      <div className="flex min-h-full flex-col p-6 [overflow-wrap:anywhere]">
        <div className="flex items-start justify-between gap-4">
          <h2 id="titulo-do-trecho" className="font-heading text-xl font-semibold">[{numero}] {trecho?.titulo ?? "Fonte retirada"}</h2>
          <Button type="button" variant="outline" onClick={() => dialogo.current?.close()}>Fechar</Button>
        </div>
        {trecho ? (
          <>
            <p className="mt-2 text-sm text-muted-foreground">{trecho.tipo} · guardada em {trecho.acesso.split("-").reverse().join("/")} · {trecho.rotulo}</p>
            {trecho.url && <a href={trecho.url} target="_blank" rel="noreferrer" className="mt-1 text-sm text-primary underline underline-offset-4">Abrir o original em {new URL(trecho.url).hostname}<span className="sr-only"> (abre em outra aba)</span></a>}
            <p className="mt-4 text-sm">O destaque é o trecho que o Claude citou. Confira se ele diz o que a frase diz.</p>
            <div className="mt-4 text-sm whitespace-pre-wrap">
              <span className="text-muted-foreground">{trecho.antes}</span>
              <mark ref={marca} className="rounded-sm bg-primary-fixed text-on-primary-fixed">{trecho.texto}</mark>
              <span className="text-muted-foreground">{trecho.depois}</span>
            </div>
          </>
        ) : <p className="mt-4">Esta fonte não está mais no seu cérebro.</p>}
      </div>
    </dialog>
  );
}
