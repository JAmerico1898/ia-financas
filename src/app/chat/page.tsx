import Link from "next/link";
import { redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { conversaDe, custoMaximo, leituraDe, progressoChat } from "@/lib/chat";
import { coberturaDe } from "@/lib/cobertura";
import { saldoDe } from "@/lib/gasto";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDe } from "@/lib/trilhas";
import { Conversa } from "./conversa";

export default async function Chat() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  if (!cobertura) redirect("/cobertura");
  const [{ lidas, naoLidas }, conversa, custo, saldo, { feitos, total }, trilha] = await Promise.all([
    leituraDe(db, usuario.id, cobertura), conversaDe(db, usuario.id, cobertura), custoMaximo(db, usuario.id, cobertura), saldoDe(db, usuario.id), progressoChat(db, usuario.id), trilhaDe(db, usuario.id, "cobertura"),
  ]);
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/chat" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground">{cobertura.setor.nome}</p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Use sua cobertura</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Pergunte à sua wiki. O Claude responde só com o que está nas páginas e mostra quais usou.</p>
        <p className="mt-6 font-medium">{feitos === total ? "Etapa completa: três perguntas respondidas com a sua wiki." : `${feitos} de ${total} perguntas respondidas com a sua wiki`}</p>
        {lidas.length > 0 ? (
          <p className="mt-2 max-w-prose text-sm text-muted-foreground">Páginas lidas: {lidas.map((p) => p.titulo).join(", ")}.</p>
        ) : (
          <section className="mt-8 rounded-lg border bg-card p-6">
            <p>Sua wiki ainda não tem páginas neste setor. Gere a primeira para poder perguntar.</p>
            <Link href="/wiki" className={buttonVariants({ className: "mt-5 h-11 px-6 text-base" })}>Ir para a wiki</Link>
          </section>
        )}
        {naoLidas.length > 0 && <p className="mt-4 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">Sua wiki passa do tamanho que o chat lê. Ficaram de fora: {naoLidas.join(", ")}. Para incluí-las, encurte as páginas mais longas.</p>}
        <Conversa {...conversa} podePerguntar={lidas.length > 0} custo={custo} saldo={saldo.disponivel} />
        <Continuidade trilha={trilha} aqui="/chat" />
      </main>
    </>
  );
}
