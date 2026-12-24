import { cn } from "cn";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { EtiquetaDeEstado } from "@/components/estado";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { paginasDe } from "@/lib/paginas";
import { exigirUsuario } from "@/lib/sessao";
import { pendente, trilhaDe } from "@/lib/trilhas";
import { estados } from "@/lib/wiki";

export default async function Wiki() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  if (!cobertura) redirect("/cobertura");
  const [situacao, trilha] = await Promise.all([estados(db, usuario.id, cobertura.setor.id), trilhaDe(db, usuario.id, "cobertura")]);
  const falta = pendente(trilha);
  const paginas = paginasDe(cobertura);
  const aprovadas = paginas.filter((p) => situacao[p.chave] === "aprovada").length;
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/wiki" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="font-heading text-3xl font-bold text-primary">Wiki do setor</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Em cada página, o Claude pesquisa e escreve; você revisa, escreve sua conclusão e aprova. Pode seguir qualquer ordem.</p>
        <p className="mt-3"><span className="font-medium">{cobertura.setor.nome}:</span> {cobertura.empresas.map((e) => e.nome).join(", ")}. <Link href="/cobertura" className="text-primary underline underline-offset-4">Mudar setor ou empresas</Link></p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {falta && <Link href={falta.endereco} className={cn(buttonVariants(), "h-auto min-h-11 max-w-full px-6 py-2 text-base whitespace-normal")}>{aprovadas ? "Continuar" : "Começar"}: {falta.nome}</Link>}
          {paginas.some((p) => situacao[p.chave]) && <a href="/wiki/word" className={buttonVariants({ variant: "outline", className: "h-11 px-6 text-base" })}>Baixar a wiki em Word</a>}
        </div>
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
