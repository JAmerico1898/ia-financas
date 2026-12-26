import Link from "next/link";
import { notFound } from "next/navigation";
import { trechosCitados } from "@/lib/cerebro-texto";
import { paginasDoCerebro } from "@/lib/escrita";
import { fontesDe } from "@/lib/fontes";
import { abrirExemplo, Moldura } from "../../moldura";
import { Leitura } from "./leitura";

export default async function PaginaDoExemplo({ params }: { params: Promise<{ slug: string }> }) {
  const { usuario, db, cerebro } = await abrirExemplo();
  const { slug } = await params;
  const [paginas, fontes] = await Promise.all([paginasDoCerebro(db, cerebro.id), fontesDe(db, cerebro.id)]);
  const pagina = paginas.find((p) => p.slug === slug);
  if (!pagina?.texto) notFound();
  return (
    <Moldura usuario={usuario} aqui="/cerebro/exemplo">
      <Link href="/cerebro/exemplo" className="mt-8 inline-block text-sm text-primary underline underline-offset-4">Todas as páginas do exemplo</Link>
      <h1 className="mt-2 font-heading text-3xl font-bold text-primary [overflow-wrap:anywhere]">{pagina.titulo}</h1>
      <p className="mt-2 max-w-prose text-muted-foreground">{pagina.pergunta}</p>
      <Leitura key={slug} texto={pagina.texto} trechos={trechosCitados(fontes, pagina.citacoes)} />
    </Moldura>
  );
}
