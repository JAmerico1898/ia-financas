import Link from "next/link";
import { redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { dossiesDe } from "@/lib/paginas";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDe } from "@/lib/trilhas";
import { estados } from "@/lib/wiki";

export default async function Dossies() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  if (!cobertura) redirect("/cobertura");
  const [situacao, trilha] = await Promise.all([estados(db, usuario.id, cobertura.setor.id), trilhaDe(db, usuario.id, "cobertura")]);
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/dossie" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground">{cobertura.setor.nome}</p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Dossiê de empresa</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Tem entrevista ou reunião amanhã? Escolha a empresa. O dossiê usa as páginas aceitas do seu cérebro de cobertura; o que vier de pesquisa nova sai marcado “não revisado”.</p>
        <p className="mt-3"><span className="font-medium">{cobertura.setor.nome}:</span> {cobertura.empresas.map((e) => e.nome).join(", ")}. <Link href="/cobertura" className="text-primary underline underline-offset-4">Mudar as empresas</Link></p>
        <ul className="mt-6 divide-y rounded-lg border bg-card">
          {dossiesDe(cobertura).map((d, i) => (
            <li key={d.chave} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <Link href={`/wiki/${d.chave}`} className="font-medium text-primary underline-offset-4 hover:underline">{cobertura.empresas[i].nome}</Link>
              <span className="text-sm text-muted-foreground">{situacao[d.chave] ? "Dossiê pronto" : "Ainda não gerado"}</span>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
