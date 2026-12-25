"use client";

import { useState, useTransition } from "react";

export const Erro = ({ texto }: { texto: string }) => texto && <p role="alert" className="mt-4 rounded-lg bg-error-container p-3 text-sm text-on-error-container">{texto}</p>;

// Executa uma ação do aluno e guarda a mensagem de erro.
export function useAcao() {
  const [erro, setErro] = useState("");
  const [ocupado, iniciar] = useTransition();
  const fazer = (acao: () => Promise<string | null>, depois?: () => void) => iniciar(async () => {
    setErro("");
    const e = await acao().catch(() => "O app não respondeu. Recarregue a página e tente de novo.");
    if (e) setErro(e); else depois?.();
  });
  return { erro, ocupado, fazer };
}
