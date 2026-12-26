"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Texto } from "@/components/texto";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Trecho } from "@/lib/cerebro-texto";
import { trechoQueMudou, type Diferenca } from "@/lib/comparar";
import type { Gerada } from "@/lib/escrita";
import { dolares } from "@/lib/formato";
import type { Contradicao, Item, Proposta } from "@/lib/nova-fonte";
import { enviar, Erro, useAcao } from "../../acao";
import { Painel } from "../../paginas/[slug]/painel";
import { useEspera } from "../../paginas/pedir";
import { concluir } from "./acoes";

type PropostaNaTela = { id: string; situacao: Proposta["situacao"]; texto: string; diferencas: Diferenca[]; trechosAntes: (Trecho | null)[]; trechos: (Trecho | null)[] };
type ItemNaTela = Omit<Item, "proposta"> & { proposta?: PropostaNaTela };
type Props = { id: string; aberta: boolean; gerando: boolean; fonte: string | null; comentario: string; fora: string[]; contradicoes: Contradicao[]; saldo: number; maximoDoComentario: number; itens: ItemNaTela[]; exemplo?: boolean };
type Citar = (citada: { numero: number; trecho: Trecho | null }) => void;

const grande = "h-11 px-6 text-base";
const cartao = "mt-8 rounded-lg border bg-card p-6 [overflow-wrap:anywhere]";
const nomeDe = (i: Pick<Item, "slug" | "titulo">) => (i.slug ? i.titulo : `${i.titulo} (página nova)`);
const RESULTADO: Record<Proposta["situacao"], string> = { espera: "Sem decisão", aceita: "Aceita", recusada: "Recusada", vencida: "Perdeu a validade: a página mudou depois da proposta" };

// ---- Antes e agora ----

// O trecho em texto corrido: sem a marcação do Markdown, e com [n] abrindo a fonte.
function Corrido({ texto, trechos, citar }: { texto: string; trechos: (Trecho | null)[]; citar: Citar }) {
  const limpo = texto.replace(/^[ \t]*(?:#{1,6}|[-*])[ \t]+/gm, "").replace(/\*\*/g, "").replace(/\[([^[\]]+)\]\([^()\s]*\)/g, "$1").replace(/^[ \t]*\|[ \t]*|[ \t]*\|[ \t]*$/gm, "").replace(/[ \t]*\|[ \t]*/g, " · ");
  return limpo.split(/(\[\d+\])/).map((parte, i) => {
    const n = Number(/^\[(\d+)\]$/.exec(parte)?.[1]);
    if (!n || n > trechos.length) return parte;
    return <button key={i} type="button" aria-label={`Fonte ${n}`} onClick={() => citar({ numero: n, trecho: trechos[n - 1] })} className="cursor-pointer rounded-sm px-0.5 text-primary underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">{parte}</button>;
  });
}

function Lado({ rotulo, comeco, meio, fim, trechos, citar }: { rotulo: string; comeco: string; meio: string; fim: string; trechos: (Trecho | null)[]; citar: Citar }) {
  const parte = (texto: string) => <Corrido texto={texto} trechos={trechos} citar={citar} />;
  return (
    <div className="rounded-lg border p-4">
      <p className="text-sm font-semibold">{rotulo}</p>
      <p className="mt-1.5 whitespace-pre-wrap">{parte(comeco)}{meio && <strong className="font-semibold underline decoration-2 underline-offset-4">{parte(meio)}</strong>}{parte(fim)}</p>
    </div>
  );
}

function Diferencas({ p, citar }: { p: PropostaNaTela; citar: Citar }) {
  if (!p.diferencas.length) return <p className="mt-3 text-muted-foreground">O texto não muda. Só as citações podem ter mudado.</p>;
  return (
    <ul className="mt-4 space-y-5">
      {p.diferencas.map((d, i) => {
        if (d.tipo === "entrou") return <li key={i}><Lado rotulo="Entrou" comeco={d.depois.trim()} meio="" fim="" trechos={p.trechos} citar={citar} /></li>;
        if (d.tipo === "saiu") return <li key={i}><Lado rotulo="Saiu" comeco={d.antes.trim()} meio="" fim="" trechos={p.trechosAntes} citar={citar} /></li>;
        const t = trechoQueMudou(d.antes, d.depois);
        return (
          <li key={i} className="grid gap-3 md:grid-cols-2">
            <Lado rotulo="Antes dizia" comeco={t.comeco} meio={t.antes} fim={t.fim} trechos={p.trechosAntes} citar={citar} />
            <Lado rotulo="Agora diz" comeco={t.comeco} meio={t.depois} fim={t.fim} trechos={p.trechos} citar={citar} />
          </li>
        );
      })}
    </ul>
  );
}

function PropostaDaPagina({ item, citar, base, children }: { item: ItemNaTela; citar: Citar; base?: string; children: ReactNode }) {
  const p = item.proposta!, titulo = `titulo-${item.chave}`;
  const inteira = <Texto base={base} texto={p.texto} fontes={p.trechos.length} citar={(n) => citar({ numero: n, trecho: p.trechos[n - 1] ?? null })} />;
  return (
    <article aria-labelledby={titulo} className="mt-4 rounded-lg border bg-card p-6 [overflow-wrap:anywhere]">
      <h3 id={titulo} className="font-heading text-lg font-semibold">{nomeDe(item)}</h3>
      <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{item.slug ? item.porque : item.pergunta}</p>
      {item.slug ? (
        <>
          <Diferencas p={p} citar={citar} />
          <details className="mt-4">
            <summary className="cursor-pointer font-medium text-primary">Ver a página inteira</summary>
            <div className="mt-2 border-t pt-2">{inteira}</div>
          </details>
        </>
      ) : <div className="mt-2">{inteira}</div>}
      {children}
    </article>
  );
}

// ---- Contradições ----

const deOnde = (fontes: string[]) => (fontes.length ? `Fonte: ${fontes.join("; ")}.` : "Sem fonte citada.");
const Contradicoes = ({ lista, fonte }: { lista: Contradicao[]; fonte: string }) => (
  <section aria-labelledby="contradicoes" className={cartao}>
    <h2 id="contradicoes" className="font-heading text-xl font-semibold">Contradições</h2>
    <p className="mt-2 max-w-prose text-muted-foreground">A fonte nova diz o contrário do que está escrito. Confira nas duas fontes antes de decidir.</p>
    <ul className="mt-4 space-y-4">
      {lista.map((c, i) => (
        <li key={i} className="border-l-4 border-error pl-4">
          <p><span className="font-semibold">Está escrito em {c.titulo}:</span> “{c.trecho}”. <span className="text-sm text-muted-foreground">{deOnde(c.fontes)}</span></p>
          <p className="mt-1.5"><span className="font-semibold">A fonte nova diz:</span> “{c.novo}” <span className="text-sm text-muted-foreground">{deOnde([fonte])}</span></p>
        </li>
      ))}
    </ul>
  </section>
);

// ---- Tela ----

export function Mudancas({ id, aberta, gerando, fonte, comentario, fora, contradicoes, saldo, maximoDoComentario, itens, exemplo = false }: Props) {
  const router = useRouter();
  const [desmarcadas, setDesmarcadas] = useState<string[]>([]);
  const [agora, setAgora] = useState<string | null>(null); // o título da proposta pedida nesta aba
  const [falha, setFalha] = useState("");
  const [aviso, setAviso] = useState("");
  const [decisoes, setDecisoes] = useState<Record<string, boolean>>({});
  const [meu, setMeu] = useState("");
  const [citada, setCitada] = useState<Parameters<Citar>[0] | null>(null);
  const { erro, ocupado, fazer } = useAcao();
  const escrevendo = agora !== null || gerando, parado = escrevendo || ocupado;
  useEspera(gerando && agora === null);

  const semProposta = itens.filter((i) => !i.proposta || i.proposta.situacao === "vencida");
  const escolhidas = semProposta.filter((i) => !desmarcadas.includes(i.chave));
  const emEspera = itens.filter((i) => i.proposta?.situacao === "espera");
  const faltaDecidir = emEspera.filter((i) => !(i.proposta!.id in decisoes));
  const jaDecididas = itens.filter((i) => i.proposta?.situacao === "aceita" || i.proposta?.situacao === "recusada");
  const total = escolhidas.reduce((n, i) => n + i.custo, 0);

  async function escrever() {
    setFalha(""); setAviso("");
    const avisos: string[] = [];
    for (const i of escolhidas) {
      setAgora(nomeDe(i));
      const r = await enviar<Gerada>(`/cerebro/mudancas/${id}/propor`, { chave: i.chave });
      router.refresh();
      if (!r.ok) { setFalha(r.aviso); break; }
      if (r.aviso) avisos.push(r.aviso);
    }
    setAviso(avisos.join(" "));
    setAgora(null);
  }
  const terminar = (quais: ItemNaTela[]) => { setFalha(""); setAviso(""); fazer(() => concluir(id, quais.map((i) => ({ propostaId: i.proposta!.id, aceitar: decisoes[i.proposta!.id] })), meu)); };

  if (!aberta) return (
    <>
      <section className={cartao}>
        <p role="status" className="font-medium">Mudança concluída.</p>
        <ul className="mt-3 divide-y">
          {itens.map((i) => <li key={i.chave} className="py-2"><span className="font-medium">{nomeDe(i)}:</span> {i.proposta ? RESULTADO[i.proposta.situacao] : "Ficou como estava"}</li>)}
        </ul>
        {comentario && <p className="mt-4 whitespace-pre-wrap"><span className="font-medium">{exemplo ? "Comentário do professor:" : "Seu comentário:"}</span> {comentario}</p>}
        {!exemplo && <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/cerebro/paginas" className={buttonVariants({ className: grande })}>Ver as páginas</Link>
          <Link href={fonte === null ? "/cerebro/revisar" : "/cerebro/nova-fonte"} className={buttonVariants({ variant: "outline", className: grande })}>{fonte === null ? "Voltar à revisão" : "Incluir outra fonte"}</Link>
        </div>}
      </section>
      {fonte !== null && contradicoes.length > 0 && <Contradicoes lista={contradicoes} fonte={fonte} />}
      {itens.filter((i) => i.proposta).length > 0 && (
        <section className="mt-10">
          <h2 className="font-heading text-xl font-semibold">O que foi proposto</h2>
          {itens.filter((i) => i.proposta).map((i) => <PropostaDaPagina key={i.chave} item={i} citar={setCitada} base={exemplo ? "/cerebro/exemplo/paginas" : undefined}><p className="mt-4 border-t pt-4 font-medium">{RESULTADO[i.proposta!.situacao]}</p></PropostaDaPagina>)}
        </section>
      )}
      {citada && <Painel {...citada} fechar={() => setCitada(null)} />}
    </>
  );

  return (
    <>
      <p className="mt-4 max-w-prose text-muted-foreground">Nada muda nas páginas até você decidir. Se sair desta tela, você volta a ela pela entrada do cérebro.</p>
      <Erro texto={falha || erro} />
      {aviso && <p role="status" className="mt-4 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">{aviso}</p>}
      {fonte !== null && contradicoes.length > 0 && <Contradicoes lista={contradicoes} fonte={fonte} />}

      {escrevendo && (
        <section className={cartao} aria-busy="true">
          <p role="status" className="font-medium">{agora ? `Escrevendo a proposta de ${agora}...` : "O Claude está escrevendo uma proposta. Ela aparece aqui quando terminar."}</p>
          <p className="mt-1 text-sm text-muted-foreground">Uma página por vez. Deixe esta tela aberta: se fechar, a que já começou termina, e você continua daqui depois.</p>
        </section>
      )}

      {semProposta.length > 0 && !escrevendo && (
        <section aria-labelledby="plano" className={cartao}>
          <h2 id="plano" className="font-heading text-xl font-semibold">{emEspera.length || jaDecididas.length ? "Ainda sem proposta" : "O que mudaria"}</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">Desmarque as páginas em que você não quer mexer.</p>
          <ul className="mt-4 divide-y rounded-lg border">
            {semProposta.map((i) => (
              <li key={i.chave} className="flex items-start gap-3 px-4 py-3">
                <input type="checkbox" aria-label={nomeDe(i)} disabled={parado} checked={!desmarcadas.includes(i.chave)} onChange={(e) => setDesmarcadas((d) => (e.target.checked ? d.filter((c) => c !== i.chave) : [...d, i.chave]))} className="mt-1 size-4 shrink-0 accent-primary focus-visible:ring-3 focus-visible:ring-ring/50" />
                <div className="min-w-0">
                  <p className="font-medium">{nomeDe(i)}</p>
                  {!i.slug && <p className="text-sm">{i.pergunta}</p>}
                  <p className="text-sm whitespace-pre-line text-muted-foreground">{i.porque} Até {dolares(i.custo)}.</p>
                  {i.proposta && <p className="mt-1 text-sm font-medium text-error">A página mudou depois da proposta. Peça outra.</p>}
                </div>
              </li>
            ))}
          </ul>
          {fora.length > 0 && <p className="mt-3 text-sm">O limite é de 10 páginas por vez. Ficaram de fora: {fora.join("; ")}.</p>}
          {escolhidas.length > 0 && <p className="mt-4 text-sm">{escolhidas.length === 1 ? "Esta proposta custa," : `Estas ${escolhidas.length} propostas custam, juntas,`} no máximo, <strong>{dolares(total)}</strong>. Seu saldo: {dolares(saldo)}.{total > saldo && " O saldo pode não dar para todas: o app escreve as que couberem."}</p>}
          <div className="mt-3 flex flex-wrap gap-3">
            <Button type="button" disabled={parado || !escolhidas.length} onClick={escrever} className={grande}>{!escolhidas.length ? "Escrever propostas" : escolhidas.length === 1 ? "Escrever 1 proposta" : `Escrever ${escolhidas.length} propostas`}</Button>
            {!emEspera.length && <Button type="button" variant="outline" disabled={parado} onClick={() => { if (confirm("Terminar esta mudança? O que não foi decidido fica como está.")) terminar([]); }} className={grande}>{jaDecididas.length ? "Terminar sem estas" : "Terminar sem mudar nada"}</Button>}
          </div>
        </section>
      )}

      {emEspera.length > 0 && (
        <section className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-xl font-semibold">Propostas</h2>
            <Button type="button" variant="outline" disabled={parado} onClick={() => setDecisoes((d) => ({ ...d, ...Object.fromEntries(emEspera.map((i) => [i.proposta!.id, true])) }))} className={grande}>Aceitar todas</Button>
          </div>
          {emEspera.map((i) => {
            const { id: proposta } = i.proposta!;
            return (
              <PropostaDaPagina key={i.chave} item={i} citar={setCitada}>
                <fieldset disabled={parado} className="mt-5 border-t pt-4">
                  <legend className="sr-only">O que fazer com {nomeDe(i)}</legend>
                  <div className="flex flex-wrap gap-2">
                    {([["Aceitar", true], ["Recusar", false]] as const).map(([rotulo, valor]) => (
                      <label key={rotulo} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 hover:bg-muted has-checked:border-primary has-checked:bg-primary-fixed has-checked:text-on-primary-fixed">
                        <input type="radio" name={`decisao-${proposta}`} checked={decisoes[proposta] === valor} onChange={() => setDecisoes((d) => ({ ...d, [proposta]: valor }))} className="size-4 accent-primary" />{rotulo}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </PropostaDaPagina>
            );
          })}
          <div className={cartao}>
            <label className="block font-medium">
              O que isto muda para você? <span className="font-normal text-muted-foreground">(opcional)</span>
              <Textarea value={meu} onChange={(e) => setMeu(e.target.value)} maxLength={maximoDoComentario} disabled={parado} className="mt-1.5 bg-card font-normal" />
            </label>
            <p className="mt-2 text-sm text-muted-foreground">O comentário vai para o registro, como você escrever. O Claude não lê.</p>
            {faltaDecidir.length > 0 && <p role="status" className="mt-4 text-sm font-medium">Falta decidir: {faltaDecidir.map((i) => i.titulo).join("; ")}.</p>}
            {semProposta.length > 0 && !faltaDecidir.length && <p className="mt-4 text-sm">Concluir termina a mudança. Ficam como estão: {semProposta.map((i) => i.titulo).join("; ")}.</p>}
            <Button type="button" disabled={parado || faltaDecidir.length > 0} onClick={() => terminar(emEspera)} className={`mt-4 ${grande}`}>{ocupado ? "Salvando..." : "Concluir"}</Button>
          </div>
        </section>
      )}
      {citada && <Painel {...citada} fechar={() => setCitada(null)} />}
    </>
  );
}
