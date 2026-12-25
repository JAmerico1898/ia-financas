import { redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { banco } from "@/lib/banco";
import { cerebroDe, FONTES_PARA_COMECAR } from "@/lib/cerebro";
import { listaDeFontes, MAXIMO_DE_FONTES, NOME_DO_TIPO, type FonteDaLista } from "@/lib/fontes";
import { custoDeProcurar, MAXIMO_DO_PEDIDO } from "@/lib/fontes-web";
import { saldoDe } from "@/lib/gasto";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDoCerebro } from "@/lib/trilhas";
import { Incluir } from "./incluir";
import { Retirar } from "./retirar";

const PARA_COMECAR = 10;
const tamanho = (letras: number) => (letras < 1000 ? `${letras} letras` : `${Math.round(letras / 1000).toLocaleString("pt-BR")} mil letras`);
const etiqueta = "inline-block rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap";

function Fonte({ f }: { f: FonteDaLista }) {
  return (
    <li className="rounded-lg border bg-card p-5 [overflow-wrap:anywhere]">
      <h3 className="font-heading text-lg font-semibold">{f.titulo}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{NOME_DO_TIPO[f.tipo]} · guardada em {f.acesso.split("-").reverse().join("/")} · {tamanho(f.letras)}</p>
      {f.url && <a href={f.url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm text-primary underline underline-offset-4">{new URL(f.url).hostname}<span className="sr-only"> (abre em outra aba)</span></a>}
      {(f.cortada || f.quaseSemTexto) && (
        <p className="mt-2 flex flex-wrap gap-2">
          {f.cortada && <span className={`${etiqueta} bg-primary-fixed text-on-primary-fixed`}>Texto cortado</span>}
          {f.quaseSemTexto && <span className={`${etiqueta} bg-error-container text-on-error-container`}>Quase sem texto</span>}
        </p>
      )}
      {f.resumo && <p className="mt-3"><span className="text-sm font-medium">Resumo automático: </span>{f.resumo}</p>}
      <p className="mt-3 text-sm"><span className="font-medium">Começo do texto: </span><span className="text-muted-foreground">{f.comeco}</span></p>
      {f.tipo !== "cvm" && <Retirar id={f.id} titulo={f.titulo} />}
    </li>
  );
}

export default async function Fontes({ searchParams }: { searchParams: Promise<{ procurar?: string | string[] }> }) {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cerebro = await cerebroDe(db, usuario.id);
  if (!cerebro) redirect("/cerebro/assunto");
  const [fontes, saldo, trilha] = await Promise.all([listaDeFontes(db, cerebro.id), saldoDe(db, usuario.id), trilhaDoCerebro(db, usuario.id)]);
  const { procurar } = await searchParams; // vem de "Procurar uma fonte", nas páginas
  const total = fontes.filter((f) => f.tipo !== "cvm").length, faltam = FONTES_PARA_COMECAR - total;
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/cerebro/fontes" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground">{cerebro.assunto}</p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Fontes</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">O Claude só escreve o que estiver nas suas fontes. Comece com 3 a {PARA_COMECAR}; o app guarda até {MAXIMO_DE_FONTES}. Prefira o documento original a quem o comenta.</p>
        <p role="status" className="mt-6 font-medium">{total <= PARA_COMECAR ? `${total} de ${PARA_COMECAR} fontes` : `${total} fontes, de até ${MAXIMO_DE_FONTES}`}{faltam > 0 && `. ${faltam === 1 ? "Falta 1" : `Faltam ${faltam}`} para seguir.`}</p>
        <Incluir custo={custoDeProcurar(cerebro)} maximo={MAXIMO_DO_PEDIDO} saldo={saldo.disponivel} inicial={typeof procurar === "string" ? procurar.slice(0, MAXIMO_DO_PEDIDO) : ""} />
        {fontes.length > 0 && (
          <section className="mt-10">
            <h2 className="font-heading text-xl font-semibold">Suas fontes</h2>
            <p className="mt-1 text-sm text-muted-foreground">O texto guardado não muda. Para trocar, retire a fonte e inclua outra.</p>
            <ul className="mt-4 space-y-4">{fontes.map((f) => <Fonte key={f.id} f={f} />)}</ul>
          </section>
        )}
        <Continuidade trilha={trilha} aqui="/cerebro/fontes" />
      </main>
    </>
  );
}
