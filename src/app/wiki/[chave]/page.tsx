import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { EtiquetaDeEstado } from "@/components/estado";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { saldoDe } from "@/lib/gasto";
import { acharPagina, promptPadrao, sistema } from "@/lib/paginas";
import { exigirUsuario } from "@/lib/sessao";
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
  const [pagina, versoes, saldo] = await Promise.all([paginaDe(db, usuario.id, cobertura.setor.id, chave), versoesDe(db, usuario.id, cobertura.setor.id, chave), saldoDe(db, usuario.id)]);
  return (
    <>
      <Cabecalho usuario={usuario} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground"><Link href="/" className="underline underline-offset-4">Início</Link> · <Link href="/wiki" className="underline underline-offset-4">Wiki do setor</Link></p>
        <div className="mt-1 flex flex-wrap items-center gap-4">
          <h1 className="font-heading text-3xl font-bold text-primary">{definicao.titulo}</h1>
          <EtiquetaDeEstado estado={pagina?.versao ? pagina.estado : undefined} />
        </div>
        <p className="mt-2 max-w-prose text-muted-foreground">{definicao.pergunta}</p>
        <Trabalho
          chave={chave}
          pagina={pagina}
          promptDaAula={promptPadrao(cobertura, chave)}
          regras={sistema(cobertura)}
          custos={{ gerar: custoMaximo(cobertura, pagina, "gerar"), revisar: custoMaximo(cobertura, pagina, "revisar"), pesquisar: custoMaximo(cobertura, pagina, "pesquisar") }}
          saldo={saldo.disponivel}
          versoes={versoes.map((v) => ({ numero: v.numero, origem: v.origem, quando: new Date(v.criada_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) }))}
        />
      </main>
    </>
  );
}
