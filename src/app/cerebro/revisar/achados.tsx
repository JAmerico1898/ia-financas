"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { dolares } from "@/lib/formato";
import type { AchadoNaTela, revisar } from "@/lib/revisar";
import { enviar, Erro, useAcao } from "../acao";
import { corrigirMarcados } from "./acoes";

const grande = "h-11 px-6 text-base";
const cartao = "mt-8 rounded-lg border bg-card p-6 [overflow-wrap:anywhere]";

export function Pedir({ custo, saldo, jaFeita }: { custo: number; saldo: number; jaFeita: boolean }) {
  const router = useRouter();
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState("");
  async function pedir() {
    setLendo(true); setErro("");
    const r = await enviar<Awaited<ReturnType<typeof revisar>>>("/cerebro/revisar/pedir", {});
    if (!r.ok) setErro(r.aviso);
    setLendo(false);
    router.refresh();
  }
  return (
    <section className={cartao} aria-busy={lendo}>
      {lendo ? <p role="status" className="font-medium">O Claude está lendo a sua wiki inteira. Leva cerca de um minuto. Se você sair desta tela, a revisão será salva mesmo assim.</p> : (
        <>
          <p className="text-sm">Revisar custa, no máximo, <strong>{dolares(custo)}</strong>. Seu saldo: {dolares(saldo)}.</p>
          <Button type="button" variant={jaFeita ? "outline" : "default"} onClick={pedir} className={`mt-3 ${grande}`}>{jaFeita ? "Revisar de novo" : "Revisar meu cérebro"}</Button>
        </>
      )}
      <Erro texto={erro} />
    </section>
  );
}

function Item({ a, marcado, travado, marcar }: { a: AchadoNaTela; marcado: boolean; travado: boolean; marcar: (sim: boolean) => void }) {
  const nome = `${a.trechos.map((t) => t.titulo).join(" e ")}: ${a.trechos[0]?.trecho || a.sugestao}`;
  return (
    <li className="flex items-start gap-3 px-4 py-4">
      {a.corrigivel ? <input type="checkbox" aria-label={nome} checked={marcado} disabled={travado} onChange={(e) => marcar(e.target.checked)} className="mt-1 size-4 shrink-0 accent-primary focus-visible:ring-3 focus-visible:ring-ring/50" /> : <span aria-hidden className="size-4 shrink-0" />}
      <div className="min-w-0 flex-1">
        <ul className="space-y-1.5">
          {a.trechos.map((t, i) => (
            <li key={i}>
              {t.slug ? <Link href={`/cerebro/paginas/${t.slug}`} className="font-medium text-primary underline underline-offset-4">{t.titulo}</Link> : <span className="font-medium">{t.titulo}</span>}
              {t.trecho && <>: “{t.trecho}”</>}
              {t.fontes.length > 0 && <span className="text-sm text-muted-foreground"> Fonte: {t.fontes.join("; ")}.</span>}
            </li>
          ))}
        </ul>
        {a.fontes.length > 0 && <p className="mt-1.5 text-sm"><span className="font-medium">Fonte mais nova:</span> {a.fontes.join("; ")}</p>}
        {a.nova && <p className="mt-1.5 text-sm"><span className="font-medium">Página que falta:</span> {a.nova.titulo}. {a.nova.pergunta}</p>}
        {a.sugestao && <p className="mt-1.5 text-sm text-muted-foreground">{a.sugestao}</p>}
        {a.mudou ? <p className="mt-1.5 text-sm font-medium">A página mudou depois da revisão, e este item já não vale.</p>
          : a.busca && <Link href={`/cerebro/fontes?procurar=${encodeURIComponent(a.busca)}`} className={buttonVariants({ variant: "outline", className: "mt-3" })}>Procurar uma fonte<span className="sr-only"> para: {a.busca}</span></Link>}
      </div>
    </li>
  );
}

export function Achados({ grupos, travado }: { grupos: { titulo: string; achados: AchadoNaTela[] }[]; travado: boolean }) {
  const [marcados, setMarcados] = useState<number[]>([]);
  const { erro, ocupado, fazer } = useAcao();
  const corrigiveis = grupos.flatMap((g) => g.achados).filter((a) => a.corrigivel).map((a) => a.id);
  const valem = marcados.filter((id) => corrigiveis.includes(id));
  return (
    <>
      {grupos.map((g) => (
        <section key={g.titulo} aria-label={g.titulo} className="mt-6">
          <h3 className="font-heading text-lg font-semibold">{g.titulo} <span className="font-normal text-muted-foreground">({g.achados.length})</span></h3>
          <ul className="mt-2 divide-y rounded-lg border bg-card [overflow-wrap:anywhere]">
            {g.achados.map((a) => <Item key={a.id} a={a} travado={travado || ocupado} marcado={valem.includes(a.id)} marcar={(sim) => setMarcados((m) => (sim ? [...m, a.id] : m.filter((id) => id !== a.id)))} />)}
          </ul>
        </section>
      ))}
      {corrigiveis.length > 0 && !travado && (
        <section className={cartao}>
          <p className="max-w-prose text-muted-foreground">Marque o que você quer corrigir. A próxima tela mostra o custo e, depois, o antes e o agora de cada página. Nada muda até você aceitar.</p>
          <Erro texto={erro} />
          <Button type="button" disabled={ocupado || !valem.length} onClick={() => fazer(() => corrigirMarcados(valem))} className={`mt-4 ${grande}`}>{ocupado ? "Preparando..." : !valem.length ? "Corrigir os marcados" : valem.length === 1 ? "Corrigir 1 item" : `Corrigir ${valem.length} itens`}</Button>
        </section>
      )}
    </>
  );
}
