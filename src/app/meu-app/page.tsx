import Link from "next/link";
import { Cabecalho } from "@/components/cabecalho";
import { appDe, custoMaximo, ETAPAS, passosDe, tudoPassou, type Etapa } from "@/lib/app";
import { documentoIsolado } from "@/lib/app-isolado";
import { empresasNoApp } from "@/lib/app-publicar";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { saldoDe } from "@/lib/gasto";
import { exigirUsuario } from "@/lib/sessao";
import { Trabalho } from "./trabalho";

export default async function MeuApp() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const [app, cobertura, saldo] = await Promise.all([appDe(db, usuario.id), coberturaDe(db, usuario.id), saldoDe(db, usuario.id)]);
  const falta = passosDe(app).indexOf(false);
  return (
    <>
      <Cabecalho usuario={usuario} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground"><Link href="/" className="underline underline-offset-4">Início</Link></p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Meu App</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Você descreve, aprova e testa; o Claude escreve o código. O app cabe em uma página, funciona sem internet e não tem login, banco de dados, chat nem acesso a outros sites.</p>
        <Trabalho
          app={app}
          passo={falta < 0 ? 7 : falta + 1}
          tudoPassou={app !== null && tudoPassou(app)}
          documento={app?.versao ? documentoIsolado(app.html) : null}
          empresas={app ? empresasNoApp(app) : []}
          setor={cobertura?.setor.nome ?? null}
          custos={Object.fromEntries(ETAPAS.map((e) => [e, custoMaximo(app, e, cobertura)])) as Record<Etapa, number>}
          saldo={saldo.disponivel}
        />
      </main>
    </>
  );
}
