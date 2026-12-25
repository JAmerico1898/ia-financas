"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Texto } from "@/components/texto";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Trecho } from "@/lib/cerebro-texto";
import type { VersaoDaPagina } from "@/lib/escrita";
import { dolares } from "@/lib/formato";
import { Erro, useAcao } from "../../acao";
import { aceitar, salvarTexto, voltar } from "../acoes";
import { pedirPagina, useEspera } from "../pedir";
import { Painel } from "./painel";

type Props = {
  pagina: { slug: string; titulo: string; versao: number | null; texto: string; estado: "revisao" | "aceita"; escrevendo: boolean };
  trechos: (Trecho | null)[]; faltas: string[]; impedimento: string | null; custos: { gerar: number; revisar: number }; saldo: number; maximoDoPedido: number;
  versoes: { numero: number; origem: VersaoDaPagina["origem"]; quando: string }[];
};
const ORIGEM: Record<VersaoDaPagina["origem"], string> = {
  gerar: "escrita pelo Claude", revisar: "mudança pedida", editar: "editada por você", mudanca: "mudança de uma fonte nova", retirada: "sem a fonte retirada", resposta: "resposta guardada", app: "montada pelo app",
};
const grande = "h-11 px-6 text-base";
const cartao = "mt-8 rounded-lg border bg-card p-6";

export function Trabalho({ pagina, trechos, faltas, impedimento, custos, saldo, maximoDoPedido, versoes }: Props) {
  const router = useRouter();
  const { slug, versao } = pagina;
  const [mudanca, setMudanca] = useState("");
  const [edicao, setEdicao] = useState<string | null>(null); // null: lendo
  const [chegando, setChegando] = useState<string | null>(null);
  const [falha, setFalha] = useState("");
  const [aviso, setAviso] = useState("");
  const [citada, setCitada] = useState<number | null>(null);
  const { erro, ocupado: salvando, fazer } = useAcao();
  const escrevendo = chegando !== null || pagina.escrevendo;
  const parado = escrevendo || salvando;
  useEspera(pagina.escrevendo && chegando === null);

  async function escrever(modo: "gerar" | "revisar") {
    setFalha(""); setAviso(""); setChegando("");
    const r = await pedirPagina(slug, { modo, pedido: mudanca }, (t) => setChegando((c) => (c ?? "") + t));
    if (!r.ok) setFalha(r.aviso);
    else { setAviso(r.aviso ?? "Texto pronto. Agora leia e confira."); if (modo === "revisar") setMudanca(""); }
    router.refresh();
    setChegando(null);
  }
  const agir = (acao: () => Promise<string | null>, certo: string) => { setFalha(""); setAviso(""); fazer(acao, () => { setAviso(certo); setEdicao(null); }); };

  const gerar = (rotulo: string, variant: "default" | "outline") => (
    <>
      {impedimento
        ? <p className="mt-3 text-sm text-error">{impedimento}</p>
        : <p className="mt-3 text-sm">Escrever esta página custa, no máximo, <strong>{dolares(custos.gerar)}</strong>. Seu saldo: {dolares(saldo)}. Leva cerca de um minuto.</p>}
      <Button type="button" variant={variant} disabled={parado || Boolean(impedimento)} onClick={() => escrever("gerar")} className={`mt-3 ${grande}`}>{rotulo}</Button>
    </>
  );

  return (
    <>
      <Erro texto={falha || erro} />
      {aviso && <p role="status" className="mt-6 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">{aviso}</p>}

      {escrevendo && (
        <section className={cartao} aria-busy="true">
          <p role="status" className="font-medium">{chegando === null ? "O Claude está escrevendo esta página. O texto aparece aqui quando terminar." : chegando ? "Escrevendo..." : "Lendo as fontes..."}</p>
          <p className="mt-1 text-sm text-muted-foreground">Se você sair desta tela, o texto será salvo mesmo assim. As citações aparecem no fim.</p>
          {chegando && <div className="mt-4 opacity-80"><Texto texto={chegando} /></div>}
        </section>
      )}

      {!escrevendo && versao === null && (
        <section className={cartao}>
          <h2 className="font-heading text-xl font-semibold">Escrever a página</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">O Claude usa só as fontes desta página. O que não estiver nelas sai como “[sem fonte]”.</p>
          {gerar("Escrever a página", "default")}
        </section>
      )}

      {!escrevendo && versao !== null && edicao !== null && (
        <section className={cartao}>
          <label className="block font-medium">
            Texto da página
            <Textarea value={edicao} onChange={(e) => setEdicao(e.target.value)} maxLength={40_000} disabled={salvando} className="mt-1.5 max-h-[70vh] min-h-80 font-mono font-normal" />
          </label>
          <p className="mt-2 text-sm text-muted-foreground">## é título de seção, ** é negrito e | separa as colunas da tabela. [1] aponta para a citação 1: deixe-a junto da frase que ela sustenta. Ao salvar, os números podem mudar.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button type="button" className={grande} disabled={salvando} onClick={() => agir(() => salvarTexto(slug, versao, edicao), "Texto salvo.")}>Salvar texto</Button>
            <Button type="button" variant="outline" className={grande} disabled={salvando} onClick={() => setEdicao(null)}>Cancelar</Button>
          </div>
        </section>
      )}

      {!escrevendo && versao !== null && edicao === null && (
        <>
          <section className={cartao}>
            <p className="max-w-prose text-sm text-muted-foreground">Clique no número de uma citação para ver o trecho da fonte. O destaque marca frase com número e sem fonte.</p>
            <article className="mt-5"><Texto texto={pagina.texto} fontes={trechos.length} citar={setCitada} /></article>
            <Citadas trechos={trechos} citar={setCitada} />
            <div className="mt-6 flex flex-wrap items-center gap-3 border-t pt-5">
              {pagina.estado === "revisao"
                ? <Button type="button" className={grande} disabled={parado} onClick={() => agir(() => aceitar([slug]), "Página aceita.")}>Aceitar</Button>
                : <p className="text-sm">Página aceita. Se você mudar o texto, ela volta para “não revisada”.</p>}
              <Button type="button" variant="outline" className={grande} disabled={parado} onClick={() => { setAviso(""); setEdicao(pagina.texto); }}>Editar texto</Button>
            </div>
          </section>

          {faltas.length > 0 && (
            <section className={cartao}>
              <h2 className="font-heading text-xl font-semibold">O que falta</h2>
              <p className="mt-2 max-w-prose text-sm text-muted-foreground">As fontes desta página não trazem isto. Depois de guardar uma fonte nova, marque-a na estrutura e escreva a página de novo.</p>
              <ul className="mt-3 divide-y">
                {faltas.map((f, i) => (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-3 py-3 [overflow-wrap:anywhere]">
                    <span className="min-w-0 flex-1 basis-60">{f}</span>
                    <Link href={`/cerebro/fontes?procurar=${encodeURIComponent(`${pagina.titulo}: ${f}`)}`} className={buttonVariants({ variant: "outline" })}>Procurar uma fonte<span className="sr-only"> para: {f}</span></Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className={cartao}>
            <h2 className="font-heading text-xl font-semibold">Pedir uma mudança</h2>
            <label className="mt-3 block font-medium">
              O que mudar
              <Textarea value={mudanca} onChange={(e) => setMudanca(e.target.value)} maxLength={maximoDoPedido} disabled={parado} placeholder="Ex.: junte as duas últimas tabelas em uma só" className="mt-1.5 bg-card font-normal" />
            </label>
            {impedimento
              ? <p className="mt-3 text-sm text-error">{impedimento}</p>
              : <p className="mt-3 text-sm">Esta mudança custa, no máximo, <strong>{dolares(custos.revisar)}</strong>. Seu saldo: {dolares(saldo)}. A versão atual fica guardada.</p>}
            <Button type="button" className={`mt-3 ${grande}`} disabled={parado || Boolean(impedimento) || !mudanca.trim()} onClick={() => escrever("revisar")}>Mudar o texto</Button>
          </section>

          <details className={cartao}>
            <summary className="cursor-pointer font-heading text-lg font-semibold">Versões anteriores ({versoes.length - 1})</summary>
            <ul className="mt-3 divide-y">
              {versoes.map((v) => (
                <li key={v.numero} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                  <span>Versão {v.numero}, {ORIGEM[v.origem]}, {v.quando}</span>
                  {v.numero === versao ? <span className="font-medium">Em uso</span> : <Button type="button" variant="outline" disabled={parado} onClick={() => agir(() => voltar(slug, v.numero), `A página voltou à versão ${v.numero}.`)}>Voltar à versão {v.numero}</Button>}
                </li>
              ))}
            </ul>
          </details>

          <details className={cartao}>
            <summary className="cursor-pointer font-heading text-lg font-semibold">Escrever de novo</summary>
            <p className="mt-2 max-w-prose text-sm text-muted-foreground">Começa do zero, com as fontes e as regras de agora. A versão atual fica guardada.</p>
            {gerar("Escrever de novo", "outline")}
          </details>
        </>
      )}

      {citada !== null && <Painel key={citada} numero={citada} trecho={trechos[citada - 1] ?? null} fechar={() => setCitada(null)} />}
    </>
  );
}

// As fontes citadas, cada uma com os seus números.
function Citadas({ trechos, citar }: { trechos: (Trecho | null)[]; citar: (n: number) => void }) {
  const porFonte = Map.groupBy(trechos.map((t, i) => ({ t, n: i + 1 })), ({ t }) => (t ? `${t.titulo} · ${t.tipo}` : "Fonte retirada"));
  if (!porFonte.size) return null;
  return (
    <section className="mt-8 border-t pt-5">
      <h2 className="font-heading text-lg font-semibold">Fontes citadas</h2>
      <ul className="mt-3 space-y-2 text-sm">
        {[...porFonte].map(([nome, citacoes]) => (
          <li key={nome} className="[overflow-wrap:anywhere]">
            {nome}{" "}
            {citacoes.map(({ n }) => <button key={n} type="button" aria-label={`Ver o trecho ${n}`} onClick={() => citar(n)} className="ml-1 cursor-pointer rounded-sm px-0.5 text-primary underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">[{n}]</button>)}
          </li>
        ))}
      </ul>
    </section>
  );
}
