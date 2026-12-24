import { redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { exportadoEm, pendentesDe, releasesDe } from "@/lib/comparaveis";
import { brutosDe, tabelaDe, type Celula, type Formato } from "@/lib/comparaveis-planilha";
import { milhoes } from "@/lib/formato";
import { saldoDe } from "@/lib/gasto";
import { observacoesDe } from "@/lib/numeros";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDe } from "@/lib/trilhas";
import { Release } from "./release";

const mostrar = (c: Celula | null, formato: Formato) => {
  if (!c || c.valor === "") return "—";
  if (typeof c.valor === "string") return c.valor;
  if (formato === "percentual") return `${milhoes(c.valor * 100)}%`;
  return formato === "vezes" ? `${c.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x` : milhoes(c.valor);
};

export default async function Comparaveis() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  if (!cobertura) redirect("/cobertura");
  const { empresas, setor } = cobertura;
  const [releases, saldo, exportado, trilha] = await Promise.all([releasesDe(db, usuario.id, cobertura), saldoDe(db, usuario.id), exportadoEm(db, usuario.id, cobertura), trilhaDe(db, usuario.id, "cobertura")]);
  const tabela = tabelaDe(cobertura, brutosDe(cobertura, releases));
  const pendentes = pendentesDe(releases);
  const observacoes = observacoesDe(empresas);
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/comparaveis" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground">{setor.nome}</p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Comparáveis</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Compare as empresas pelos números da CVM e pelos que elas informam no release. Confira cada número lido pelo Claude e leve tudo em Excel.</p>

        <section className="mt-8">
          <h2 className="font-heading text-xl font-semibold">1. Veja a tabela</h2>
          <p className="mt-2 max-w-prose text-sm text-muted-foreground">“Calculado” sai das demonstrações entregues à CVM, sem o Claude. “Informado” vem do release e só aparece depois que você confirma. A diferença costuma ser de critério, e não erro.</p>
          <div className="mt-4 overflow-x-auto rounded-lg border bg-card" tabIndex={0} role="region" aria-label="Tabela de comparáveis">
            <table className="w-full text-right text-sm tabular-nums">
              <thead className="bg-muted">
                <tr>
                  <th scope="col" className="sticky left-0 bg-muted p-3 text-left font-medium">Empresa</th>
                  {tabela.colunas.map((c) => <th scope="col" key={c.titulo} className="min-w-32 p-3 align-bottom font-medium">{c.titulo}</th>)}
                </tr>
              </thead>
              <tbody>
                {[...tabela.linhas.map((l) => ({ nome: String(l.nome.valor), celulas: l.celulas })), { nome: "Mediana", celulas: tabela.medianas }].map((l) => (
                  <tr key={l.nome} className="border-t">
                    <th scope="row" className="sticky left-0 bg-card p-3 text-left font-normal">{l.nome}</th>
                    {l.celulas.map((c, i) => <td key={tabela.colunas[i].titulo} className="p-3 whitespace-nowrap">{mostrar(c, tabela.colunas[i].formato)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {observacoes.length > 0 && (
            <div className="mt-4 max-w-2xl rounded-lg bg-primary-fixed p-4 text-sm text-on-primary-fixed">
              <h3 className="font-semibold">Antes de comparar</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5">{observacoes.map((o) => <li key={o}>{o}</li>)}</ul>
            </div>
          )}
        </section>

        <section className="mt-10">
          <h2 className="font-heading text-xl font-semibold">2. Anexe os releases, se quiser</h2>
          <p className="mt-2 max-w-prose text-sm text-muted-foreground">O release traz o EBITDA ajustado, os investimentos e os indicadores do setor. Use só documentos públicos: nada de empregador ou de cliente. O PDF não sai do seu computador; o app envia ao Claude o texto das páginas que você escolher.</p>
          {empresas.map((e) => <Release key={e.codigo} empresa={e} setor={setor.id} release={releases.find((r) => r.empresa === e.codigo) ?? null} saldo={saldo.disponivel} />)}
        </section>

        <section className="mt-10 rounded-lg border bg-card p-6">
          <h2 className="font-heading text-xl font-semibold">3. Baixe o Excel</h2>
          <p className="mt-2 max-w-prose">{pendentes
            ? <><strong>{pendentes === 1 ? "Falta conferir 1 número." : `Faltam conferir ${pendentes} números.`}</strong> Você pode baixar agora, mas eles saem em branco, e a etapa só fica pronta quando você conferir todos e baixar de novo.</>
            : exportado ? "Etapa pronta: o Excel que você baixou está em dia." : "Tudo conferido. Baixe o arquivo para terminar a etapa."}</p>
          <p className="mt-2 max-w-prose text-sm text-muted-foreground">Seis abas: Leia-me, Dados brutos, Comparáveis, Definições, Conferência e Prompts. A aba Comparáveis só tem fórmulas: mude um número em Dados brutos e ela recalcula.</p>
          <a href="/comparaveis/excel" className={buttonVariants({ className: "mt-4 h-11 px-6 text-base" })}>Baixar Excel</a>
        </section>
        <Continuidade trilha={trilha} aqui="/comparaveis" />
      </main>
    </>
  );
}
