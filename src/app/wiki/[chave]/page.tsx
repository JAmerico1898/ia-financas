import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { EtiquetaDeEstado } from "@/components/estado";
import { PaginasDaWiki } from "@/components/paginas-da-wiki";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { conclusoesDe, ehDossie, materialDo, SEM_CONCLUSAO } from "@/lib/dossie";
import { saldoDe } from "@/lib/gasto";
import { acharPagina, promptPadrao, sistema } from "@/lib/paginas";
import { exigirUsuario } from "@/lib/sessao";
import { vizinhas, trilhaDe } from "@/lib/trilhas";
import { custoMaximo, paginaDe, versoesDe } from "@/lib/wiki";
import { Trabalho } from "./trabalho";

export default async function PaginaDaWiki({ params }: { params: Promise<{ chave: string }> }) {
  const usuario = await exigirUsuario();
  const { chave } = await params;
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  if (!cobertura) redirect("/cobertura");
  const definicao = acharPagina(cobertura, chave);
  if (!definicao) notFound();
  const dossie = ehDossie(chave);
  const [conclusoes, material] = dossie ? await Promise.all([conclusoesDe(db, usuario.id, cobertura, chave), materialDo(db, usuario.id, cobertura, chave)]) : [[], null];
  const [pagina, versoes, saldo, trilha] = await Promise.all([paginaDe(db, usuario.id, cobertura.setor.id, chave), versoesDe(db, usuario.id, cobertura.setor.id, chave), saldoDe(db, usuario.id), trilhaDe(db, usuario.id, "cobertura")]);
  const aqui = `/wiki/${chave}`;
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui={dossie ? "/dossie" : "/wiki"} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10 lg:flex lg:gap-10">
        {!dossie && <PaginasDaWiki trilha={trilha} aqui={aqui} />}
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">{dossie ? <Link href="/dossie" className="underline underline-offset-4">Dossiê de empresa</Link> : <Link href="/wiki" className="underline underline-offset-4">Wiki do setor</Link>}</p>
          <div className="mt-1 flex flex-wrap items-center gap-4">
            <h1 className="font-heading text-3xl font-bold text-primary">{definicao.titulo}</h1>
            {!dossie && <EtiquetaDeEstado estado={pagina?.versao ? pagina.estado : undefined} />}
            {pagina?.versao && <a href={`/wiki/${chave}/word`} className={buttonVariants({ variant: "outline", className: "ml-auto" })}>Baixar em Word</a>}
          </div>
          <p className="mt-2 max-w-prose text-muted-foreground">{definicao.pergunta}</p>
          {dossie && (
            <section className="mt-8 rounded-lg border bg-card p-6">
              <h2 className="font-heading text-xl font-semibold">Conclusões do aluno</h2>
              {conclusoes.length
                ? <ul className="mt-3 space-y-2">{conclusoes.map((c) => <li key={c.titulo}><strong>{c.titulo}:</strong> {c.conclusao}</li>)}</ul>
                : <p className="mt-2">{SEM_CONCLUSAO} <Link href="/wiki" className="text-primary underline underline-offset-4">Ir para a wiki</Link></p>}
              <p className="mt-3 text-sm text-muted-foreground">Esta é a primeira seção do dossiê em Word. Vem da sua wiki, sem passar pelo Claude.</p>
            </section>
          )}
          <Trabalho
            key={chave}
            chave={chave}
            proxima={vizinhas(trilha, aqui).proxima ?? null}
            dossie={dossie}
            pagina={pagina}
            promptDaAula={promptPadrao(cobertura, chave)}
            regras={sistema(cobertura)}
            custos={{ gerar: custoMaximo(cobertura, pagina, "gerar", material), revisar: custoMaximo(cobertura, pagina, "revisar"), pesquisar: custoMaximo(cobertura, pagina, "pesquisar") }}
            saldo={saldo.disponivel}
            versoes={versoes.map((v) => ({ numero: v.numero, origem: v.origem, quando: new Date(v.criada_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) }))}
          />
          {!dossie && <Continuidade trilha={trilha} aqui={aqui} />}
        </div>
      </main>
    </>
  );
}
