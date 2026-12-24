import Link from "next/link";
import { Cabecalho } from "@/components/cabecalho";
import { CartaoDeSaldo } from "@/components/saldo";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { saldoDe } from "@/lib/gasto";
import { paginasDe } from "@/lib/paginas";
import { exigirUsuario } from "@/lib/sessao";
import { estados } from "@/lib/wiki";

export default async function Inicio() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const [cobertura, saldo] = await Promise.all([coberturaDe(db, usuario.id), saldoDe(db, usuario.id)]);
  const paginas = cobertura ? paginasDe(cobertura) : [];
  const situacao = cobertura ? await estados(db, usuario.id, cobertura.setor.id) : {};
  const aprovadas = paginas.filter((p) => situacao[p.chave] === "aprovada").length;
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
              <p className="mt-2 text-sm text-muted-foreground">Wiki: {aprovadas} de {paginas.length} páginas aprovadas.</p>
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
        <CartaoDeSaldo saldo={saldo} />
      </main>
    </>
  );
}
