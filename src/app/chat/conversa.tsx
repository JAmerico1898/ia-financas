"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import ReactMarkdown from "react-markdown";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Pergunta, Resposta } from "@/lib/chat";
import { dolares } from "@/lib/formato";
import { Erro, useAcao } from "../cerebro/acao";
import { guardar } from "./acoes";

type Props = { perguntas: Pergunta[]; respondendo: string | null; podePerguntar: boolean; custo: number; saldo: number };
const MAXIMO = 500;
const CAIU = "A conexão caiu. O Claude pode ainda estar respondendo: espere um pouco antes de perguntar de novo.";

export function Conversa({ perguntas, respondendo, podePerguntar, custo, saldo }: Props) {
  const router = useRouter();
  const [pergunta, setPergunta] = useState("");
  const [enviada, setEnviada] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [atualizando, atualizar] = useTransition();
  const emAndamento = enviada ?? respondendo;
  const parado = emAndamento !== null || atualizando;

  // Pergunta feita em outra aba, ou antes de recarregar: confere até terminar.
  const emOutroLugar = respondendo !== null && enviada === null;
  useEffect(() => {
    if (!emOutroLugar) return;
    const relogio = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(relogio);
  }, [emOutroLugar, router]);

  async function perguntar() {
    setErro("");
    setEnviada(pergunta);
    try {
      const r = await fetch("/chat/perguntar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pergunta }) });
      if (!r.ok) throw new Error(r.status === 401 ? "Sua sessão terminou. Entre de novo." : "O app não respondeu. Recarregue a página e tente de novo.");
      const fim = await r.json() as Resposta;
      if (fim.ok) setPergunta("");
      else setErro(fim.aviso);
    } catch (e) {
      setErro(e instanceof TypeError || e instanceof SyntaxError ? CAIU : (e as Error).message);
    }
    atualizar(() => { router.refresh(); setEnviada(null); });
  }

  return (
    <>
      {podePerguntar && (
        <section className="mt-8 rounded-lg border bg-card p-6">
          <label className="block font-medium">
            Sua pergunta
            <Textarea value={pergunta} onChange={(e) => setPergunta(e.target.value)} maxLength={MAXIMO} disabled={parado} aria-describedby="sobre-a-pergunta" className="mt-1.5 font-normal" />
          </label>
          <p id="sobre-a-pergunta" className="mt-2 text-sm text-muted-foreground">Até {MAXIMO} caracteres. O Claude vê também as três últimas perguntas e respostas.</p>
          <p className="mt-4 text-sm">Cada pergunta pode custar, no máximo, <strong>{dolares(custo)}</strong>. Seu saldo: {dolares(saldo)}.</p>
          <Button type="button" className="mt-3 h-11 px-6 text-base" disabled={parado || !pergunta.trim()} onClick={perguntar}>Perguntar</Button>
        </section>
      )}

      {erro && <p role="alert" className="mt-6 rounded-lg bg-error-container p-3 text-sm text-on-error-container">{erro}</p>}

      <section aria-label="Conversa" className="mt-8 space-y-4">
        {emAndamento !== null && (
          <article className="rounded-lg border bg-card p-6" aria-busy="true">
            <h2 className="font-medium break-words">{emAndamento}</h2>
            <p role="status" className="mt-3 text-muted-foreground">Lendo sua wiki... Se você sair desta tela, a resposta será salva.</p>
          </article>
        )}
        {perguntas.map((p) => <Respondida key={p.id} p={p} />)}
      </section>
    </>
  );
}

// "Guardar na wiki": a resposta vira uma página, com o título que o aluno der.
function Guardar({ p }: { p: Pergunta }) {
  const [aberto, setAberto] = useState(false);
  const [titulo, setTitulo] = useState("");
  const { erro, ocupado, fazer } = useAcao();
  if (p.guardada) return <p role="status" className="mt-5 text-sm">Guardada na wiki. <Link href={`/cerebro/paginas/${p.guardada}`} className="text-primary underline underline-offset-4">Ver a página</Link></p>;
  if (!aberto) return <Button type="button" variant="outline" className="mt-5" onClick={() => setAberto(true)}>Guardar na wiki<span className="sr-only"> a resposta de: {p.pergunta}</span></Button>;
  return (
    <form className="mt-5 border-t pt-4" onSubmit={(e) => { e.preventDefault(); fazer(() => guardar(p.id, titulo)); }}>
      <label className="block text-sm font-medium">
        Título da página
        <Input autoFocus value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} disabled={ocupado} className="mt-1.5 h-11 bg-card font-normal" />
      </label>
      <p className="mt-2 text-sm text-muted-foreground">A resposta vira uma página não revisada, com links para as páginas usadas e as fontes delas. Não gasta saldo.</p>
      <Erro texto={erro} />
      <div className="mt-3 flex flex-wrap gap-3">
        <Button type="submit" disabled={ocupado || !titulo.trim()}>{ocupado ? "Guardando..." : "Guardar"}</Button>
        <Button type="button" variant="outline" disabled={ocupado} onClick={() => setAberto(false)}>Cancelar</Button>
      </div>
    </form>
  );
}

function Respondida({ p }: { p: Pergunta }) {
  const paginas = p.paginas.map((x) => (
    <li key={x.id}>
      {x.endereco ? <Link href={x.endereco} className="text-primary underline underline-offset-4">{x.titulo}</Link> : `${x.titulo} (página retirada da lista)`}
      {p.tipo === "wiki" && !x.revisada && <span className="ml-2 inline-block rounded-full bg-primary-fixed px-3 py-1 text-xs font-medium text-on-primary-fixed">página não revisada</span>}
    </li>
  ));
  return (
    <article className="rounded-lg border bg-card p-6">
      <h2 className="font-medium break-words">{p.pergunta}</h2>
      {p.tipo === "wiki" ? (
        <>
          {/* Só texto: link escrito pelo Claude não aparece como link. */}
          <div className="mt-3 space-y-3 break-words [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">
            <ReactMarkdown allowedElements={["p", "ul", "ol", "li", "strong", "em", "br"]} unwrapDisallowed skipHtml>{p.texto}</ReactMarkdown>
          </div>
          <h3 className="mt-5 text-sm font-medium">Páginas usadas</h3>
          <ul className="mt-1 space-y-1.5 text-sm">{paginas}</ul>
          <Guardar p={p} />
        </>
      ) : (
        <>
          <p className="mt-3">Isso não está na sua wiki.</p>
          {p.tipo === "sem-apoio" ? <p className="mt-2 text-sm text-muted-foreground">O Claude respondeu sem citar nenhuma página, e a resposta foi descartada. Se o tema está na wiki, pergunte de outro jeito.</p>
            : paginas.length ? <div className="mt-2 text-sm"><p>O tema caberia nesta página:</p><ul className="mt-1">{paginas}</ul></div>
              : <p className="mt-2 text-sm text-muted-foreground">O tema também não cabe em nenhuma página dela.</p>}
          <Link href={`/cerebro/fontes?procurar=${encodeURIComponent(p.pergunta)}`} className={buttonVariants({ variant: "outline", className: "mt-4" })}>Procurar uma fonte<span className="sr-only"> para: {p.pergunta}</span></Link>
        </>
      )}
      {p.avisos.map((a) => <p key={a} className="mt-4 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">{a}</p>)}
    </article>
  );
}
