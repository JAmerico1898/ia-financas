"use client";

import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Texto } from "@/components/texto";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { dolares } from "@/lib/formato";
import type { Modo, Pagina, Versao } from "@/lib/wiki";
import { salvarConclusao, salvarTexto, voltarVersao } from "./acoes";

type Props = {
  chave: string; proxima: { nome: string; endereco: string } | null; dossie: boolean; pagina: Pagina | null; promptDaAula: string; regras: string; custos: Record<Modo, number>; saldo: number;
  versoes: { numero: number; origem: Versao["origem"]; quando: string }[];
};
const ORIGEM = { gerar: "gerada pelo Claude", revisar: "mudança pedida, sem pesquisar", pesquisar: "pesquisada de novo", editar: "editada por você" };
const MINIMO = 40, MAXIMO = 4000;
const grande = "h-11 px-6 text-base";
const cartao = "mt-8 rounded-lg border bg-card p-6";

export function Trabalho({ chave, proxima, dossie, pagina, promptDaAula, regras, custos, saldo, versoes }: Props) {
  const router = useRouter();
  const [prompt, setPrompt] = useState(pagina?.prompt ?? promptDaAula);
  const [mudanca, setMudanca] = useState("");
  const [conclusao, setConclusao] = useState(pagina?.conclusao ?? "");
  const [edicao, setEdicao] = useState<string | null>(null); // null: lendo
  const [chegando, setChegando] = useState<{ texto: string; buscando: boolean } | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, salvar] = useTransition();

  const versao = pagina?.versao ?? null;
  const ocupado = chegando !== null || Boolean(pagina?.gerando);
  const parado = ocupado || salvando;
  const letras = conclusao.replace(/\s+/g, " ").trim().length;
  const conclusaoSalva = conclusao.replace(/\s+/g, " ").trim() === (pagina?.conclusao ?? "");

  // Geração começada em outra aba, ou antes de recarregar: confere até terminar.
  const emOutroLugar = Boolean(pagina?.gerando) && chegando === null;
  useEffect(() => {
    if (!emOutroLugar) return;
    const relogio = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(relogio);
  }, [emOutroLugar, router]);

  async function chamarClaude(modo: Modo, pedido: string) {
    setErro(""); setAviso("");
    setChegando({ texto: "", buscando: modo !== "revisar" });
    try {
      const r = await fetch(`/wiki/${chave}/gerar`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ modo, pedido }) });
      if (!r.ok || !r.body) throw new Error(r.status === 401 ? "Sua sessão terminou. Entre de novo." : "O app não respondeu. Recarregue a página e tente de novo.");
      const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let resto = "", fim: { ok: boolean; aviso?: string } | null = null;
      for (let p = await leitor.read(); !p.done; p = await leitor.read()) {
        const linhas = (resto + p.value).split("\n");
        resto = linhas.pop()!;
        for (const e of linhas.map((l) => JSON.parse(l))) {
          if ("ok" in e) fim = e;
          else if (e.busca) setChegando({ texto: "", buscando: true });
          else setChegando((c) => ({ texto: (c?.texto ?? "") + e.texto, buscando: false }));
        }
      }
      if (!fim) throw new Error("A conexão caiu. O Claude pode ainda estar escrevendo: espere um pouco antes de pedir de novo.");
      if (!fim.ok) setErro(fim.aviso!);
      else { setAviso(fim.aviso ?? "Texto pronto. Agora revise."); setMudanca(""); }
    } catch (e) {
      setErro(e instanceof TypeError ? "A conexão caiu. O Claude pode ainda estar escrevendo: espere um pouco antes de pedir de novo." : (e as Error).message);
    }
    router.refresh();
    setChegando(null);
  }

  const guardar = (acao: () => Promise<string | null>, certo: string) => salvar(async () => {
    setErro(""); setAviso("");
    const problema = await acao().catch(() => "O app não conseguiu salvar. Tente de novo.");
    if (problema) setErro(problema);
    else { setAviso(certo); setEdicao(null); }
  });

  const formularioDoPrompt = (
    <>
      <label className="mt-3 block font-medium">
        Prompt
        <Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={MAXIMO} disabled={parado} className="mt-1.5 bg-card font-normal" />
      </label>
      {prompt !== promptDaAula && <Button type="button" variant="link" className="px-0" disabled={parado} onClick={() => setPrompt(promptDaAula)}>{dossie ? "Voltar ao prompt original" : "Voltar ao prompt da aula"}</Button>}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-primary">Ver as regras que vão sempre junto</summary>
        <pre tabIndex={0} aria-label="Regras que vão sempre junto" className="mt-2 max-h-72 overflow-auto rounded-lg bg-muted p-4 font-sans text-xs whitespace-pre-wrap">{regras}</pre>
      </details>
      <p className="mt-4 text-sm">Esta chamada pode custar, no máximo, <strong>{dolares(custos.gerar)}</strong>. Seu saldo: {dolares(saldo)}. Leva cerca de um minuto.</p>
      <Button type="button" className={`mt-3 ${grande}`} disabled={parado || !prompt.trim()} onClick={() => chamarClaude("gerar", prompt)}>{versao ? "Gerar de novo" : dossie ? "Gerar dossiê" : "Gerar página"}</Button>
    </>
  );

  return (
    <>
      {!versao && <section className={cartao}><h2 className="font-heading text-xl font-semibold">1. Peça ao Claude</h2><p className="mt-2 max-w-prose text-muted-foreground">{dossie ? "O prompt já está pronto. As páginas aprovadas da sua wiki vão junto. Você pode mudá-lo." : "Este é o prompt da aula, preenchido com o seu setor. Você pode mudá-lo."}</p>{formularioDoPrompt}</section>}

      {erro && <p role="alert" className="mt-6 rounded-lg bg-error-container p-3 text-sm text-on-error-container">{erro}</p>}
      {aviso && <p role="status" className="mt-6 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">{aviso}</p>}

      {ocupado && (
        <section className={cartao} aria-busy="true">
          <p role="status" className="font-medium">{chegando === null ? "O Claude está escrevendo esta página. O texto aparece aqui quando terminar." : chegando.buscando ? "Pesquisando na web..." : chegando.texto ? "Escrevendo..." : "Lendo a página..."}</p>
          <p className="mt-1 text-sm text-muted-foreground">Se você sair desta tela, o texto será salvo mesmo assim. As fontes aparecem no fim.</p>
          {chegando?.texto && <div className="mt-4 opacity-80"><Texto texto={chegando.texto} /></div>}
        </section>
      )}

      {versao && !ocupado && (
        <>
          <section className={cartao}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-heading text-xl font-semibold">1. Revise o texto</h2>
              {edicao === null && <Button type="button" variant="outline" disabled={parado} onClick={() => { setErro(""); setAviso(""); setEdicao(pagina!.texto); }}>Editar texto</Button>}
            </div>
            {edicao === null ? (
              <>
                <p className="mt-2 max-w-prose text-sm text-muted-foreground">O destaque marca frase com número e sem fonte: ache a fonte, corrija ou retire. Abra as fontes e confira se dizem o que o texto diz.</p>
                <div className="mt-5"><Texto texto={pagina!.texto} fontes={pagina!.fontes.length} /></div>
                <Fontes pagina={pagina!} />
              </>
            ) : (
              <>
                <label className="mt-3 block font-medium">
                  Texto da página
                  <Textarea value={edicao} onChange={(e) => setEdicao(e.target.value)} maxLength={40_000} disabled={salvando} className="mt-1.5 max-h-[70vh] min-h-80 font-mono font-normal" />
                </label>
                <p className="mt-2 text-sm text-muted-foreground"># é título, ** é negrito e | separa as colunas da tabela. [1] aponta para a fonte 1. Para citar uma fonte sua, cole o endereço completo na frase.</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button type="button" className={grande} disabled={salvando} onClick={() => guardar(() => salvarTexto(chave, versao, edicao), "Texto salvo.")}>Salvar texto</Button>
                  <Button type="button" variant="outline" className={grande} disabled={salvando} onClick={() => { setEdicao(null); setErro(""); }}>Cancelar</Button>
                </div>
              </>
            )}
          </section>

          {edicao === null && (
            <>
              <section className={cartao}>
                <h2 className="font-heading text-xl font-semibold">2. Peça uma mudança, se precisar</h2>
                <label className="mt-3 block font-medium">
                  O que mudar
                  <Textarea value={mudanca} onChange={(e) => setMudanca(e.target.value)} maxLength={MAXIMO} disabled={parado} placeholder="Ex.: junte as duas últimas tabelas em uma só" className="mt-1.5 font-normal" />
                </label>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <Button type="button" className={grande} disabled={parado || !mudanca.trim()} onClick={() => chamarClaude("revisar", mudanca)}>Mudar o texto</Button>
                    <p className="mt-2 text-sm">Até <strong>{dolares(custos.revisar)}</strong>. Usa só as fontes que a página já tem.</p>
                  </div>
                  <div>
                    <Button type="button" variant="outline" className={grande} disabled={parado || !mudanca.trim()} onClick={() => chamarClaude("pesquisar", mudanca)}>Pesquisar de novo</Button>
                    <p className="mt-2 text-sm">Até <strong>{dolares(custos.pesquisar)}</strong>. Busca fontes novas na web.</p>
                  </div>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">Seu saldo: {dolares(saldo)}. A versão atual fica guardada.</p>
              </section>

              {!dossie && <section className={cartao}>
                <h2 className="font-heading text-xl font-semibold">3. Conclua e aprove</h2>
                <label className="mt-3 block font-medium">
                  O que isto muda para quem analisa o setor?
                  <Textarea value={conclusao} onChange={(e) => setConclusao(e.target.value)} maxLength={MAXIMO} disabled={parado} aria-describedby="regra-da-conclusao" className="mt-1.5 font-normal" />
                </label>
                <p id="regra-da-conclusao" className="mt-2 text-sm text-muted-foreground">Escreva com as suas palavras; o Claude não vê nem avalia esta resposta. {letras < MINIMO ? `Para aprovar, faltam ${MINIMO - letras} caracteres.` : "Tamanho suficiente para aprovar."}</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button type="button" className={grande} disabled={parado || letras < MINIMO || (pagina!.estado === "aprovada" && conclusaoSalva)} onClick={() => guardar(() => salvarConclusao(chave, versao, conclusao, true), "Página aprovada.")}>Aprovar página</Button>
                  <Button type="button" variant="outline" className={grande} disabled={parado || conclusaoSalva} onClick={() => guardar(() => salvarConclusao(chave, versao, conclusao, false), "Conclusão salva. A página ainda não está aprovada.")}>Salvar sem aprovar</Button>
                </div>
                {pagina!.estado === "aprovada" && (
                  <div className="mt-5 rounded-lg bg-primary-fixed p-4 text-on-primary-fixed">
                    <p className="text-sm">Página aprovada. Se você mudar o texto ou a conclusão, ela volta para revisão.</p>
                    {proxima && <Link href={proxima.endereco} className={cn(buttonVariants(), "mt-3 h-auto min-h-11 max-w-full px-6 py-2 text-base whitespace-normal")}>Continuar: {proxima.nome}</Link>}
                  </div>
                )}
              </section>}

              <details className={cartao}>
                <summary className="cursor-pointer font-heading text-lg font-semibold">Versões anteriores ({versoes.length - 1})</summary>
                <ul className="mt-3 divide-y">
                  {versoes.map((v) => (
                    <li key={v.numero} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                      <span>Versão {v.numero}, {ORIGEM[v.origem]}, {v.quando}</span>
                      {v.numero === versao ? <span className="font-medium">Em uso</span> : <Button type="button" variant="outline" disabled={parado} aria-label={`Voltar à versão ${v.numero}`} onClick={() => guardar(() => voltarVersao(chave, v.numero), `A página voltou à versão ${v.numero}.`)}>Voltar a esta</Button>}
                    </li>
                  ))}
                </ul>
              </details>

              <details className={cartao}>
                <summary className="cursor-pointer font-heading text-lg font-semibold">{dossie ? "Prompt deste dossiê" : "Prompt desta página"}</summary>
                <p className="mt-2 max-w-prose text-sm text-muted-foreground">Gerar de novo escreve tudo do zero, com outras buscas{dossie && " e com as páginas aprovadas até agora"}. A versão atual fica guardada.</p>
                {formularioDoPrompt}
              </details>
            </>
          )}
        </>
      )}
    </>
  );
}

function Fontes({ pagina }: { pagina: Pagina }) {
  const citadas = pagina.fontes.map((f, i) => ({ ...f, n: i + 1 })).filter((f) => pagina.texto.includes(`[${f.n}]`));
  if (!citadas.length) return null;
  return (
    <section className="mt-8 border-t pt-5">
      <h3 className="font-heading text-lg font-semibold">Fontes</h3>
      <ol className="mt-3 space-y-2 text-sm">
        {citadas.map((f) => (
          <li key={f.n} id={`fonte-${f.n}`} value={f.n} className="scroll-mt-6 rounded-sm break-words target:bg-primary-fixed">
            [{f.n}] <a href={f.url} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">{f.titulo}</a>
            <span className="text-muted-foreground"> · {new URL(f.url).hostname} · acesso em {f.acesso}</span>
            {f.foraDoAr && <strong className="text-error"> · Este link não abre. Ache outra fonte ou retire a frase.</strong>}
            {f.trechos.length > 0 && <details className="text-muted-foreground"><summary className="cursor-pointer">Trecho que sustenta a frase</summary>{f.trechos.map((t) => <blockquote key={t} className="mt-1 border-l-2 pl-3">{t}</blockquote>)}</details>}
          </li>
        ))}
      </ol>
    </section>
  );
}
