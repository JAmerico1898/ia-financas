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

// Pedido a uma rota do app, que responde em JSON. "caiu": não se sabe se o trabalho terminou.
export async function enviar<T extends object>(url: string, corpo: object): Promise<T | { ok: false; aviso: string; caiu?: boolean }> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
    if (r.ok) return await r.json();
    return { ok: false, aviso: r.status === 401 ? "Sua sessão terminou. Entre de novo." : r.status === 413 ? "Esta fonte é grande demais. Escolha uma parte dela." : "O app não respondeu. Recarregue a página e tente de novo." };
  } catch {
    return { ok: false, caiu: true, aviso: "A conexão caiu. Recarregue e confira o que ficou pronto antes de tentar de novo." };
  }
}
