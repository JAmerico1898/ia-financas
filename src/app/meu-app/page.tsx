import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { appDe, custoMaximo, ETAPAS, passosDe, tudoPassou, type Etapa } from "@/lib/app";
import { documentoIsolado } from "@/lib/app-isolado";
import { empresasNoApp } from "@/lib/app-publicar";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { saldoDe } from "@/lib/gasto";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDe } from "@/lib/trilhas";
import { Trabalho } from "./trabalho";

export default async function MeuApp() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const [app, cobertura, saldo, trilha] = await Promise.all([appDe(db, usuario.id), coberturaDe(db, usuario.id), saldoDe(db, usuario.id), trilhaDe(db, usuario.id, "app")]);
  const falta = passosDe(app).indexOf(false);
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/meu-app" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="font-heading text-3xl font-bold text-primary">Meu App</h1>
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
        <Continuidade trilha={trilha} aqui="/meu-app" />
      </main>
    </>
  );
}
