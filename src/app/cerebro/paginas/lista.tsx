"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { dolares } from "@/lib/formato";
import { Erro, useAcao } from "../acao";
import { aceitar } from "./acoes";
import { Estado } from "./estado";
import { pedirPagina, useEspera } from "./pedir";

type Pagina = { slug: string; titulo: string; pergunta: string; estado: "revisao" | "aceita"; temTexto: boolean; escrevendo: boolean; faltas: number; impedimento: string | null; custo: number };
const AO_MESMO_TEMPO = 3;

export function Lista({ paginas, aprovada, saldo }: { paginas: Pagina[]; aprovada: boolean; saldo: number }) {
  const router = useRouter();
  const [trabalhando, setTrabalhando] = useState(false);
  const [agora, setAgora] = useState<string[]>([]); // pedidas nesta aba
  const [avisos, setAvisos] = useState<Record<string, { ok: boolean; texto: string }>>({});
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const { erro, ocupado, fazer } = useAcao();

  const emEscrita = (p: Pagina) => p.escrevendo || agora.includes(p.slug);
  const faltam = paginas.filter((p) => !p.temTexto && !emEscrita(p) && !p.impedimento);
  const total = faltam.reduce((n, p) => n + p.custo, 0);
  const aceitaveis = paginas.filter((p) => p.temTexto && p.estado === "revisao" && !emEscrita(p));
  const escolhidas = aceitaveis.filter((p) => marcadas.includes(p.slug)).map((p) => p.slug);
  useEspera(!trabalhando && paginas.some((p) => p.escrevendo));

  async function escreverTodas() {
    setTrabalhando(true); setAvisos({});
    const fila = [...faltam];
    // Cada página reserva o máximo: com pouco saldo, três juntas seriam recusadas sem motivo.
    const juntas = Math.min(AO_MESMO_TEMPO, Math.max(1, Math.floor(saldo / Math.max(...fila.map((p) => p.custo)))));
    await Promise.all(Array.from({ length: juntas }, async () => {
      for (let p = fila.shift(); p; p = fila.shift()) {
        const { slug } = p;
        setAgora((a) => [...a, slug]);
        const r = await pedirPagina(slug, { modo: "gerar" });
        if (r.caiu) fila.length = 0; // sair da tela também derruba o pedido: sem isto, a próxima página ainda seria pedida, e cobrada
        if (r.aviso) setAvisos((a) => ({ ...a, [slug]: { ok: r.ok, texto: r.aviso! } }));
        router.refresh();
        setAgora((a) => a.filter((s) => s !== slug));
      }
    }));
    setTrabalhando(false);
  }

  return (
    <>
      {aprovada && (trabalhando || faltam.length > 0) && (
        <section className="mt-8 rounded-lg border bg-card p-6" aria-busy={trabalhando}>
          <h2 className="font-heading text-xl font-semibold">Escrever</h2>
          {trabalhando
            ? <p role="status" className="mt-2">Escrevendo, até {AO_MESMO_TEMPO} páginas por vez. Deixe esta tela aberta: se fechar, as que já começaram terminam, e você continua daqui depois.</p>
            : (
              <>
                <p className="mt-2 max-w-prose text-muted-foreground">Você pode escrever todas de uma vez, com esta tela aberta, ou abrir uma página e escrever só ela.</p>
                <p className="mt-3 text-sm">{faltam.length === 1 ? "Esta página custa" : `Estas ${faltam.length} páginas custam, juntas,`} no máximo, <strong>{dolares(total)}</strong>. Seu saldo: {dolares(saldo)}.{total > saldo && " O saldo pode não dar para todas: o app escreve as que couberem."}</p>
                <Button type="button" onClick={escreverTodas} className="mt-3 h-11 px-6 text-base">{faltam.length === paginas.length ? `Escrever todas (${faltam.length})` : faltam.length === 1 ? "Escrever a que falta" : `Escrever as ${faltam.length} que faltam`}</Button>
              </>
            )}
        </section>
      )}

      <section className="mt-10">
        <h2 className="font-heading text-xl font-semibold">Lista</h2>
        {aceitaveis.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button type="button" disabled={ocupado || !escolhidas.length} onClick={() => fazer(() => aceitar(escolhidas), () => setMarcadas([]))} className="h-11 px-5 text-base">{ocupado ? "Aceitando..." : escolhidas.length < 2 ? "Aceitar a marcada" : `Aceitar as ${escolhidas.length} marcadas`}</Button>
            <Button type="button" variant="outline" disabled={ocupado} onClick={() => setMarcadas(aceitaveis.map((p) => p.slug))} className="h-11 px-5 text-base">Marcar todas</Button>
            <p className="text-sm text-muted-foreground">Leia antes de aceitar.</p>
          </div>
        )}
        <Erro texto={erro} />
        <ul className="mt-4 space-y-4">
          {paginas.map((p) => {
            const aviso = avisos[p.slug];
            return (
              <li key={p.slug} className="flex items-start gap-3 rounded-lg border bg-card p-5 [overflow-wrap:anywhere]">
                {aceitaveis.includes(p) && <input type="checkbox" aria-label={`Marcar ${p.titulo}`} disabled={ocupado} checked={marcadas.includes(p.slug)} onChange={(e) => setMarcadas((m) => (e.target.checked ? [...m, p.slug] : m.filter((s) => s !== p.slug)))} className="mt-1.5 size-4 shrink-0 accent-primary focus-visible:ring-3 focus-visible:ring-ring/50" />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-heading text-lg font-semibold"><Link href={`/cerebro/paginas/${p.slug}`} className="text-primary underline-offset-4 hover:underline">{p.titulo}</Link></h3>
                    {emEscrita(p) ? <span role="status" className="text-sm font-medium">Escrevendo...</span> : <Estado temTexto={p.temTexto} estado={p.estado} />}
                  </div>
                  <p className="mt-1">{p.pergunta}</p>
                  {p.faltas > 0 && <p className="mt-2 text-sm text-muted-foreground">{p.faltas === 1 ? "1 trecho sem fonte" : `${p.faltas} trechos sem fonte`}</p>}
                  {!p.temTexto && p.impedimento && <p className="mt-2 text-sm text-error">{p.impedimento}</p>}
                  {aviso && <p role={aviso.ok ? "status" : "alert"} className={`mt-3 rounded-lg p-3 text-sm ${aviso.ok ? "bg-primary-fixed text-on-primary-fixed" : "bg-error-container text-on-error-container"}`}>{aviso.texto}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
