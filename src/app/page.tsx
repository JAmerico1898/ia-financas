import Link from "next/link";
import { Cabecalho } from "@/components/cabecalho";
import { CartaoDeSaldo } from "@/components/saldo";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { saldoDe } from "@/lib/gasto";
import { concluida, guardarSaldo, progressoDe, type Etapa } from "@/lib/progresso";
import { exigirUsuario } from "@/lib/sessao";

const SOBRE: Record<string, string> = {
  skill: "Transforme uma tarefa que você repete em instruções que o Claude segue, e teste em outro caso.",
  app: "Descreva um app simples, aprove o plano, teste o que o Claude construiu e, se quiser, publique.",
};

const Situacao = ({ etapa: e }: { etapa: Etapa }) => (
  <span className="text-sm text-muted-foreground tabular-nums">{concluida(e) ? "Concluída" : `${e.feitos} de ${e.total} ${e.id === "wiki" ? "páginas aprovadas" : "passos"}`}</span>
);

const Etapas = ({ etapas }: { etapas: Etapa[] }) => (
  <ol className="mt-4 divide-y border-y">
    {etapas.map((e) => (
      <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
        <Link href={e.endereco} className="font-medium text-primary underline-offset-4 hover:underline">{e.nome}</Link>
        <Situacao etapa={e} />
      </li>
    ))}
  </ol>
);

export default async function Inicio() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const [cobertura, saldo, etapas] = await Promise.all([coberturaDe(db, usuario.id), saldoDe(db, usuario.id), progressoDe(db, usuario.id)]);
  return (
    <>
      <Cabecalho usuario={usuario} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="font-heading text-3xl font-bold text-primary">Bem-vindo à Oficina</h1>
        <section className="mt-8 max-w-2xl rounded-lg border bg-card p-6">
          <h2 className="font-heading text-xl font-semibold">Minha Cobertura</h2>
          {cobertura ? (
            <>
              <p className="mt-2"><span className="font-medium">{cobertura.setor.nome}:</span> {cobertura.empresas.map((e) => e.nome).join(", ")}.</p>
              <Etapas etapas={etapas.filter((e) => e.trilha === "cobertura")} />
              <div className="mt-5 flex flex-wrap gap-3">
                <Link href="/wiki" className={buttonVariants({ className: "h-11 px-6 text-base" })}>Abrir a wiki</Link>
                <Link href="/dossie" className={buttonVariants({ variant: "secondary", className: "h-11 px-6 text-base" })}>Dossiê de empresa</Link>
                <Link href="/numeros" className={buttonVariants({ variant: "outline", className: "h-11 px-6 text-base" })}>Ver os números</Link>
                <Link href="/cobertura" className={buttonVariants({ variant: "outline", className: "h-11 px-6 text-base" })}>Mudar setor ou empresas</Link>
              </div>
            </>
          ) : (
            <>
              <p className="mt-2 text-muted-foreground">Monte a cobertura de um setor que você não conhece. Comece pela escolha do setor e das empresas.</p>
              <Link href="/cobertura" className={buttonVariants({ className: "mt-5 h-11 px-6 text-base" })}>Escolher setor e empresas</Link>
            </>
          )}
        </section>
        {etapas.filter((e) => e.trilha !== "cobertura").map((e) => (
          <section key={e.id} className="mt-8 max-w-2xl rounded-lg border bg-card p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="font-heading text-xl font-semibold">{e.nome}</h2>
              <Situacao etapa={e} />
            </div>
            <p className="mt-2 text-muted-foreground">{SOBRE[e.id]}</p>
            <Link href={e.endereco} className={buttonVariants({ className: "mt-5 h-11 px-6 text-base" })}>{e.feitos ? "Continuar" : "Começar"}<span className="sr-only">: {e.nome}</span></Link>
          </section>
        ))}
        <CartaoDeSaldo saldo={saldo} guardar={guardarSaldo(saldo.disponivel, etapas)} />
      </main>
    </>
  );
}
