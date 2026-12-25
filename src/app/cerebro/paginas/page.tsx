import Link from "next/link";
import { redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { cerebroDe } from "@/lib/cerebro";
import { faltasDe } from "@/lib/cerebro-texto";
import { custoDaPagina, impedimentoDasFontes, paginasDoCerebro } from "@/lib/escrita";
import { fontesDe } from "@/lib/fontes";
import { saldoDe } from "@/lib/gasto";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDoCerebro } from "@/lib/trilhas";
import { Lista } from "./lista";

export default async function Paginas() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cerebro = await cerebroDe(db, usuario.id);
  if (!cerebro) redirect("/cerebro/assunto");
  const [paginas, fontes, saldo, trilha] = await Promise.all([paginasDoCerebro(db, cerebro.id), fontesDe(db, cerebro.id), saldoDe(db, usuario.id), trilhaDoCerebro(db, usuario.id)]);
  const aceitas = paginas.filter((p) => p.estado === "aceita").length;
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/cerebro/paginas" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground">{cerebro.assunto}</p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Páginas</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">O Claude escreve cada página só com as fontes dela, sem pesquisar na internet. Leia, corrija e aceite: quem responde pelo texto é você.</p>
        {paginas.length > 0 && <p role="status" className="mt-6 font-medium">{aceitas} de {paginas.length} páginas aceitas</p>}
        {!cerebro.estruturaAprovada && (
          <section className="mt-8 rounded-lg border bg-card p-6">
            <p>{paginas.length ? "Aprove a estrutura antes de escrever as páginas." : "A lista de páginas ainda está vazia. Monte e aprove a estrutura."}</p>
            <Link href="/cerebro/estrutura" className={buttonVariants({ className: "mt-5 h-11 px-6 text-base" })}>Ir para a estrutura</Link>
          </section>
        )}
        {paginas.length > 0 && (
          <Lista
            aprovada={cerebro.estruturaAprovada} saldo={saldo.disponivel}
            paginas={paginas.map((p) => ({
              slug: p.slug, titulo: p.titulo, pergunta: p.pergunta, estado: p.estado, temTexto: p.versao !== null, escrevendo: p.escrevendo, faltas: faltasDe(p.texto).length,
              impedimento: impedimentoDasFontes(p, fontes), custo: p.versao === null ? custoDaPagina(cerebro, p, paginas, fontes, "gerar") : 0,
            }))}
          />
        )}
        <Continuidade trilha={trilha} aqui="/cerebro/paginas" />
      </main>
    </>
  );
}
