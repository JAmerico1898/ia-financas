import Link from "next/link";
import { notFound } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { cerebroDe } from "@/lib/cerebro";
import { trechosCitados } from "@/lib/cerebro-texto";
import { comparar } from "@/lib/comparar";
import { fontesDe, NOME_DO_TIPO } from "@/lib/fontes";
import { saldoDe } from "@/lib/gasto";
import { CORRECOES, MAXIMO_DO_COMENTARIO, mudancaDe } from "@/lib/nova-fonte";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDoCerebro } from "@/lib/trilhas";
import { Mudancas } from "./mudancas";

const PASSOS = {
  fonte: { aqui: "/cerebro/nova-fonte", volta: "/cerebro/nova-fonte", nome: "Nova fonte" },
  revisao: { aqui: "/chat", volta: "/cerebro/revisar", nome: "Revisar" },
};

export default async function PaginaDaMudanca({ params }: { params: Promise<{ id: string }> }) {
  const usuario = await exigirUsuario();
  const { id } = await params;
  const db = await banco();
  const [cerebro, m] = await Promise.all([cerebroDe(db, usuario.id), mudancaDe(db, usuario.id, id)]);
  if (!cerebro || !m) notFound();
  const passo = PASSOS[m.tipo];
  const [fontes, saldo, trilha] = await Promise.all([fontesDe(db, cerebro.id), saldoDe(db, usuario.id), trilhaDoCerebro(db, usuario.id)]);
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui={passo.aqui} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <Link href={passo.volta} className="text-sm text-primary underline underline-offset-4">{passo.nome}</Link>
        <h1 className="mt-2 font-heading text-3xl font-bold text-primary [overflow-wrap:anywhere]">{m.fonte?.titulo ?? CORRECOES}</h1>
        {m.fonte && <p className="mt-1 text-sm text-muted-foreground">{NOME_DO_TIPO[m.fonte.tipo]} · guardada em {m.fonte.acesso.split("-").reverse().join("/")}</p>}
        {m.itens.length ? (
          <Mudancas
            id={m.id} aberta={m.situacao === "aberta"} gerando={m.gerando} fonte={m.fonte?.titulo ?? null} comentario={m.comentario} fora={m.fora} contradicoes={m.contradicoes} saldo={saldo.disponivel} maximoDoComentario={MAXIMO_DO_COMENTARIO}
            itens={m.itens.map(({ proposta: p, ...item }) => ({
              ...item,
              proposta: p && {
                id: p.id, situacao: p.situacao, texto: p.texto, diferencas: comparar(p.antes, p.texto).filter((d) => d.tipo !== "igual" && (d.antes.trim() || d.depois.trim())),
                trechosAntes: trechosCitados(fontes, p.citacoesAntes), trechos: trechosCitados(fontes, p.citacoes),
              },
            }))}
          />
        ) : (
          <section className="mt-8 rounded-lg border bg-card p-6">
            <p role="status" className="font-medium">{m.situacao === "decidida" && m.fonte ? "Nenhuma página muda com esta fonte." : "As páginas deste plano foram retiradas da sua lista."}</p>
            {m.fonte && <p className="mt-2 max-w-prose text-muted-foreground">É um resultado válido. A fonte continua guardada, e a comparação está no registro.</p>}
            <Link href={passo.volta} className={buttonVariants({ className: "mt-5 h-11 px-6 text-base" })}>{m.fonte ? "Incluir outra fonte" : "Voltar à revisão"}</Link>
          </section>
        )}
        <Continuidade trilha={trilha} aqui={passo.aqui} />
      </main>
    </>
  );
}
