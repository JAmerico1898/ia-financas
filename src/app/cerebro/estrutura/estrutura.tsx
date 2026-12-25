"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { PaginaDaLista } from "@/lib/estrutura";
import { dolares } from "@/lib/formato";
import { aprovar, gravarRegras, retirar, salvar } from "./acoes";

type Fonte = { slug: string; titulo: string };
type Props = {
  paginas: PaginaDaLista[]; fontes: Fonte[]; regras: string; regrasFixas: string[]; aprovada: boolean; montando: boolean; cobertura: boolean;
  custo: number; saldo: number; maximo: { titulo: number; pergunta: number; regras: number };
};
const CAIU = "A conexão caiu. O Claude pode ainda estar trabalhando: recarregue em um minuto, antes de pedir de novo.";
const cartao = "mt-8 rounded-lg border bg-card p-6";
const Erro = ({ texto }: { texto: string }) => texto && <p role="alert" className="mt-4 rounded-lg bg-error-container p-3 text-sm text-on-error-container">{texto}</p>;

// Executa uma ação do aluno e guarda a mensagem de erro.
function useAcao() {
  const [erro, setErro] = useState("");
  const [ocupado, iniciar] = useTransition();
  const fazer = (acao: () => Promise<string | null>, depois?: () => void) => iniciar(async () => {
    setErro("");
    const e = await acao().catch(() => "O app não respondeu. Recarregue a página e tente de novo.");
    if (e) setErro(e); else depois?.();
  });
  return { erro, ocupado, fazer };
}

function Formulario({ pagina, fontes, maximo, fechar }: { pagina?: PaginaDaLista; fontes: Fonte[]; maximo: Props["maximo"]; fechar: () => void }) {
  const [titulo, setTitulo] = useState(pagina?.titulo ?? "");
  const [pergunta, setPergunta] = useState(pagina?.pergunta ?? "");
  const [marcadas, setMarcadas] = useState(pagina?.fontes ?? []);
  const { erro, ocupado, fazer } = useAcao();
  return (
    <form aria-label={pagina ? `Editar ${pagina.titulo}` : "Página nova"} onSubmit={(e) => { e.preventDefault(); fazer(() => salvar({ id: pagina?.id, titulo, pergunta, fontes: marcadas }), fechar); }}>
      <fieldset disabled={ocupado} className="space-y-4">
        <label className="block font-medium">Título<Input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={maximo.titulo} className="mt-1.5 h-11 bg-card font-normal" /></label>
        <label className="block font-medium">Pergunta que a página responde<Textarea value={pergunta} onChange={(e) => setPergunta(e.target.value)} maxLength={maximo.pergunta} className="mt-1.5 bg-card font-normal" /></label>
        <fieldset>
          <legend className="font-medium">Fontes desta página</legend>
          <ul className="mt-1.5 space-y-1.5">
            {fontes.map((f) => (
              <li key={f.slug}>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" checked={marcadas.includes(f.slug)} onChange={(e) => setMarcadas((m) => (e.target.checked ? [...m, f.slug] : m.filter((s) => s !== f.slug)))} className="mt-0.5 size-4 shrink-0 accent-primary focus-visible:ring-3 focus-visible:ring-ring/50" />
                  <span className="[overflow-wrap:anywhere]">{f.titulo}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      </fieldset>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="submit" disabled={ocupado || !titulo.trim() || !pergunta.trim()} className="h-10 px-4">{ocupado ? "Salvando..." : "Salvar página"}</Button>
        <Button type="button" variant="outline" disabled={ocupado} onClick={fechar} className="h-10 px-4">Cancelar</Button>
      </div>
      <Erro texto={erro} />
    </form>
  );
}

function Pagina({ p, i, total, fontes, maximo, editando, editar, travada }: { p: PaginaDaLista; i: number; total: number; fontes: Fonte[]; maximo: Props["maximo"]; editando: boolean; editar: (sim: boolean) => void; travada: boolean }) {
  const { erro, ocupado, fazer } = useAcao();
  const parada = ocupado || travada;
  const mover = (ordem: number) => fazer(() => salvar({ id: p.id, titulo: p.titulo, pergunta: p.pergunta, fontes: p.fontes, ordem }));
  const nomes = fontes.filter((f) => p.fontes.includes(f.slug)).map((f) => f.titulo);
  if (editando) return <Formulario pagina={p} fontes={fontes} maximo={maximo} fechar={() => editar(false)} />;
  return (
    <>
      <h3 className="font-heading text-lg font-semibold">{p.titulo}</h3>
      <p className="mt-1">{p.pergunta}</p>
      <p className="mt-2 text-sm text-muted-foreground">{nomes.length ? `Fontes: ${nomes.join("; ")}` : "Sem fonte marcada: quase tudo sairia como “[sem fonte]”. Edite e marque ao menos uma."}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={parada} aria-label={`Editar ${p.titulo}`} onClick={() => editar(true)}>Editar</Button>
        <Button type="button" variant="outline" disabled={parada || i === 0} aria-label={`Subir ${p.titulo}`} onClick={() => mover(i)}><ArrowUp aria-hidden /></Button>
        <Button type="button" variant="outline" disabled={parada || i === total - 1} aria-label={`Descer ${p.titulo}`} onClick={() => mover(i + 2)}><ArrowDown aria-hidden /></Button>
        <Button type="button" variant="outline" disabled={parada} aria-label={`Retirar ${p.titulo}`} onClick={() => { if (!p.temTexto || confirm(`Retirar "${p.titulo}"? O texto e as versões dela são apagados.`)) fazer(() => retirar(p.id)); }}>Retirar</Button>
      </div>
      <Erro texto={erro} />
    </>
  );
}

export function Estrutura({ paginas, fontes, regras, regrasFixas, aprovada, montando, cobertura, custo, saldo, maximo }: Props) {
  const router = useRouter();
  const [pedindo, setPedindo] = useState(false);
  const [falha, setFalha] = useState("");
  const [abertas, setAbertas] = useState<string[]>([]); // páginas em edição; "" é a nova
  const [texto, setTexto] = useState(regras);
  const [salvas, setSalvas] = useState(regras);
  const acaoRegras = useAcao(), acaoAprovar = useAcao();
  const abrir = (id: string) => (sim: boolean) => setAbertas((a) => (sim ? [...a, id] : a.filter((x) => x !== id)));
  // As regras mudaram no servidor: a proposta chegou, ou elas foram salvas.
  if (regras !== salvas) { setSalvas(regras); setTexto(regras); }

  const ocupado = pedindo || montando;
  const emOutroLugar = montando && !pedindo; // pedido em outra aba, ou antes de recarregar: confere até terminar
  useEffect(() => {
    if (!emOutroLugar) return;
    const relogio = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(relogio);
  }, [emOutroLugar, router]);

  async function propor() {
    if (paginas.length && !confirm("A nova proposta troca as regras e as páginas sem texto, com o que você mudou nelas. Continuar?")) return;
    setPedindo(true); setFalha(""); setAbertas([]);
    try {
      const r = await fetch("/cerebro/estrutura/propor", { method: "POST" });
      if (!r.ok) throw new Error(r.status === 401 ? "Sua sessão terminou. Entre de novo." : "O app não respondeu. Recarregue a página e tente de novo.");
      const fim: { ok: boolean; aviso?: string } = await r.json();
      if (!fim.ok) setFalha(fim.aviso!);
    } catch (e) {
      setFalha(e instanceof TypeError ? CAIU : (e as Error).message);
    }
    router.refresh();
    setPedindo(false);
  }

  const pendencia = abertas.length ? "Salve ou cancele a página em edição antes de aprovar." : texto !== salvas ? "Salve as regras antes de aprovar." : "";
  return (
    <>
      <section className={cartao} aria-busy={ocupado}>
        <h2 className="font-heading text-xl font-semibold">1. Proposta do Claude</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">O Claude lê os resumos das suas fontes e propõe as regras e {cobertura ? "as páginas do modelo, com uma ficha por empresa" : "uma lista de 5 a 10 páginas"}. Se preferir, monte a lista sem ele.</p>
        <p className="mt-3 text-sm">Esta proposta custa, no máximo, <strong>{dolares(custo)}</strong>. Seu saldo: {dolares(saldo)}.</p>
        <Button type="button" variant={paginas.length ? "outline" : "default"} disabled={ocupado} onClick={propor} className="mt-3 h-11 px-6 text-base">{ocupado ? "Montando..." : paginas.length ? "Propor de novo" : "Propor a estrutura"}</Button>
        {ocupado && <p role="status" className="mt-3 text-sm">O Claude está montando a estrutura. Leva cerca de um minuto.</p>}
        <Erro texto={falha} />
      </section>

      <section className="mt-10">
        <h2 className="font-heading text-xl font-semibold">2. Páginas</h2>
        <p className="mt-1 max-w-prose text-muted-foreground">Mude títulos e perguntas, troque as fontes, acrescente ou retire.</p>
        {paginas.length > 0 && (
          <ol className="mt-4 space-y-4">
            {paginas.map((p, i) => <li key={p.id} className="rounded-lg border bg-card p-5 [overflow-wrap:anywhere]"><Pagina p={p} i={i} total={paginas.length} fontes={fontes} maximo={maximo} editando={abertas.includes(p.id)} editar={abrir(p.id)} travada={ocupado} /></li>)}
          </ol>
        )}
        {abertas.includes("")
          ? <div className="mt-4 rounded-lg border bg-card p-5"><Formulario fontes={fontes} maximo={maximo} fechar={() => abrir("")(false)} /></div>
          : <Button type="button" variant="outline" disabled={ocupado} onClick={() => abrir("")(true)} className="mt-4 h-11 px-5 text-base">Acrescentar página</Button>}
      </section>

      <section className={cartao}>
        <h2 className="font-heading text-xl font-semibold">3. Regras</h2>
        <h3 className="mt-4 font-medium">Regras fixas</h3>
        <p className="mt-1 text-sm text-muted-foreground">Valem sempre. Se uma regra sua contrariar uma delas, vale a fixa.</p>
        <ol className="mt-2 max-w-prose list-decimal space-y-1 pl-6">{regrasFixas.map((r) => <li key={r}>{r}</li>)}</ol>
        <label className="mt-6 block font-medium">
          Suas regras
          <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} disabled={ocupado || acaoRegras.ocupado} maxLength={maximo.regras} className="mt-1.5 max-h-[32rem] min-h-60 bg-card font-normal" />
        </label>
        <p className="mt-1 text-sm text-muted-foreground">Você pode voltar aqui quando quiser. A mudança vale para o que for escrito depois.</p>
        <Button type="button" variant="outline" disabled={ocupado || acaoRegras.ocupado || texto === salvas} onClick={() => acaoRegras.fazer(() => gravarRegras(texto))} className="mt-3 h-11 px-5 text-base">{acaoRegras.ocupado ? "Salvando..." : "Salvar regras"}</Button>
        <Erro texto={acaoRegras.erro} />
      </section>

      <section className="mt-8">
        {aprovada
          ? <p role="status" className="rounded-lg bg-primary-fixed p-4 font-medium text-on-primary-fixed">Estrutura aprovada. Você ainda pode mudá-la: página nova, retirada ou com outro título entra no registro.</p>
          : <Button type="button" disabled={ocupado || acaoAprovar.ocupado || !paginas.length || Boolean(pendencia)} onClick={() => acaoAprovar.fazer(aprovar)} className="h-11 px-6 text-base">{acaoAprovar.ocupado ? "Aprovando..." : "Aprovar a estrutura"}</Button>}
        {!aprovada && pendencia && <p role="status" className="mt-2 text-sm">{pendencia}</p>}
        <Erro texto={acaoAprovar.erro} />
      </section>
    </>
  );
}
