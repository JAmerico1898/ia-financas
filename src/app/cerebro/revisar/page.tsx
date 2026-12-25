import Link from "next/link";
import { redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { cerebroDe } from "@/lib/cerebro";
import { listaDePaginas } from "@/lib/estrutura";
import { saldoDe } from "@/lib/gasto";
import { mudancaAberta } from "@/lib/nova-fonte";
import { custoDaRevisao, revisaoDe, TIPOS_DE_ACHADO, type TipoDeAchado } from "@/lib/revisar";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDoCerebro } from "@/lib/trilhas";
import { Abas } from "../abas";
import { EmEspera } from "../nova-fonte/espera";
import { Achados, Pedir } from "./achados";

export default async function Revisar() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cerebro = await cerebroDe(db, usuario.id);
  if (!cerebro) redirect("/cerebro/assunto");
  const [paginas, aberta, revisao, custo, saldo, trilha] = await Promise.all([listaDePaginas(db, cerebro.id), mudancaAberta(db, cerebro.id), revisaoDe(db, cerebro), custoDaRevisao(db, cerebro), saldoDe(db, usuario.id), trilhaDoCerebro(db, usuario.id)]);
  const grupos = (Object.keys(TIPOS_DE_ACHADO) as TipoDeAchado[]).map((t) => ({ titulo: TIPOS_DE_ACHADO[t], achados: revisao?.achados.filter((a) => a.tipo === t) ?? [] })).filter((g) => g.achados.length);
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/chat" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{cerebro.assunto}</p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Revisar</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Procura contradições, trechos vencidos, afirmações sem fonte, páginas soltas e lacunas. A revisão só aponta: quem decide o que corrigir é você.</p>
        <Abas aqui="/cerebro/revisar" />
        {aberta && <EmEspera {...aberta} />}
        {!paginas.some((p) => p.temTexto) ? (
          <section className="mt-8 rounded-lg border bg-card p-6">
            <p>Sua wiki ainda não tem páginas escritas. Escreva a primeira para poder revisar.</p>
            <Link href="/cerebro/paginas" className={buttonVariants({ className: "mt-5 h-11 px-6 text-base" })}>Ir para as páginas</Link>
          </section>
        ) : !aberta && <Pedir custo={custo} saldo={saldo.disponivel} jaFeita={revisao !== null} />}
        {revisao && (
          <section className="mt-10">
            <h2 className="font-heading text-xl font-semibold">Última revisão</h2>
            <p className="mt-1 text-sm text-muted-foreground">Feita em {new Date(revisao.quando).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}.</p>
            {revisao.fora.length > 0 && <p className="mt-3 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">Sua wiki não cabe em uma leitura. O Claude não leu: {revisao.fora.join("; ")}. Nelas, valem só as conferências do app.</p>}
            {!grupos.length && <p role="status" className="mt-4 rounded-lg border bg-card p-6 font-medium">Nada encontrado. É um resultado válido.</p>}
            <Achados key={String(revisao.quando)} grupos={grupos} travado={aberta !== null} />
          </section>
        )}
        <Continuidade trilha={trilha} aqui="/chat" />
      </main>
    </>
  );
}
