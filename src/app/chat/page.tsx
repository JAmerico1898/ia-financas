import Link from "next/link";
import { redirect } from "next/navigation";
import { Abas } from "@/app/cerebro/abas";
import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { cerebroDe } from "@/lib/cerebro";
import { conversaDe, custoMaximo, leituraDe, progressoChat } from "@/lib/chat";
import { saldoDe } from "@/lib/gasto";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDoCerebro } from "@/lib/trilhas";
import { Conversa } from "./conversa";

export default async function Chat() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cerebro = await cerebroDe(db, usuario.id);
  if (!cerebro) redirect("/cerebro/assunto");
  const [{ paginas, cabe }, conversa, custo, saldo, { feitos, total }, trilha] = await Promise.all([
    leituraDe(db, cerebro), conversaDe(db, usuario.id, cerebro), custoMaximo(db, usuario.id, cerebro), saldoDe(db, usuario.id), progressoChat(db, usuario.id), trilhaDoCerebro(db, usuario.id),
  ]);
  const passoFeito = trilha.passos.find((p) => p.endereco === "/chat")?.feito;
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/chat" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{cerebro.assunto}</p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Perguntar</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Pergunte à sua wiki. O Claude responde só com o que está nas páginas e mostra quais usou.</p>
        <Abas aqui="/chat" />
        <p className="mt-6 font-medium">{feitos === total ? `Três perguntas respondidas com a sua wiki.${passoFeito ? "" : " Falta uma revisão para completar este passo."}` : `${feitos} de ${total} perguntas respondidas com a sua wiki`}</p>
        {!paginas.length ? (
          <section className="mt-8 rounded-lg border bg-card p-6">
            <p>Sua wiki ainda não tem páginas escritas. Escreva a primeira para poder perguntar.</p>
            <Link href="/cerebro/paginas" className={buttonVariants({ className: "mt-5 h-11 px-6 text-base" })}>Ir para as páginas</Link>
          </section>
        ) : cabe
          ? <p className="mt-2 max-w-prose text-sm text-muted-foreground [overflow-wrap:anywhere]">Páginas lidas: {paginas.map((p) => p.titulo).join(", ")}.</p>
          : <p className="mt-4 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">Sua wiki não cabe em uma leitura. A cada pergunta, o Claude escolhe as páginas pelo índice, e a resposta diz quais ele leu.</p>}
        <Conversa {...conversa} podePerguntar={paginas.length > 0} custo={custo} saldo={saldo.disponivel} />
        <Continuidade trilha={trilha} aqui="/chat" />
      </main>
    </>
  );
}
