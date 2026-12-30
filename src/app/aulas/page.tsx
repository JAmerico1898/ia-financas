import type { Metadata } from "next";
import { Cabecalho } from "@/components/cabecalho";
import { buttonVariants } from "@/components/ui/button";
import { exigirUsuario } from "@/lib/sessao";

export const metadata: Metadata = { title: "Aula Interativa" };

// Páginas prontas em public/aulas, geradas fora do app (pasta aulas/ do curso): abrem inteiras, sem passar pelo Next.
const AULAS = [
  { arquivo: "cerebro", nome: "Segundo Cérebro", sobre: "Como uma fonte nova muda as páginas certas, com a sua aprovação." },
  { arquivo: "skill", nome: "Skill", sobre: "Como uma correção vira regra, e como saber se a skill ajuda." },
  { arquivo: "app", nome: "App", sobre: "Como pedir um app por escrito e testar o que o Claude construiu." },
];

export default async function Aulas() {
  const usuario = await exigirUsuario();
  return (
    <>
      <Cabecalho usuario={usuario} aqui="/aulas" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="font-heading text-3xl font-bold text-primary">Aula Interativa</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Três aulas curtas, uma para cada trilha, com casos reais e perguntas no caminho. Não gastam saldo.</p>
        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {AULAS.map((a) => (
            <section key={a.arquivo} className="flex flex-col rounded-lg border bg-card p-6">
              <h2 className="font-heading text-xl font-semibold">{a.nome}</h2>
              <p className="mt-2 text-muted-foreground">{a.sobre}</p>
              <div className="mt-auto pt-5"><a href={`/aulas/${a.arquivo}.html`} aria-label={`Abrir a aula: ${a.nome}`} className={buttonVariants({ className: "h-11 w-full px-6 text-base" })}>Abrir a aula</a></div>
            </section>
          ))}
        </div>
      </main>
    </>
  );
}
