import Link from "next/link";
import { redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { cerebroDe } from "@/lib/cerebro";
import { NOME_DO_TIPO } from "@/lib/fontes";
import { custoDeProcurar, MAXIMO_DO_PEDIDO } from "@/lib/fontes-web";
import { saldoDe } from "@/lib/gasto";
import { custoDosPlanos, fontesParaIncluir, impedimentoDoPlano, mudancaAberta } from "@/lib/nova-fonte";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDoCerebro } from "@/lib/trilhas";
import { Incluir } from "../fontes/incluir";
import { Comparar } from "./comparar";
import { EmEspera } from "./espera";

const AQUI = "/cerebro/nova-fonte";

export default async function NovaFonte() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cerebro = await cerebroDe(db, usuario.id);
  if (!cerebro) redirect("/cerebro/assunto");
  const [aberta, impedimento, fontes, saldo, trilha] = await Promise.all([mudancaAberta(db, cerebro.id), impedimentoDoPlano(db, cerebro), fontesParaIncluir(db, cerebro.id), saldoDe(db, usuario.id), trilhaDoCerebro(db, usuario.id)]);
  const custos = await custoDosPlanos(db, cerebro, fontes.map((f) => f.id));
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui={AQUI} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{cerebro.assunto}</p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Nova fonte</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">É assim que o cérebro cresce. O Claude compara a fonte nova com o que já está escrito e propõe o que mudar. Você aceita ou recusa, página por página.</p>
        {aberta ? <EmEspera {...aberta} /> : impedimento ? (
          <section className="mt-8 rounded-lg border bg-card p-6">
            <p>{impedimento}</p>
            <Link href={cerebro.estruturaAprovada ? "/cerebro/paginas" : "/cerebro/estrutura"} className={buttonVariants({ className: "mt-5 h-11 px-6 text-base" })}>{cerebro.estruturaAprovada ? "Ir para as páginas" : "Ir para a estrutura"}</Link>
          </section>
        ) : (
          <>
            {fontes.length > 0 && (
              <section className="mt-8">
                <h2 className="font-heading text-xl font-semibold">Fontes que as páginas ainda não usam</h2>
                <Comparar saldo={saldo.disponivel} fontes={fontes.map((f) => ({ id: f.id, titulo: f.titulo, tipo: NOME_DO_TIPO[f.tipo], guardada: f.acesso.split("-").reverse().join("/"), comeco: f.resumo || f.comeco, custo: custos[f.id] }))} />
              </section>
            )}
            <Incluir custo={custoDeProcurar(cerebro)} maximo={MAXIMO_DO_PEDIDO} saldo={saldo.disponivel} inicial="" />
          </>
        )}
        <Continuidade trilha={trilha} aqui={AQUI} />
      </main>
    </>
  );
}
