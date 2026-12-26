import Link from "next/link";
import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { banco } from "@/lib/banco";
import { cerebroDe, MAXIMO_DO_ASSUNTO, MAXIMO_DO_OBJETIVO } from "@/lib/cerebro";
import { MODELOS } from "@/lib/cerebro-modelos";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDoCerebro } from "@/lib/trilhas";
import { Apagar, Criar } from "./formularios";

const PAGINAS = Object.entries(MODELOS).map(([id, m]) => ({
  id, nome: m.nome,
  paginas: m.paginas.length ? `${m.paginas.map((p) => p.titulo).join("; ")}${id === "cobertura" ? "; uma ficha por empresa" : ""}.` : "O Claude propõe as páginas a partir das suas respostas e das fontes.",
}));

export default async function Assunto() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const [cerebro, trilha] = await Promise.all([cerebroDe(db, usuario.id), trilhaDoCerebro(db, usuario.id)]);
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/cerebro/assunto" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="font-heading text-3xl font-bold text-primary">Assunto</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Seu segundo cérebro reúne fontes sobre um assunto. O Claude escreve as páginas, e cada fonte nova atualiza o que já existe.</p>
        {cerebro ? (
          <>
            <dl className="mt-8 max-w-2xl space-y-4 rounded-lg border bg-card p-6 [overflow-wrap:anywhere]">
              {[["Ponto de partida", MODELOS[cerebro.modelo].nome], ["Sobre o que é", cerebro.assunto], ["Para que você vai usar", cerebro.objetivo]].map(([nome, valor]) => (
                <div key={nome}><dt className="text-sm text-muted-foreground">{nome}</dt><dd className="mt-0.5">{valor}</dd></div>
              ))}
            </dl>
            {cerebro.modelo === "cobertura" && <p className="mt-4"><Link href="/cobertura" className="text-primary underline underline-offset-4">Trocar as empresas</Link></p>}
            <section className="mt-8 max-w-2xl">
              <h2 className="font-heading text-xl font-semibold">Mudar de assunto</h2>
              <p className="mt-2 text-muted-foreground">Você tem um cérebro por vez. Para começar outro, apague este. O saldo já gasto não volta.</p>
              <Apagar />
            </section>
          </>
        ) : (
          <>
            <section className="mt-6 max-w-2xl rounded-lg bg-primary-fixed p-4 text-sm text-on-primary-fixed">
              <h2 className="font-semibold">Só material público e anotações suas</h2>
              <p className="mt-1">Não podem entrar dados de empregador, de cliente, de saúde nem dados pessoais de terceiros. Se o seu assunto depende deles, monte a estrutura aqui com material público e inclua o resto depois, em uma ferramenta aprovada pelo seu empregador.</p>
            </section>
            <Criar modelos={PAGINAS} maximoDoAssunto={MAXIMO_DO_ASSUNTO} maximoDoObjetivo={MAXIMO_DO_OBJETIVO} />
          </>
        )}
        {cerebro && <Continuidade trilha={trilha} aqui="/cerebro/assunto" />}
      </main>
    </>
  );
}
