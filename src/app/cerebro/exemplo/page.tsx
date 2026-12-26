import Link from "next/link";
import { paginasDoCerebro } from "@/lib/escrita";
import { abrirExemplo, Moldura } from "./moldura";

export default async function Exemplo() {
  const { usuario, db, cerebro } = await abrirExemplo();
  const paginas = await paginasDoCerebro(db, cerebro.id);
  return (
    <Moldura usuario={usuario} aqui="/cerebro/exemplo">
      <h1 className="mt-8 font-heading text-3xl font-bold text-primary">Exemplo: setor elétrico</h1>
      <p className="mt-2 max-w-prose">{cerebro.assunto}</p>
      <p className="mt-2 max-w-prose text-muted-foreground">{cerebro.objetivo}</p>
      <ul className="mt-6 divide-y rounded-lg border bg-card">
        {paginas.map((p) => (
          <li key={p.id} className="px-5 py-4">
            <Link href={`/cerebro/exemplo/paginas/${p.slug}`} className="font-medium text-primary underline underline-offset-4">{p.titulo}</Link>
            <p className="mt-1 text-sm text-muted-foreground">{p.pergunta}</p>
          </li>
        ))}
      </ul>
    </Moldura>
  );
}
