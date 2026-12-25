"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { quemCita, retirar } from "./acoes";

export function Retirar({ id, titulo }: { id: string; titulo: string }) {
  const [paginas, setPaginas] = useState<string[] | null>(null); // null: o aluno ainda não pediu para retirar
  const [erro, setErro] = useState("");
  const [ocupado, iniciar] = useTransition();
  const tentar = (acao: () => Promise<void>) => iniciar(async () => { setErro(""); await acao().catch(() => setErro("O app não respondeu. Recarregue a página e tente de novo.")); });
  return (
    <div className="mt-3">
      {paginas === null ? (
        <Button type="button" variant="outline" disabled={ocupado} aria-label={`Retirar ${titulo}`} onClick={() => tentar(async () => setPaginas(await quemCita(id)))}>Retirar</Button>
      ) : (
        <div role="group" aria-label={`Retirar ${titulo}?`} className="rounded-lg bg-muted p-3 text-sm">
          <p>{paginas.length ? `Estas páginas citam a fonte: ${paginas.join("; ")}. As frases que só têm esta fonte passam a “[sem fonte]”, e as páginas voltam para revisão.` : "Nenhuma página cita esta fonte."} O texto guardado é apagado.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" disabled={ocupado} onClick={() => tentar(async () => { const e = await retirar(id); if (e) setErro(e); })}>{ocupado ? "Retirando..." : "Retirar a fonte"}</Button>
            <Button type="button" variant="outline" disabled={ocupado} onClick={() => { setPaginas(null); setErro(""); }}>Cancelar</Button>
          </div>
        </div>
      )}
      {erro && <p role="alert" className="mt-2 rounded-lg bg-error-container p-3 text-sm text-on-error-container">{erro}</p>}
    </div>
  );
}
