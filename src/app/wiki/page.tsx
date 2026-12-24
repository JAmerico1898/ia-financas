import Link from "next/link";
import { redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { EtiquetaDeEstado } from "@/components/estado";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { paginasDe } from "@/lib/paginas";
import { exigirUsuario } from "@/lib/sessao";
import { estados } from "@/lib/wiki";

export default async function Wiki() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  if (!cobertura) redirect("/cobertura");
  const situacao = await estados(db, usuario.id, cobertura.setor.id);
  const paginas = paginasDe(cobertura);
  const aprovadas = paginas.filter((p) => situacao[p.chave] === "aprovada").length;
  return (
    <>
      <Cabecalho usuario={usuario} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground"><Link href="/" className="underline underline-offset-4">Início</Link> · {cobertura.setor.nome}</p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Wiki do setor</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Em cada página, o Claude pesquisa e escreve; você revisa, escreve sua conclusão e aprova. Pode seguir qualquer ordem.</p>
        {paginas.some((p) => situacao[p.chave]) && <a href="/wiki/word" className={buttonVariants({ variant: "outline", className: "mt-5" })}>Baixar a wiki em Word</a>}
        <p role="status" className="mt-6 font-medium">{aprovadas === paginas.length ? "Etapa completa: todas as páginas estão aprovadas." : `${aprovadas} de ${paginas.length} páginas aprovadas`}</p>
        <ul className="mt-3 divide-y rounded-lg border bg-card">
          {paginas.map((p) => (
            <li key={p.chave} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
              <div className="min-w-60 flex-1">
                <Link href={`/wiki/${p.chave}`} className="font-medium text-primary underline-offset-4 hover:underline">{p.titulo}</Link>
                <p className="text-sm text-muted-foreground">{p.pergunta}</p>
              </div>
              <EtiquetaDeEstado estado={situacao[p.chave]} />
            </li>
          ))}
          <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
            <div className="min-w-60 flex-1">
              <Link href="/numeros" className="font-medium text-primary underline-offset-4 hover:underline">Números</Link>
              <p className="text-sm text-muted-foreground">Tabela montada pelo app com os dados da CVM, sem o Claude.</p>
            </div>
            <span className="text-xs text-muted-foreground">Pronta; não precisa aprovar</span>
          </li>
        </ul>
      </main>
    </>
  );
}
