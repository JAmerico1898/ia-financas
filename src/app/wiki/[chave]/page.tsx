import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { comentariosDe, ehDossie, materialDo } from "@/lib/dossie";
import { saldoDe } from "@/lib/gasto";
import { acharPagina, promptPadrao, sistema } from "@/lib/paginas";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDe } from "@/lib/trilhas";
import { custoMaximo, paginaDe, versoesDe } from "@/lib/wiki";
import { Trabalho } from "./trabalho";

export default async function Dossie({ params }: { params: Promise<{ chave: string }> }) {
  const usuario = await exigirUsuario();
  const { chave } = await params;
  if (!ehDossie(chave)) redirect("/cerebro");
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  if (!cobertura) redirect("/cobertura");
  const definicao = acharPagina(cobertura, chave);
  if (!definicao) notFound();
  const [comentarios, material, pagina, versoes, saldo, trilha] = await Promise.all([
    comentariosDe(db, usuario.id), materialDo(db, usuario.id, cobertura, chave), paginaDe(db, usuario.id, cobertura.setor.id, chave),
    versoesDe(db, usuario.id, cobertura.setor.id, chave), saldoDe(db, usuario.id), trilhaDe(db, usuario.id, "cobertura"),
  ]);
  const aceitas = material?.textos.length ?? 0;
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/dossie" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground"><Link href="/dossie" className="underline underline-offset-4">Dossiê de empresa</Link></p>
        <div className="mt-1 flex flex-wrap items-center gap-4">
          <h1 className="font-heading text-3xl font-bold text-primary">{definicao.titulo}</h1>
          {pagina?.versao && <a href={`/wiki/${chave}/word`} className={buttonVariants({ variant: "outline", className: "ml-auto" })}>Baixar em Word</a>}
        </div>
        <p className="mt-2 max-w-prose text-muted-foreground">{definicao.pergunta} {aceitas ? `O Claude parte de ${aceitas === 1 ? "1 página aceita" : `${aceitas} páginas aceitas`} do seu cérebro.` : "Você ainda não tem páginas aceitas sobre este setor: o texto sai todo marcado “não revisado”."}</p>
        {comentarios.length > 0 && (
          <section className="mt-8 rounded-lg border bg-card p-6">
            <h2 className="font-heading text-xl font-semibold">Comentários do aluno</h2>
            <ul className="mt-3 space-y-2 [overflow-wrap:anywhere]">{comentarios.map((c, i) => <li key={i} className="whitespace-pre-line"><strong>{c.titulo}:</strong> {c.comentario}</li>)}</ul>
            <p className="mt-3 text-sm text-muted-foreground">São os que você escreveu ao decidir as mudanças do cérebro. Abrem o dossiê em Word, sem passar pelo Claude.</p>
          </section>
        )}
        <Trabalho
          key={chave}
          chave={chave}
          pagina={pagina}
          promptOriginal={promptPadrao(cobertura, chave)}
          regras={sistema(cobertura)}
          custos={{ gerar: custoMaximo(cobertura, pagina, "gerar", material), revisar: custoMaximo(cobertura, pagina, "revisar"), pesquisar: custoMaximo(cobertura, pagina, "pesquisar") }}
          saldo={saldo.disponivel}
          versoes={versoes.map((v) => ({ numero: v.numero, origem: v.origem, quando: new Date(v.criada_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) }))}
        />
      </main>
    </>
  );
}
