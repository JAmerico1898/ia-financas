import Link from "next/link";
import { redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { cerebroDe, FONTES_PARA_COMECAR, MAXIMO_DAS_REGRAS } from "@/lib/cerebro";
import { REGRAS_FIXAS } from "@/lib/cerebro-modelos";
import { custoDaProposta, listaDePaginas, MAXIMO_DA_PERGUNTA, MAXIMO_DO_TITULO, montando } from "@/lib/estrutura";
import { listaDeFontes } from "@/lib/fontes";
import { saldoDe } from "@/lib/gasto";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDoCerebro } from "@/lib/trilhas";
import { Estrutura } from "./estrutura";

export default async function PaginaDaEstrutura() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cerebro = await cerebroDe(db, usuario.id);
  if (!cerebro) redirect("/cerebro/assunto");
  const [fontes, paginas, custo, ocupado, saldo, trilha] = await Promise.all([
    listaDeFontes(db, cerebro.id), listaDePaginas(db, cerebro.id), custoDaProposta(db, usuario.id, cerebro), montando(db, cerebro.id), saldoDe(db, usuario.id), trilhaDoCerebro(db, usuario.id),
  ]);
  const poucas = fontes.filter((f) => f.tipo !== "cvm").length < FONTES_PARA_COMECAR;
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/cerebro/estrutura" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground">{cerebro.assunto}</p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Estrutura</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Que páginas o seu cérebro vai ter e com que regras o Claude escreve.</p>
        {poucas && !paginas.length ? (
          <section className="mt-8 rounded-lg border bg-card p-6">
            <p>A estrutura sai das fontes. Guarde pelo menos {FONTES_PARA_COMECAR} para começar.</p>
            <Link href="/cerebro/fontes" className={buttonVariants({ className: "mt-5 h-11 px-6 text-base" })}>Ir para as fontes</Link>
          </section>
        ) : (
          <Estrutura
            paginas={paginas} fontes={fontes.map(({ slug, titulo }) => ({ slug, titulo }))} regras={cerebro.regras} regrasFixas={REGRAS_FIXAS.split("\n").map((r) => r.replace(/^\d+\. /, "").replaceAll("`", ""))}
            aprovada={cerebro.estruturaAprovada} montando={ocupado} cobertura={cerebro.modelo === "cobertura"} custo={custo} saldo={saldo.disponivel}
            maximo={{ titulo: MAXIMO_DO_TITULO, pergunta: MAXIMO_DA_PERGUNTA, regras: MAXIMO_DAS_REGRAS }}
          />
        )}
        <Continuidade trilha={trilha} aqui="/cerebro/estrutura" />
      </main>
    </>
  );
}
