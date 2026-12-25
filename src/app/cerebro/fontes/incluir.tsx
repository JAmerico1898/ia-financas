"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { PaginaDePdf } from "@/lib/citacoes";
import { MAXIMO_DA_FONTE, NOME_DO_TIPO, TIPOS_DO_ALUNO, type Guardada, type TipoDeFonte } from "@/lib/fontes";
import { lerPaginas, PAGINAS_POR_PDF } from "@/lib/fontes-pedido";
import type { Sugestao } from "@/lib/fontes-web";
import { dolares } from "@/lib/formato";
import { RESERVA_PARA_LER } from "@/lib/gasto";
import { lerPdf } from "@/lib/pdf";

const AO_MESMO_TEMPO = 4;
const CONFIRMACAO = "Não há dados confidenciais, de cliente, de empregador, de saúde nem dados pessoais de terceiros";
const COMECO = 400; // letras
const campo = "mt-1.5 h-11 bg-card font-normal";
type Resposta = { ok: true; aviso?: string } | { ok: false; aviso: string };

async function enviar<T extends object>(url: string, corpo: object): Promise<T | { ok: false; aviso: string; caiu?: boolean }> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
    if (r.ok) return await r.json();
    return { ok: false, aviso: r.status === 401 ? "Sua sessão terminou. Entre de novo." : r.status === 413 ? "Esta fonte é grande demais. Escolha uma parte dela." : "O app não respondeu. Recarregue a página e tente de novo." };
  } catch {
    return { ok: false, caiu: true, aviso: "A conexão caiu. Recarregue e confira a lista de fontes antes de tentar de novo." };
  }
}
const guardar = (corpo: object) => enviar<Guardada>("/cerebro/fontes/guardar", corpo);

function Aviso({ resposta }: { resposta: Resposta | null }) {
  if (!resposta) return null;
  return resposta.ok
    ? <p role="status" className="mt-4 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">Fonte guardada. {resposta.aviso}</p>
    : <p role="alert" className="mt-4 rounded-lg bg-error-container p-3 text-sm text-on-error-container">{resposta.aviso}</p>;
}

function Tipo({ valor, mudar, tipos }: { valor: TipoDeFonte; mudar: (t: TipoDeFonte) => void; tipos: TipoDeFonte[] }) {
  return (
    <label className="block font-medium">
      Tipo
      <select value={valor} onChange={(e) => mudar(e.target.value as TipoDeFonte)} className="mt-1.5 h-11 w-full rounded-lg border border-outline bg-card px-3 text-base font-normal outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        {tipos.map((t) => <option key={t} value={t}>{NOME_DO_TIPO[t]}</option>)}
      </select>
    </label>
  );
}

const Confirmar = ({ marcado, mudar }: { marcado: boolean; mudar: (v: boolean) => void }) => (
  <label className="flex items-start gap-2 font-medium">
    <input type="checkbox" checked={marcado} onChange={(e) => mudar(e.target.checked)} className="mt-1 size-4 shrink-0 accent-primary focus-visible:ring-3 focus-visible:ring-ring/50" />
    {CONFIRMACAO}
  </label>
);

const Preco = ({ saldo }: { saldo: number }) => (
  <p className="mt-4 text-sm">Cada fonte lida pelo endereço custa, no máximo, <strong>{dolares(RESERVA_PARA_LER)}</strong>, que o app reserva antes de ler. No teste, uma página custou menos de US$ 0,01, e um PDF, até US$ 0,11; o que sobra volta ao saldo. Seu saldo: {dolares(saldo)}.</p>
);

// ---- Procurar ----

type Situacao = "guardando" | "guardada" | { erro: string };

type Props = { custo: number; maximo: number; saldo: number; inicial: string };

function Procurar({ custo, maximo, saldo, inicial }: Props) {
  const router = useRouter();
  const [pedido, setPedido] = useState(inicial);
  const [procurando, setProcurando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [erro, setErro] = useState<Resposta | null>(null);
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([]);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [situacoes, setSituacoes] = useState<Record<string, Situacao>>({});
  const ocupado = procurando || guardando;

  async function procurar() {
    setProcurando(true); setErro(null);
    const r = await enviar<{ ok: true; sugestoes: Sugestao[] }>("/cerebro/fontes/procurar", { pedido });
    if (r.ok) { setSugestoes(r.sugestoes); setMarcadas([]); setSituacoes({}); } else setErro(r);
    setProcurando(false);
    router.refresh();
  }

  async function guardarMarcadas() {
    setGuardando(true);
    const fila = sugestoes.filter((s) => marcadas.includes(s.url));
    const marcar = (url: string, s: Situacao) => setSituacoes((a) => ({ ...a, [url]: s }));
    // Cada leitura reserva o máximo: com pouco saldo, quatro juntas seriam recusadas sem motivo.
    const juntas = Math.min(AO_MESMO_TEMPO, Math.max(1, Math.floor(saldo / RESERVA_PARA_LER)));
    await Promise.all(Array.from({ length: juntas }, async () => {
      for (let s = fila.shift(); s; s = fila.shift()) {
        const { url } = s;
        marcar(url, "guardando");
        const r = await guardar({ daWeb: true, url, titulo: s.titulo, tipo: s.tipo });
        if ("caiu" in r) fila.length = 0; // sair da tela derruba o pedido: sem isto, a próxima fonte ainda seria lida, e cobrada
        marcar(url, r.ok ? "guardada" : { erro: r.aviso });
        if (r.ok) setMarcadas((m) => m.filter((x) => x !== url));
        router.refresh();
      }
    }));
    setGuardando(false);
  }

  return (
    <>
      <label className="block max-w-2xl font-medium">
        O que procurar?
        <Textarea value={pedido} onChange={(e) => setPedido(e.target.value)} maxLength={maximo} disabled={ocupado} placeholder="Ex.: estudos sobre sono e memória em adultos, de preferência revisões" className="mt-1.5 min-h-20 bg-card font-normal" />
      </label>
      <p className="mt-3 text-sm">Esta busca custa, no máximo, <strong>{dolares(custo)}</strong>. Seu saldo: {dolares(saldo)}.</p>
      <Button type="button" className="mt-3 h-11 px-6 text-base" disabled={ocupado || !pedido.trim()} onClick={procurar}>{procurando ? "Procurando..." : "Procurar"}</Button>
      {procurando && <p role="status" className="mt-3 text-sm">O Claude está procurando. Leva cerca de um minuto.</p>}
      <Aviso resposta={erro} />
      {sugestoes.length > 0 && (
        <fieldset className="mt-6 border-t pt-5" disabled={procurando}>
          <legend className="sr-only">Páginas encontradas</legend>
          <p className="font-medium">{sugestoes.length === 1 ? "1 página encontrada" : `${sugestoes.length} páginas encontradas`}. Abra as que quiser e marque as que servem.</p>
          <ul className="mt-3 divide-y rounded-lg border">
            {sugestoes.map((s, i) => {
              const situacao = situacoes[s.url];
              return (
                <li key={s.url} className="flex items-start gap-3 px-4 py-3">
                  <input type="checkbox" id={`sugestao-${i}`} aria-label={s.titulo} disabled={guardando || situacao === "guardada"} checked={marcadas.includes(s.url)} onChange={(e) => setMarcadas((m) => (e.target.checked ? [...m, s.url] : m.filter((x) => x !== s.url)))} className="mt-1 size-4 shrink-0 accent-primary focus-visible:ring-3 focus-visible:ring-ring/50" />
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <label htmlFor={`sugestao-${i}`} className="font-medium">{s.titulo}</label>
                    <p className="text-sm text-muted-foreground">{NOME_DO_TIPO[s.tipo]}{s.pdf && ". PDF: custa mais que uma página; baixar e enviar o arquivo não custa nada"}</p>
                    {s.motivo && <p className="mt-1 text-sm">{s.motivo}</p>}
                    <a href={s.url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm text-primary underline underline-offset-4">{new URL(s.url).hostname}<span className="sr-only"> (abre em outra aba)</span></a>
                    {situacao === "guardando" && <p role="status" className="mt-1 text-sm font-medium">Guardando...</p>}
                    {situacao === "guardada" && <p role="status" className="mt-1 text-sm font-medium text-secondary">Guardada</p>}
                    {typeof situacao === "object" && <p role="alert" className="mt-2 rounded-lg bg-error-container p-3 text-sm text-on-error-container">{situacao.erro}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
          <Preco saldo={saldo} />
          <Button type="button" className="mt-3 h-11 px-6 text-base" disabled={guardando || !marcadas.length} onClick={guardarMarcadas}>{guardando ? "Guardando..." : marcadas.length === 1 ? "Guardar 1 fonte" : `Guardar ${marcadas.length} fontes`}</Button>
        </fieldset>
      )}
    </>
  );
}

// ---- Uma por vez: endereço, PDF e texto ----

// Guarda, mostra o resultado e, se deu certo, esvazia o formulário.
function useGuardar(limpar: () => void) {
  const router = useRouter();
  const [resposta, setResposta] = useState<Resposta | null>(null);
  const [guardando, setGuardando] = useState(false);
  return {
    resposta, setResposta, guardando,
    async guardar(corpo: object) {
      setGuardando(true); setResposta(null);
      const r = await guardar(corpo);
      if (r.ok) limpar();
      setResposta(r); setGuardando(false);
      router.refresh();
    },
  };
}

function Endereco({ saldo }: { saldo: number }) {
  const [url, setUrl] = useState("");
  const [titulo, setTitulo] = useState("");
  const [tipo, setTipo] = useState<TipoDeFonte>("oficial");
  const g = useGuardar(() => { setUrl(""); setTitulo(""); });
  return (
    <form className="max-w-2xl" onSubmit={(e) => { e.preventDefault(); g.guardar({ daWeb: true, url, titulo, tipo }); }}>
      <fieldset disabled={g.guardando} className="space-y-4">
        <label className="block font-medium">Endereço da página ou do PDF<Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" className={campo} /></label>
        <label className="block font-medium">Título <span className="font-normal text-muted-foreground">(em branco, vale o da página)</span><Input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} className={campo} /></label>
        <Tipo valor={tipo} mudar={setTipo} tipos={TIPOS_DO_ALUNO.filter((t) => t !== "anotacao")} />
      </fieldset>
      <Preco saldo={saldo} />
      <Button type="submit" disabled={g.guardando || !url.trim()} className="mt-3 h-11 px-6 text-base">{g.guardando ? "Lendo a página..." : "Guardar"}</Button>
      <Aviso resposta={g.resposta} />
    </form>
  );
}

function Pdf() {
  const [paginas, setPaginas] = useState<PaginaDePdf[] | null>(null);
  const [pedido, setPedido] = useState("");
  const [titulo, setTitulo] = useState("");
  const [tipo, setTipo] = useState<TipoDeFonte>("oficial");
  const [confirmou, setConfirmou] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [envios, setEnvios] = useState(0); // a cada fonte guardada, o campo de arquivo recomeça vazio
  const g = useGuardar(() => { setPaginas(null); setTitulo(""); setConfirmou(false); setEnvios((n) => n + 1); });

  async function escolher(arquivo: File | undefined) {
    setPaginas(null); setConfirmou(false); g.setResposta(null);
    if (!arquivo) return;
    setLendo(true);
    const lido = await lerPdf(new Uint8Array(await arquivo.arrayBuffer())).catch(() => ({ ok: false as const, aviso: "Não foi possível ler este arquivo." }));
    if (lido.ok) {
      setPaginas(lido.paginas);
      setPedido(`1-${Math.min(lido.paginas.length, PAGINAS_POR_PDF)}`);
      setTitulo(arquivo.name.replace(/\.pdf$/i, "").slice(0, 200));
    } else g.setResposta(lido);
    setLendo(false);
  }

  const numeros = paginas && lerPaginas(pedido, paginas.length);
  const escolhidas = paginas?.filter((p) => numeros?.includes(p.numero)) ?? [];
  const letras = escolhidas.reduce((n, p) => n + p.texto.length, 0);
  const problema = !paginas ? "" : !numeros ? `Escreva páginas de 1 a ${paginas.length}. Exemplo: 1-40, 55.` : numeros.length > PAGINAS_POR_PDF ? `São até ${PAGINAS_POR_PDF} páginas por PDF, e você escolheu ${numeros.length}.` : letras > MAXIMO_DA_FONTE ? "Estas páginas passam de 600 mil letras. Escolha menos." : "";
  return (
    <form className="max-w-2xl" onSubmit={(e) => { e.preventDefault(); g.guardar({ titulo, tipo, confirmou, total: paginas!.length, paginas: escolhidas }); }}>
      <p className="text-sm text-muted-foreground">Sem custo. O arquivo não sai do seu computador: o app guarda só o texto. Guarde você o original.</p>
      <fieldset disabled={g.guardando} className="mt-4 space-y-4">
        <label className="block font-medium">Arquivo PDF<Input key={envios} type="file" accept="application/pdf,.pdf" disabled={lendo} onChange={(e) => escolher(e.target.files?.[0])} className={`${campo} block py-2`} /></label>
        {lendo && <p role="status" className="text-sm">Lendo o PDF...</p>}
        {paginas && (
          <>
            <label className="block font-medium">
              Páginas <span className="font-normal text-muted-foreground">(o arquivo tem {paginas.length}; o app guarda até {PAGINAS_POR_PDF})</span>
              <Input value={pedido} onChange={(e) => setPedido(e.target.value)} aria-invalid={Boolean(problema)} aria-describedby="problema-das-paginas" className={campo} />
            </label>
            <p id="problema-das-paginas" role="status" className={problema ? "text-sm text-error" : "sr-only"}>{problema}</p>
            <label className="block font-medium">Título<Input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} className={campo} /></label>
            <Tipo valor={tipo} mudar={setTipo} tipos={TIPOS_DO_ALUNO} />
            {!problema && (
              <div>
                <p className="font-medium">Começo do texto</p>
                <p className="mt-1.5 rounded-lg bg-muted p-3 text-sm [overflow-wrap:anywhere]">{escolhidas.map((p) => p.texto).join(" ").trim().slice(0, COMECO) || "Estas páginas não têm texto."}</p>
              </div>
            )}
            <Confirmar marcado={confirmou} mudar={setConfirmou} />
          </>
        )}
      </fieldset>
      {paginas && <Button type="submit" disabled={g.guardando || !confirmou || !titulo.trim() || Boolean(problema)} className="mt-4 h-11 px-6 text-base">{g.guardando ? "Guardando..." : "Guardar o PDF"}</Button>}
      <Aviso resposta={g.resposta} />
    </form>
  );
}

function Texto() {
  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const [tipo, setTipo] = useState<TipoDeFonte>("anotacao");
  const [url, setUrl] = useState("");
  const [confirmou, setConfirmou] = useState(false);
  const g = useGuardar(() => { setTitulo(""); setTexto(""); setUrl(""); setTipo("anotacao"); setConfirmou(false); });
  return (
    <form className="max-w-2xl" onSubmit={(e) => { e.preventDefault(); g.guardar({ titulo, texto, tipo, confirmou, ...(tipo === "anotacao" ? {} : { url }) }); }}>
      <p className="text-sm text-muted-foreground">Sem custo. Serve para uma anotação sua ou para o texto de uma página que o app não conseguiu ler.</p>
      <fieldset disabled={g.guardando} className="mt-4 space-y-4">
        <label className="block font-medium">Título<Input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} className={campo} /></label>
        <label className="block font-medium">Texto<Textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={MAXIMO_DA_FONTE} className="mt-1.5 max-h-96 min-h-40 bg-card font-normal" /></label>
        <Tipo valor={tipo} mudar={setTipo} tipos={TIPOS_DO_ALUNO} />
        {tipo !== "anotacao" && <label className="block font-medium">Endereço de onde veio <span className="font-normal text-muted-foreground">(se houver)</span><Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" className={campo} /></label>}
        <Confirmar marcado={confirmou} mudar={setConfirmou} />
      </fieldset>
      <Button type="submit" disabled={g.guardando || !confirmou || !titulo.trim() || !texto.trim()} className="mt-4 h-11 px-6 text-base">{g.guardando ? "Guardando..." : "Guardar o texto"}</Button>
      <Aviso resposta={g.resposta} />
    </form>
  );
}

// ---- As formas de incluir ----

const FORMAS = [["procurar", "Procurar na internet"], ["endereco", "Colar um endereço"], ["pdf", "Enviar um PDF"], ["texto", "Colar um texto"]] as const;

export function Incluir({ custo, maximo, saldo, inicial }: Props) {
  const [forma, setForma] = useState<(typeof FORMAS)[number][0]>("procurar");
  const partes = { procurar: <Procurar custo={custo} maximo={maximo} saldo={saldo} inicial={inicial} />, endereco: <Endereco saldo={saldo} />, pdf: <Pdf />, texto: <Texto /> };
  return (
    <section className="mt-8 rounded-lg border bg-card p-6">
      <h2 className="font-heading text-xl font-semibold">Incluir fontes</h2>
      <fieldset className="mt-4">
        <legend className="sr-only">Como incluir</legend>
        <div className="flex flex-wrap gap-2">
          {FORMAS.map(([id, nome]) => (
            <label key={id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 hover:bg-muted has-checked:border-primary has-checked:bg-primary-fixed has-checked:text-on-primary-fixed">
              <input type="radio" name="forma" checked={forma === id} onChange={() => setForma(id)} className="size-4 accent-primary" />{nome}
            </label>
          ))}
        </div>
      </fieldset>
      {/* Escondidas, e não retiradas: trocar de forma não perde as sugestões nem o que foi digitado. */}
      {FORMAS.map(([id]) => <div key={id} hidden={forma !== id} className="mt-6">{partes[id]}</div>)}
    </section>
  );
}
