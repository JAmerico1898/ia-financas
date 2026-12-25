import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { banco } from "@/lib/banco";
import { cerebroDe } from "@/lib/cerebro";
import { faltasDe, trechosCitados } from "@/lib/cerebro-texto";
import { custoDaPagina, impedimentoDasFontes, MAXIMO_DO_PEDIDO, paginasDoCerebro, versoesDaPagina } from "@/lib/escrita";
import { fontesDe } from "@/lib/fontes";
import { saldoDe } from "@/lib/gasto";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDoCerebro } from "@/lib/trilhas";
import { Estado } from "../estado";
import { Trabalho } from "./trabalho";

const LISTA = "/cerebro/paginas";

export default async function PaginaDoCerebro({ params }: { params: Promise<{ slug: string }> }) {
  const usuario = await exigirUsuario();
  const { slug } = await params;
  const db = await banco();
  const cerebro = await cerebroDe(db, usuario.id);
  if (!cerebro) redirect("/cerebro/assunto");
  const [paginas, fontes, saldo, trilha] = await Promise.all([paginasDoCerebro(db, cerebro.id), fontesDe(db, cerebro.id), saldoDe(db, usuario.id), trilhaDoCerebro(db, usuario.id)]);
  const pagina = paginas.find((p) => p.slug === slug);
  if (!pagina) notFound();
  const versoes = await versoesDaPagina(db, pagina.id);
  // "Anterior" e "Próxima" passam pelas páginas, que entram na trilha depois da lista.
  const i = trilha.telas.findIndex((t) => t.endereco === LISTA);
  const telas = trilha.telas.toSpliced(i + 1, 0, ...paginas.map((p) => ({ nome: p.titulo, endereco: `${LISTA}/${p.slug}`, feita: p.estado === "aceita" })));
  const usadas = fontes.filter((f) => pagina.fontes.includes(f.slug));
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui={LISTA} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <Link href={LISTA} className="text-sm text-primary underline underline-offset-4">Todas as páginas</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-heading text-3xl font-bold text-primary [overflow-wrap:anywhere]">{pagina.titulo}</h1>
          <Estado temTexto={pagina.versao !== null} estado={pagina.estado} />
        </div>
        <p className="mt-2 max-w-prose text-muted-foreground">{pagina.pergunta}</p>
        <p className="mt-2 text-sm">Fontes desta página: {usadas.map((f) => f.titulo).join("; ") || "nenhuma"}. <Link href="/cerebro/estrutura" className="text-primary underline underline-offset-4">Trocar</Link></p>
        <Trabalho
          pagina={{ slug, titulo: pagina.titulo, versao: pagina.versao, texto: pagina.texto, estado: pagina.estado, escrevendo: pagina.escrevendo }}
          trechos={trechosCitados(fontes, pagina.citacoes)} faltas={faltasDe(pagina.texto)}
          impedimento={cerebro.estruturaAprovada ? impedimentoDasFontes(pagina, fontes) : "Aprove a estrutura antes de escrever as páginas."}
          custos={{ gerar: custoDaPagina(cerebro, pagina, paginas, fontes, "gerar"), revisar: custoDaPagina(cerebro, pagina, paginas, fontes, "revisar") }}
          saldo={saldo.disponivel} maximoDoPedido={MAXIMO_DO_PEDIDO}
          versoes={versoes.map((v) => ({ numero: v.numero, origem: v.origem, quando: new Date(v.criadaEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) }))}
        />
        <Continuidade trilha={{ ...trilha, telas }} aqui={`${LISTA}/${slug}`} />
      </main>
    </>
  );
}
