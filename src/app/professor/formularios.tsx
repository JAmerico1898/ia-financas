"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cadastrarAlunos, codigoParaAluno, removerAluno, salvarLimite } from "./acoes";

export function Cadastro() {
  const [aviso, acao, enviando] = useActionState(cadastrarAlunos, "");
  return (
    <form action={acao} className="mt-3 space-y-3">
      <label className="block text-sm font-medium">
        E-mails dos alunos, separados por vírgula, espaço ou linha
        <Textarea name="emails" required rows={4} className="mt-1.5 bg-card" />
      </label>
      <Button type="submit" disabled={enviando}>Cadastrar</Button>
      {aviso && <p role="status" className="text-sm">{aviso}</p>}
    </form>
  );
}

export function LimiteDoAluno({ id, email, limite }: { id: string; email: string; limite: string }) {
  const [aviso, acao, enviando] = useActionState(salvarLimite, "");
  return (
    <form action={acao} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <Input key={limite} name="limite" defaultValue={limite} inputMode="decimal" required aria-label={`Limite de ${email}, em US$`} className="w-20" />
      <Button type="submit" variant="outline" disabled={enviando} aria-label={`Salvar limite de ${email}`}>Salvar</Button>
      {aviso && <span role="status" className="text-sm">{aviso}</span>}
    </form>
  );
}

export function AcoesDoAluno({ id, email }: { id: string; email: string }) {
  const [codigo, acao, enviando] = useActionState(codigoParaAluno, "");
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {codigo && <span role="status" className="text-sm font-medium">{codigo}</span>}
      <form action={acao}>
        <input type="hidden" name="id" value={id} />
        <Button type="submit" variant="outline" disabled={enviando} aria-label={`Gerar código para ${email}`}>Gerar código</Button>
      </form>
      <details>
        <summary className="cursor-pointer text-sm text-error" aria-label={`Remover ${email}`}>Remover</summary>
        <form action={removerAluno} className="mt-2">
          <input type="hidden" name="id" value={id} />
          <Button type="submit" className="bg-error text-on-error hover:bg-error/90">Remover e apagar os dados</Button>
        </form>
      </details>
    </div>
  );
}
