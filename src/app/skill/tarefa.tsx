"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Campos } from "@/lib/skill";
import { salvarPasso1 } from "./acoes";

type Props = { inicial?: Campos; fichas?: { chave: string; nome: string }[]; daFicha?: Campos; aoFechar?: () => void };
const VAZIOS: Campos = { tarefa: "", entra: "", sai: "", confere: "" };
const PERGUNTAS: [keyof Campos, string, string][] = [
  ["tarefa", "Qual é a tarefa?", "Ex.: resumir um fato relevante de uma companhia aberta"],
  ["entra", "O que entra?", "Ex.: o nome da empresa e a data do fato relevante"],
  ["sai", "O que sai?", "Ex.: três frases (o que aconteceu, quanto e o que muda) e uma tabela com os valores"],
  ["confere", "Como se confere?", "Ex.: todo valor está no documento, com a data e a unidade"],
];

// O passo 1: começar a skill ou, com "inicial", mudar a descrição da tarefa.
export function Tarefa({ inicial, fichas = [], daFicha = VAZIOS, aoFechar }: Props) {
  const [campos, setCampos] = useState(inicial ?? VAZIOS);
  const [ficha, setFicha] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, salvar] = useTransition();
  const guardar = () => salvar(async () => {
    const problema = await salvarPasso1(campos, ficha).catch(() => "O app não conseguiu salvar. Tente de novo.");
    setErro(problema ?? "");
    if (!problema) aoFechar?.();
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar(); }} className="mt-4 space-y-4">
      {fichas.length > 0 && (
        <label className="block max-w-md font-medium">
          Partir de
          <select value={ficha} disabled={salvando} onChange={(e) => { setFicha(e.target.value); setCampos(e.target.value ? daFicha : VAZIOS); }} className="mt-1.5 h-11 w-full rounded-lg border border-outline bg-card px-3 text-base font-normal outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <option value="">Uma tarefa nova</option>
            {fichas.map((f) => <option key={f.chave} value={f.chave}>Ficha da {f.nome}, do seu cérebro</option>)}
          </select>
        </label>
      )}
      {ficha && <p className="max-w-prose text-sm text-muted-foreground">A ficha entra como o trabalho já feito, sem gastar saldo. Você ainda pode corrigi-la antes de escrever a skill.</p>}
      {PERGUNTAS.map(([campo, pergunta, exemplo]) => (
        <label key={campo} className="block font-medium">
          {pergunta}
          <Textarea required value={campos[campo]} onChange={(e) => setCampos({ ...campos, [campo]: e.target.value })} maxLength={2000} disabled={salvando} placeholder={exemplo} className="mt-1.5 font-normal" />
        </label>
      ))}
      <p className="text-sm"><strong>Só documentos públicos.</strong> Nada de empregador ou de cliente.</p>
      {erro && <p role="alert" className="rounded-lg bg-error-container p-3 text-sm text-on-error-container">{erro}</p>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={salvando} className="h-11 px-6 text-base">Salvar tarefa</Button>
        {aoFechar && <Button type="button" variant="outline" disabled={salvando} className="h-11 px-6 text-base" onClick={aoFechar}>Cancelar</Button>}
      </div>
    </form>
  );
}
