"use client";

import { startTransition, useActionState, useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apagar, criar } from "./acoes";

const Erro = ({ texto }: { texto: string }) => texto && <p role="alert" className="max-w-xl rounded-lg bg-error-container p-3 text-sm text-on-error-container">{texto}</p>;

export function Criar({ modelos, maximoDoAssunto, maximoDoObjetivo }: { modelos: { id: string; nome: string; paginas: string }[]; maximoDoAssunto: number; maximoDoObjetivo: number }) {
  const [modelo, setModelo] = useState("");
  const [assunto, setAssunto] = useState("");
  const [objetivo, setObjetivo] = useState("");
  const [erro, acao, criando] = useActionState(criar, "");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault(); // com "action", o React esvaziaria os campos quando há erro
        const dados = new FormData(e.currentTarget);
        startTransition(() => acao(dados));
      }}
      className="mt-8 space-y-8"
    >
      <fieldset>
        <legend className="font-medium">1. Ponto de partida</legend>
        <p className="mt-1 text-sm text-muted-foreground">É só um rascunho das páginas. Você muda tudo no passo Estrutura.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {modelos.map((m) => (
            <label key={m.id} className="flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-4 hover:bg-muted has-checked:border-primary has-checked:bg-primary-fixed has-checked:text-on-primary-fixed">
              <input type="radio" name="modelo" value={m.id} checked={modelo === m.id} onChange={() => setModelo(m.id)} aria-describedby={`paginas-${m.id}`} className="mt-1 size-4 accent-primary" />
              <span>
                <span className="font-medium">{m.nome}</span>
                <span id={`paginas-${m.id}`} className="mt-1 block text-sm">{m.paginas}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {modelo === "cobertura" ? (
        <div className="max-w-xl">
          <p>Neste modelo, o assunto é um setor da bolsa e as empresas que você escolher.</p>
          <Link href="/cobertura?cerebro=novo" className={buttonVariants({ className: "mt-4 h-11 px-6 text-base" })}>Escolher setor e empresas</Link>
        </div>
      ) : (<>
      <label className="block max-w-xl font-medium">
        2. Sobre o que é?
        <Input name="assunto" value={assunto} onChange={(e) => setAssunto(e.target.value)} maxLength={maximoDoAssunto} placeholder="Ex.: sono e memória em adultos" className="mt-1.5 h-11 bg-card font-normal" />
      </label>
      <label className="block max-w-xl font-medium">
        3. Para que você vai usar?
        <Textarea name="objetivo" value={objetivo} onChange={(e) => setObjetivo(e.target.value)} maxLength={maximoDoObjetivo} placeholder="Ex.: preparar uma aula para médicos residentes" className="mt-1.5 min-h-24 bg-card font-normal" />
      </label>
      <Erro texto={erro} />
      <Button type="submit" disabled={criando} className="h-11 px-6 text-base">{criando ? "Criando..." : "Criar meu cérebro"}</Button>
      </>)}
    </form>
  );
}

export function Apagar() {
  const [erro, acao, apagando] = useActionState(apagar, "");
  return (
    <form action={acao} onSubmit={(e) => { if (!confirm("Apagar o cérebro, com todas as fontes e páginas? Não dá para desfazer, e o saldo gasto não volta.")) e.preventDefault(); }} className="mt-4 space-y-3">
      <Button type="submit" variant="outline" disabled={apagando} className="h-11 px-5 text-base">{apagando ? "Apagando..." : "Apagar e recomeçar"}</Button>
      <Erro texto={erro} />
    </form>
  );
}
