"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PaginaDePdf } from "@/lib/citacoes";
import type { Numero, Qual, Release as Lido, Situacao } from "@/lib/comparaveis";
import { indicadoresDe, type Indicador } from "@/lib/comparaveis-indicadores";
import { alertaDeUnidade, converter, custoMaximo, instrucao, lerPaginas, MAXIMO_DE_LETRAS, MAXIMO_DE_PAGINAS, REGRAS } from "@/lib/comparaveis-leitura";
import type { Empresa } from "@/lib/cvm";
import { dolares } from "@/lib/formato";
import { lerPdf } from "@/lib/pdf";
import { confirmarNumero, corrigirNumero, descartarNumero } from "./acoes";

const SITUACAO: Record<Situacao, [string, string]> = {
  pendente: ["A conferir", "bg-primary-fixed text-on-primary-fixed"],
  confirmado: ["Confirmado", "bg-secondary text-on-secondary"],
  corrigido: ["Corrigido por você", "bg-secondary text-on-secondary"],
  descartado: ["Descartado", "bg-muted text-muted-foreground"],
  ausente: ["Não está no release", "bg-muted text-muted-foreground"],
};
const UNIDADES = ["R$ milhões", "R$ mil", "R$ bilhões"];
const campo = "mt-1.5 h-11 bg-card font-normal";
const comUnidade = (v: number, i: Indicador) => {
  const n = v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  return i.unidade === "x" || i.unidade === "%" ? `${n}${i.unidade}` : i.unidade.startsWith("R$ m") ? `R$ ${n} milhões` : `${n} ${i.unidade}`;
};

export function Release({ empresa, setor, release, saldo }: { empresa: Empresa; setor: string; release: Lido | null; saldo: number }) {
  const router = useRouter();
  const indicadores = indicadoresDe(setor);
  const [pdf, setPdf] = useState<{ nome: string; paginas: PaginaDePdf[] } | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const [escolha, setEscolha] = useState("");
  const [endereco, setEndereco] = useState("");
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  // Leitura começada em outra aba, ou antes de recarregar: confere até terminar.
  const emOutroLugar = Boolean(release?.lendo) && !lendo;
  const ocupado = lendo || emOutroLugar;
  useEffect(() => {
    if (!emOutroLugar) return;
    const relogio = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(relogio);
  }, [emOutroLugar, router]);

  async function abrir(arquivo: File | undefined) {
    setErro(""); setAviso(""); setPdf(null);
    if (!arquivo) return;
    setAbrindo(true);
    const lido = await lerPdf(new Uint8Array(await arquivo.arrayBuffer()));
    setAbrindo(false);
    if (!lido.ok) return setErro(lido.aviso);
    setPdf({ nome: arquivo.name.slice(-200), paginas: lido.paginas });
    setEscolha(`1-${Math.min(lido.paginas.length, MAXIMO_DE_PAGINAS)}`);
  }

  const numeros = pdf ? lerPaginas(escolha, pdf.paginas.length) : [];
  const paginas = pdf && typeof numeros !== "string" ? numeros.map((n) => pdf.paginas[n - 1]) : [];
  const demais = paginas.reduce((n, p) => n + p.texto.length, 0) > MAXIMO_DE_LETRAS;
  const problema = typeof numeros === "string" ? numeros : demais ? "Essas páginas têm texto demais. Escolha menos." : "";

  async function ler() {
    if (!pdf) return;
    setErro(""); setAviso(""); setLendo(true);
    const caiu = "A conexão caiu. O Claude pode ainda estar lendo: espere um pouco antes de pedir de novo.";
    try {
      const r = await fetch("/comparaveis/ler", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ empresa: empresa.codigo, arquivo: pdf.nome, endereco, paginas }) });
      if (!r.ok) throw new Error(r.status === 401 ? "Sua sessão terminou. Entre de novo." : "O app não respondeu. Recarregue a página e tente de novo.");
      const fim = JSON.parse((await r.text()).trim().split("\n").at(-1)!) as { ok?: boolean; aviso?: string };
      if (fim.ok === undefined) throw new Error(caiu);
      if (!fim.ok) setErro(fim.aviso!);
      else { setAviso(fim.aviso ?? "Leitura pronta. Agora confira cada número."); setPdf(null); }
    } catch (e) {
      setErro(e instanceof TypeError || e instanceof SyntaxError ? caiu : (e as Error).message);
    }
    router.refresh();
    setLendo(false);
  }

  const lido = release?.leitura ? release : null;
  const anexar = (
    <>
      <label className="mt-3 block font-medium">
        Release de {empresa.nome}, em PDF
        <Input type="file" accept="application/pdf,.pdf" disabled={ocupado || abrindo} onChange={(e) => abrir(e.target.files?.[0])} className={`${campo} py-2`} />
      </label>
      {abrindo && <p role="status" className="mt-3 text-sm">Abrindo o PDF...</p>}
      {pdf && !ocupado && (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block font-medium">
              Páginas para ler
              <Input value={escolha} onChange={(e) => setEscolha(e.target.value)} maxLength={200} aria-invalid={Boolean(problema)} aria-describedby={`paginas-${empresa.codigo}`} className={campo} />
            </label>
            <label className="block font-medium">
              Endereço do release na internet (opcional)
              <Input type="url" value={endereco} onChange={(e) => setEndereco(e.target.value)} maxLength={1000} placeholder="https://" className={campo} />
            </label>
          </div>
          <p id={`paginas-${empresa.codigo}`} className="mt-2 text-sm text-muted-foreground">O PDF tem {pdf.paginas.length} {pdf.paginas.length === 1 ? "página" : "páginas"}. Escolha até {MAXIMO_DE_PAGINAS}, como em 1-10, 15. Prefira as que trazem EBITDA, dívida e investimentos. O endereço vai para a planilha, como fonte.</p>
          {problema && <p role="alert" className="mt-2 text-sm font-medium text-error">{problema}</p>}
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-primary">Ver o pedido que vai ao Claude</summary>
            <pre tabIndex={0} aria-label="Pedido que vai ao Claude" className="mt-2 max-h-72 overflow-auto rounded-lg bg-muted p-4 font-sans text-xs whitespace-pre-wrap">{REGRAS}{"\n\n"}{instrucao(empresa, indicadores)}</pre>
          </details>
          {!problema && <p className="mt-4 text-sm">Esta chamada pode custar, no máximo, <strong>{dolares(custoMaximo(empresa, indicadores, pdf.nome, paginas))}</strong>. Seu saldo: {dolares(saldo)}. Leva cerca de um minuto.</p>}
          {lido && <p className="mt-2 text-sm font-medium">Ler de novo troca todos os números desta empresa, inclusive os que você já conferiu.</p>}
          <Button type="button" className="mt-3 h-11 px-6 text-base" disabled={Boolean(problema)} onClick={ler}>Ler release</Button>
        </>
      )}
    </>
  );

  return (
    <section className="mt-6 rounded-lg border bg-card p-6" aria-busy={ocupado}>
      <h3 className="font-heading text-lg font-semibold">{empresa.nome}</h3>
      {erro && <p role="alert" className="mt-3 rounded-lg bg-error-container p-3 text-sm text-on-error-container">{erro}</p>}
      {aviso && <p role="status" className="mt-3 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">{aviso}</p>}
      {ocupado && <p role="status" className="mt-3">O Claude está lendo o release. Se você sair desta tela, os números serão salvos mesmo assim.</p>}
      {lido ? (
        <>
          <p className="mt-1 text-sm break-words text-muted-foreground">{lido.arquivo}, {lido.paginas} {lido.paginas === 1 ? "página lida" : "páginas lidas"}</p>
          {!ocupado && <ul className="mt-3 divide-y">{indicadores.map((i) => <Linha key={`${i.id}-${lido.leitura}`} indicador={i} numero={lido.numeros[i.id]} empresa={empresa} leitura={lido.leitura} />)}</ul>}
          {!ocupado && <details className="mt-4"><summary className="cursor-pointer text-sm text-primary">Ler outro arquivo</summary>{anexar}</details>}
        </>
      ) : anexar}
    </section>
  );
}

function Linha({ indicador, numero: n, empresa, leitura }: { indicador: Indicador; numero?: Numero; empresa: Empresa; leitura: number }) {
  const [corrigindo, setCorrigindo] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, salvar] = useTransition();
  if (!n) return <li className="py-4 text-sm"><span className="font-medium">{indicador.nome}</span>: não foi pedido nesta leitura, feita com outro setor. Leia o release de novo para obtê-lo.</li>;

  const q: Qual = { empresa: empresa.codigo, indicador: indicador.id, leitura };
  const guardar = (acao: () => Promise<string | null>) => salvar(async () => {
    const problema = await acao().catch(() => "O app não conseguiu salvar. Tente de novo.");
    setErro(problema ?? "");
    if (!problema) setCorrigindo(false);
  });
  const vale = n.situacao !== "descartado" && n.valor !== null;
  const podeConfirmar = n.valor !== null && n.pagina !== null;
  const alerta = vale && alertaDeUnidade(indicador.id, n.valor!, empresa);
  const rotulo = `${indicador.nome} de ${empresa.nome}`;
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-medium">{indicador.nome}</span>
        {vale && <span className="text-lg font-semibold tabular-nums">{comUnidade(n.valor!, indicador)}</span>}
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${SITUACAO[n.situacao][1]}`}>{SITUACAO[n.situacao][0]}</span>
      </div>
      {n.situacao === "ausente"
        ? n.lido && <p className="mt-1 text-sm text-muted-foreground">O que o Claude achou: {n.lido}</p>
        : <p className="mt-1 text-sm text-muted-foreground">{n.criterio && `Critério: ${n.criterio}. `}{n.lido && `Lido: ${n.lido}. `}{n.pagina && `Página ${n.pagina}.`}</p>}
      {n.trecho && <blockquote className="mt-2 border-l-2 pl-3 text-sm break-words">{n.trecho}{n.pagina_lida !== n.pagina && ` (página ${n.pagina_lida})`}</blockquote>}
      {n.situacao === "pendente" && !podeConfirmar && <p className="mt-2 text-sm font-medium text-error">{n.pagina === null ? "O app não achou este número no texto das páginas enviadas." : "O app não teve certeza do número ou da unidade."} Corrija ou descarte.</p>}
      {alerta && n.situacao === "pendente" && <p className="mt-2 text-sm font-medium text-error">{alerta}</p>}
      {erro && <p role="alert" className="mt-2 text-sm font-medium text-error">{erro}</p>}
      {corrigindo ? <Correcao n={n} indicador={indicador} salvando={salvando} aoSalvar={(x) => guardar(() => corrigirNumero(q, x))} aoCancelar={() => { setCorrigindo(false); setErro(""); }} /> : (
        <div className="mt-3 flex flex-wrap gap-3">
          {n.situacao === "pendente" && podeConfirmar && <Button type="button" disabled={salvando} aria-label={`Confirmar ${rotulo}`} onClick={() => guardar(() => confirmarNumero(q))}>Confirmar</Button>}
          <Button type="button" variant="outline" disabled={salvando} aria-label={`${n.situacao === "ausente" ? "Preencher" : "Corrigir"} ${rotulo}`} onClick={() => setCorrigindo(true)}>{n.situacao === "ausente" ? "Preencher" : "Corrigir"}</Button>
          {["pendente", "confirmado", "corrigido"].includes(n.situacao) && <Button type="button" variant="outline" disabled={salvando} aria-label={`Descartar ${rotulo}`} onClick={() => guardar(() => descartarNumero(q))}>Descartar</Button>}
        </div>
      )}
    </li>
  );
}

function Correcao({ n, indicador, salvando, aoSalvar, aoCancelar }: { n: Numero; indicador: Indicador; salvando: boolean; aoSalvar: (x: { valor: string; unidade: string; pagina: number; criterio: string }) => void; aoCancelar: () => void }) {
  const [valor, setValor] = useState(n.valor === null ? "" : n.valor.toLocaleString("pt-BR", { maximumFractionDigits: 6 }));
  const [unidade, setUnidade] = useState(indicador.unidade);
  const [pagina, setPagina] = useState(String(n.pagina ?? ""));
  const [criterio, setCriterio] = useState(n.criterio);
  const convertido = converter(indicador, valor, unidade);
  return (
    <form className="mt-3 rounded-lg bg-muted p-4" onSubmit={(e) => { e.preventDefault(); aoSalvar({ valor, unidade, pagina: Number(pagina), criterio }); }}>
      <div className="grid gap-4 sm:grid-cols-4">
        <label className="block text-sm font-medium">Valor<Input required value={valor} onChange={(e) => setValor(e.target.value)} maxLength={40} inputMode="decimal" className={campo} /></label>
        <label className="block text-sm font-medium">Unidade
          <select value={unidade} onChange={(e) => setUnidade(e.target.value)} className="mt-1.5 h-11 w-full rounded-lg border border-input bg-card px-2.5 font-normal">
            {(indicador.unidade === "R$ milhões" ? UNIDADES : [indicador.unidade]).map((u) => <option key={u}>{u}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium">Página<Input required type="number" min={1} max={9999} value={pagina} onChange={(e) => setPagina(e.target.value)} className={campo} /></label>
        <label className="block text-sm font-medium">Critério<Input value={criterio} onChange={(e) => setCriterio(e.target.value)} maxLength={200} className={campo} /></label>
      </div>
      <p className="mt-3 text-sm" aria-live="polite">{valor && (convertido === null ? "Escreva só o número, como em 12.190,5." : `Vai para a planilha: ${comUnidade(convertido, indicador)}.`)}</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <Button type="submit" disabled={salvando || convertido === null}>Salvar correção</Button>
        <Button type="button" variant="outline" disabled={salvando} onClick={aoCancelar}>Cancelar</Button>
      </div>
    </form>
  );
}
