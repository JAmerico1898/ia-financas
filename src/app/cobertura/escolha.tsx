"use client";

import { startTransition, useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { dolares, milhoes, simples } from "@/lib/formato";
import { criarCobertura } from "./acoes";

export type Opcao = { codigo: string; nome: string; setor: string | null; receita: number; busca: string; avisos: string[] };
export type SetorOpcao = { id: string; nome: string; sugeridas: string[] };
type Props = { setores: SetorOpcao[]; empresas: Opcao[]; inicial: { setor: string; empresas: string[] } | null; minimo: number; maximo: number; custo: number; setorFixo: boolean; maximoDoObjetivo: number | null }; // null: não cria cérebro

const POUCAS = 10;

export function Escolha({ setores, empresas, inicial, minimo, maximo, custo, setorFixo, maximoDoObjetivo }: Props) {
  const [setor, setSetor] = useState(inicial?.setor ?? "");
  const [marcadas, setMarcadas] = useState<string[]>(inicial?.empresas ?? []);
  const [termo, setTermo] = useState("");
  const [objetivo, setObjetivo] = useState("");
  const [erro, acao, salvando] = useActionState(criarCobertura, "");

  const doSetor = empresas.filter((e) => e.setor === setor);
  const sugeridas = setores.find((s) => s.id === setor)?.sugeridas ?? [];
  const lista = termo.trim() ? empresas.filter((e) => e.busca.includes(simples(termo))).slice(0, 40) : [...doSetor].sort((a, b) => Number(sugeridas.includes(b.codigo)) - Number(sugeridas.includes(a.codigo)));
  const nomeDoSetor = (id: string | null) => setores.find((s) => s.id === id)?.nome ?? "Sem setor principal";
  const alternar = (codigo: string) => setMarcadas((m) => (m.includes(codigo) ? m.filter((c) => c !== codigo) : [...m, codigo]));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const dados = new FormData();
        dados.set("setor", setor);
        marcadas.forEach((c) => dados.append("empresa", c));
        if (maximoDoObjetivo !== null) dados.set("objetivo", objetivo);
        startTransition(() => acao(dados));
      }}
      className="mt-8 space-y-8"
    >
      <label className="block max-w-md font-medium">
        1. Setor
        <select
          value={setor}
          disabled={setorFixo}
          onChange={(e) => { setSetor(e.target.value); setMarcadas(setores.find((s) => s.id === e.target.value)?.sugeridas ?? []); setTermo(""); }}
          className="mt-1.5 h-11 w-full rounded-lg border border-outline bg-card px-3 text-base font-normal outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:bg-muted"
        >
          <option value="" disabled>Escolha um setor</option>
          {setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </select>
        {setorFixo && <span className="mt-1.5 block text-sm font-normal text-muted-foreground">Para mudar de setor, apague o cérebro no passo Assunto e comece outro.</span>}
      </label>

      {setor && (
        <>
          {doSetor.length <= POUCAS && (
            <p className="max-w-2xl rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">
              Este setor tem só {doSetor.length} companhias abertas com receita. Pode haver pouca informação pública, e as páginas podem sair com mais trechos marcados “[sem fonte]”.
            </p>
          )}
          <fieldset>
            <legend className="font-medium">2. Empresas, de {minimo} a {maximo}</legend>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Sugerimos 4. Cada empresa a mais deve consumir cerca de {dolares(custo)} dos seus US$ 10 até o fim do curso.
            </p>
            <label className="mt-4 block max-w-md text-sm font-medium">
              Buscar por nome, em todos os setores
              <Input type="search" value={termo} onChange={(e) => setTermo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} className="mt-1.5 h-10 bg-card" />
            </label>
            <ul className="mt-3 max-h-96 divide-y overflow-y-auto rounded-lg border bg-card" tabIndex={0} aria-label="Empresas">
              {lista.map((e) => (
                <li key={e.codigo}>
                  <label className="flex cursor-pointer items-start gap-3 px-4 py-2.5 hover:bg-muted">
                    <input type="checkbox" checked={marcadas.includes(e.codigo)} onChange={() => alternar(e.codigo)} className="mt-1 size-4 accent-primary" />
                    <span className="flex-1">
                      {e.nome}
                      {e.setor !== setor && <span className="text-sm text-muted-foreground"> · {nomeDoSetor(e.setor)}</span>}
                      {e.avisos.map((a) => <span key={a} className="block text-sm text-muted-foreground">{a}</span>)}
                    </span>
                    <span className="text-sm text-muted-foreground tabular-nums">R$ {milhoes(e.receita)} mi</span>
                  </label>
                </li>
              ))}
              {!lista.length && <li className="px-4 py-3 text-sm text-muted-foreground">Nenhuma empresa encontrada. Bancos, seguradoras e empresas fechadas não fazem parte do app.</li>}
            </ul>
            <p className="mt-1 text-xs text-muted-foreground">Receita líquida do exercício de 2025.</p>
          </fieldset>

          <div>
            <p role="status" className="font-medium">
              {marcadas.length === 1 ? "1 empresa marcada" : `${marcadas.length} empresas marcadas`}
            </p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {marcadas.map((c) => {
                const nome = empresas.find((e) => e.codigo === c)?.nome;
                return <li key={c}><Button type="button" variant="outline" onClick={() => alternar(c)} aria-label={`Desmarcar ${nome}`}>{nome} <span aria-hidden>×</span></Button></li>;
              })}
            </ul>
            {maximoDoObjetivo !== null && (
              <label className="mt-8 block max-w-xl font-medium">
                3. Para que você vai usar?
                <Textarea value={objetivo} onChange={(e) => setObjetivo(e.target.value)} maxLength={maximoDoObjetivo} placeholder="Ex.: entrevista para analista de crédito" className="mt-1.5 min-h-24 bg-card font-normal" />
              </label>
            )}
            {erro && <p role="alert" className="mt-4 max-w-md rounded-lg bg-error-container p-3 text-sm text-on-error-container">{erro}</p>}
            <Button type="submit" disabled={salvando} className="mt-4 h-11 px-6 text-base">{salvando ? "Salvando..." : maximoDoObjetivo !== null ? "Criar meu cérebro" : "Salvar cobertura"}</Button>
          </div>
        </>
      )}
    </form>
  );
}
