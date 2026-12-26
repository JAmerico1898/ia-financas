"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";

// O que o aluno conferiu vira uma página do cérebro, depois de passar pela tela de mudanças.
export function GuardarNaWiki({ acao, titulo, texto }: { acao: () => Promise<string>; titulo: string; texto: string }) {
  const [erro, guardar, guardando] = useActionState(acao, "");
  return (
    <section className="mt-10 rounded-lg border bg-card p-6">
      <h2 className="font-heading text-xl font-semibold">{titulo}</h2>
      <p className="mt-2 max-w-prose">{texto} Você vê o antes e o agora e decide se aceita. Não chama o Claude nem gasta saldo.</p>
      <form action={guardar} className="mt-4 space-y-3">
        <Button type="submit" variant="outline" disabled={guardando} className="h-11 px-6 text-base">{guardando ? "Guardando..." : "Guardar na wiki"}</Button>
        {erro && <p role="alert" className="max-w-xl rounded-lg bg-error-container p-3 text-sm text-on-error-container">{erro}</p>}
      </form>
    </section>
  );
}
