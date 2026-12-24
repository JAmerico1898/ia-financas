"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Campos, Contrato, Linha, Ponto, Secao, Sorteada } from "@/lib/contrato";
import { corrigirLinha, excluirLinha, marcarLinha } from "./acoes";

const cartao = "mt-8 rounded-lg border bg-card p-6";
const titulo = "font-heading text-xl font-semibold";
const MARCA = { confere: "Confere", "nao-confere": "Não confere" };

type Acoes = { parado: boolean; editando: number | null; editar: (id: number | null) => void; guardar: (acao: () => Promise<string | null>, certo: string) => void };

export function Quadro({ contrato }: { contrato: Contrato }) {
  const router = useRouter();
  const [editando, editar] = useState<number | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [parado, comecar] = useTransition();
  const { amostra, conferidas } = contrato;
  const falta = amostra.length - conferidas;

  const guardar: Acoes["guardar"] = (acao, certo) => comecar(async () => {
    setErro(""); setAviso("");
    const problema = await acao().catch(() => "O app não conseguiu salvar. Tente de novo.");
    if (problema) setErro(problema);
    else { setAviso(certo); editar(null); }
  });
  const baixar = () => comecar(async () => {
    setErro(""); setAviso("");
    try {
      const r = await fetch("/contrato/word");
      const nome = /filename="(.+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1];
      if (!r.ok || !nome) throw new Error();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await r.blob());
      link.download = nome;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      setAviso("Word baixado.");
      router.refresh();
    } catch { setErro("O app não conseguiu montar o Word. Recarregue a página e tente de novo."); }
  });
  const acoes: Acoes = { parado, editando, editar, guardar };

  return (
    <>
      <p className="mt-8 text-muted-foreground">{contrato.nome} · {contrato.totalDePaginas === 1 ? "1 página" : `${contrato.totalDePaginas} páginas`}</p>
      {contrato.aviso && <p className="mt-3 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">{contrato.aviso}</p>}

      <section className="mt-4 rounded-lg border bg-card p-6">
        <h2 className={titulo}>1. Confira {amostra.length === 1 ? "a única linha" : amostra.length < 5 ? `as ${amostra.length} linhas` : "cinco linhas sorteadas"}</h2>
        {amostra.length ? (
          <>
            <p className="mt-2 max-w-prose text-sm text-muted-foreground">A cláusula citada existe e diz aquilo? Compare com o original. Linha que não confere precisa ser corrigida ou excluída.</p>
            <p role="status" className="mt-3 font-medium">{conferidas} de {amostra.length} conferem.</p>
            <ol className="mt-4 space-y-6">{amostra.map((l, i) => <Cartao key={l.id} linha={l} numero={i + 1} total={contrato.totalDePaginas} {...acoes} />)}</ol>
          </>
        ) : <p className="mt-2">O quadro ficou sem linhas. Anexe o contrato de novo.</p>}
      </section>

      {erro && <p role="alert" className="mt-6 rounded-lg bg-error-container p-3 text-sm text-on-error-container">{erro}</p>}
      {aviso && <p role="status" className="mt-6 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">{aviso}</p>}

      <section className={cartao}>
        <h2 className={titulo}>2. Leia o quadro inteiro</h2>
        <Pontos nome="Resumo" pontos={contrato.resumo} />
        <Tabela nome="Quadro de obrigações" secao="quadro" contrato={contrato} {...acoes} />
        <Tabela nome="Preço ou tarifa" secao="preco" contrato={contrato} {...acoes} />
        <Tabela nome="Desempenho e extinção" secao="desempenho" contrato={contrato} {...acoes} />
        <Pontos nome="O que o contrato não diz" pontos={contrato.naoDiz} />
      </section>

      <section className={cartao}>
        <h2 className={titulo}>3. Baixe em Word</h2>
        <p className="mt-2 max-w-prose text-sm text-muted-foreground">{contrato.exportado && !falta && amostra.length ? "Etapa concluída: linhas conferidas e Word baixado. Se você mudar o quadro, baixe de novo." : falta ? `Você já pode baixar, mas a etapa só termina com as linhas conferidas. ${falta === 1 ? "Falta 1" : `Faltam ${falta}`}.` : "Baixe para terminar a etapa."}</p>
        <Button type="button" className="mt-4 h-11 px-6 text-base" disabled={parado} onClick={baixar}>Baixar em Word</Button>
      </section>
    </>
  );
}

function Cartao({ linha: l, numero, total, ...acoes }: { linha: Sorteada; numero: number; total: number } & Acoes) {
  const { parado, editando, editar, guardar } = acoes;
  const marcar = (confere: boolean) => guardar(() => marcarLinha(l.id, l.versao, confere), confere ? "Linha conferida." : "Marcada como “não confere”. Corrija ou exclua a linha.");
  return (
    <li className="rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-heading font-semibold">Linha {numero}</h3>
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${l.conferencia === "confere" ? "bg-secondary text-on-secondary" : l.conferencia ? "bg-error-container text-on-error-container" : "bg-muted text-muted-foreground"}`}>{l.conferencia ? MARCA[l.conferencia] : l.corrigida ? "Corrigida: confira de novo" : "Por conferir"}</span>
      </div>
      <div className="mt-3 grid gap-5 md:grid-cols-2">
        <div>
          <dl className="space-y-2 text-sm">
            {[["Obrigação", l.texto], ["Quem cumpre", l.quem], ["Prazo ou periodicidade", l.prazo], ["Consequência do descumprimento", l.consequencia], ["Cláusula", l.clausula]].map(([nome, valor]) => <div key={nome}><dt className="font-medium">{nome}</dt><dd className="break-words">{valor}</dd></div>)}
          </dl>
          <Aviso linha={l} />
        </div>
        <div>
          <p className="text-sm font-medium">{l.pagina ? `No original, página ${l.pagina}` : "No original"}</p>
          {l.trecho === null
            ? <p className="mt-2 text-sm">Abra o seu PDF e procure a cláusula.</p>
            : <>
                <blockquote tabIndex={0} aria-label={`Trecho original da linha ${numero}`} className="mt-2 max-h-72 overflow-auto rounded-lg bg-muted p-3 text-sm break-words whitespace-pre-wrap">{l.trecho}</blockquote>
                <details className="mt-2 text-sm"><summary className="cursor-pointer text-primary">Ver a página inteira</summary><p className="mt-2 rounded-lg bg-muted p-3 break-words whitespace-pre-wrap">{l.paginaInteira}</p></details>
              </>}
        </div>
      </div>
      {editando === l.id ? <Correcao linha={l} total={total} {...acoes} /> : (
        <div className="mt-4 flex flex-wrap gap-3">
          <Button type="button" className="h-11 px-6 text-base" disabled={parado || l.conferencia === "confere"} aria-label={`Linha ${numero} confere`} onClick={() => marcar(true)}>Confere</Button>
          <Button type="button" variant="outline" className="h-11 px-6 text-base" disabled={parado || l.conferencia === "nao-confere"} aria-label={`Linha ${numero} não confere`} onClick={() => marcar(false)}>Não confere</Button>
          {l.conferencia === "nao-confere" && (
            <>
              <Button type="button" className="h-11 px-6 text-base" disabled={parado} aria-label={`Corrigir a linha ${numero}`} onClick={() => editar(l.id)}>Corrigir</Button>
              <Excluir linha={l} grande {...acoes} />
            </>
          )}
        </div>
      )}
    </li>
  );
}

const Aviso = ({ linha }: { linha: Linha }) => (linha.aviso ? <p className="mt-2 rounded-lg bg-error-container p-2 text-xs text-on-error-container"><strong>Atenção:</strong> {linha.aviso}</p> : null);

function Excluir({ linha: l, grande, parado, guardar }: { linha: Linha; grande?: boolean } & Acoes) {
  return <Button type="button" variant="outline" className={grande ? "h-11 px-6 text-base" : ""} disabled={parado} aria-label={`Excluir: ${l.texto}`} onClick={() => { if (confirm("Excluir esta linha do quadro? Não dá para desfazer.")) guardar(() => excluirLinha(l.id, l.versao), "Linha excluída."); }}>Excluir</Button>;
}

function Correcao({ linha: l, total, parado, editar, guardar }: { linha: Linha; total: number } & Acoes) {
  const enviar = (f: FormData) => {
    const v = (nome: keyof Campos) => String(f.get(nome) ?? "");
    guardar(() => corrigirLinha(l.id, l.versao, { texto: v("texto"), quem: v("quem"), prazo: v("prazo"), consequencia: v("consequencia"), clausula: v("clausula"), pagina: Number(v("pagina")) }), l.secao === "quadro" ? "Linha corrigida. Se ela está no sorteio, confira de novo." : "Linha corrigida.");
  };
  const campos: [keyof Campos, string][] = l.secao === "quadro" ? [["texto", "Obrigação"], ["quem", "Quem cumpre"], ["prazo", "Prazo ou periodicidade"], ["consequencia", "Consequência do descumprimento"]] : [["texto", "O que o contrato diz"]];
  return (
    <form className="mt-4 space-y-3 border-t pt-4" onSubmit={(e) => { e.preventDefault(); enviar(new FormData(e.currentTarget)); }}>
      {campos.map(([nome, rotulo]) => <label key={nome} className="block text-sm font-medium">{rotulo}<Textarea name={nome} defaultValue={l[nome] ?? ""} maxLength={2000} disabled={parado} className="mt-1 min-h-10 font-normal" /></label>)}
      <div className="flex flex-wrap gap-3">
        <label className="block text-sm font-medium">Cláusula<Input name="clausula" defaultValue={l.clausula} required maxLength={2000} disabled={parado} className="mt-1 h-10 font-normal" /></label>
        <label className="block text-sm font-medium">Página do PDF<Input name="pagina" type="number" min={1} max={total} required defaultValue={l.pagina ?? ""} disabled={parado} className="mt-1 h-10 w-28 font-normal" /></label>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" className="h-11 px-6 text-base" disabled={parado}>Salvar correção</Button>
        <Button type="button" variant="outline" className="h-11 px-6 text-base" disabled={parado} onClick={() => editar(null)}>Cancelar</Button>
      </div>
    </form>
  );
}

function Pontos({ nome, pontos }: { nome: string; pontos: Ponto[] }) {
  return (
    <>
      <h3 className="mt-6 font-heading text-lg font-semibold">{nome}</h3>
      {pontos.length ? <ul className="mt-2 list-disc space-y-1.5 pl-5">{pontos.map((p, i) => <li key={i} className="break-words">{p.texto}{p.pagina && <span className="text-sm text-muted-foreground"> (p. {p.pagina})</span>}</li>)}</ul> : <p className="mt-2">não encontrei</p>}
    </>
  );
}

function Tabela({ nome, secao, contrato, ...acoes }: { nome: string; secao: Secao; contrato: Contrato } & Acoes) {
  const linhas = contrato.linhas.filter((l) => l.secao === secao);
  const sorteadas = new Set(contrato.amostra.map((l) => l.id));
  const colunas = secao === "quadro" ? ["Obrigação", "Quem cumpre", "Prazo ou periodicidade", "Consequência do descumprimento", "Cláusula"] : ["O que o contrato diz", "Cláusula"];
  const alvo = linhas.find((l) => l.id === acoes.editando && !sorteadas.has(l.id));
  return (
    <>
      <h3 className="mt-6 font-heading text-lg font-semibold">{nome}</h3>
      {linhas.length ? (
        <div className="mt-2 overflow-x-auto rounded-lg border" tabIndex={0} role="region" aria-label={nome}>
          <table className="w-full text-left text-sm">
            <thead className="bg-muted"><tr>{[...colunas, "Mudar"].map((c) => <th key={c} scope="col" className="p-3 align-top font-medium">{c}</th>)}</tr></thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id} className="border-t">
                  {(secao === "quadro" ? [l.texto, l.quem, l.prazo, l.consequencia] : [l.texto]).map((v, i) => <td key={i} className="min-w-32 p-3 align-top break-words">{v}</td>)}
                  <td className="min-w-40 p-3 align-top">{l.clausula}{l.pagina && ` (p. ${l.pagina})`}<Aviso linha={l} /></td>
                  <td className="p-3 align-top">{sorteadas.has(l.id) ? <span className="text-muted-foreground">Sorteada: mude na etapa 1</span> : <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={acoes.parado} aria-label={`Corrigir: ${l.texto}`} onClick={() => acoes.editar(l.id)}>Corrigir</Button><Excluir linha={l} {...acoes} /></div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="mt-2">não encontrei</p>}
      {alvo && <Correcao key={alvo.id} linha={alvo} total={contrato.totalDePaginas} {...acoes} />}
    </>
  );
}
