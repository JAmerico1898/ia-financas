import Link from "next/link";
import { redirect } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { avisos, indicadores, type Empresa } from "@/lib/cvm";
import { milhoes } from "@/lib/formato";
import { exigirUsuario } from "@/lib/sessao";

const LINHAS: [string, (e: Empresa) => string][] = [
  ["Receita líquida", (e) => milhoes(e.receita)],
  ["EBIT", (e) => milhoes(e.ebit)],
  ["Depreciação e amortização", (e) => milhoes(e.da)],
  ["EBITDA contábil", (e) => { const { ebitda } = indicadores(e); return ebitda === null ? "não disponível" : milhoes(ebitda); }],
  ["Margem EBITDA", (e) => { const { margem } = indicadores(e); return margem === null ? "não disponível" : `${milhoes(margem * 100)}%`; }],
  ["Resultado financeiro", (e) => milhoes(e.financeiro)],
  ["IR e CSLL (positivo é crédito)", (e) => milhoes(e.impostos)],
  ["Lucro líquido", (e) => milhoes(e.lucro)],
  ["Dívida bruta", (e) => milhoes(e.dividaBruta)],
  ["Dívida líquida", (e) => milhoes(e.dividaLiquida)],
  ["Dívida líquida ÷ EBITDA", (e) => { const { alavancagem } = indicadores(e); return typeof alavancagem === "number" ? `${milhoes(alavancagem)}x` : alavancagem; }],
];

export default async function Numeros() {
  const usuario = await exigirUsuario();
  const cobertura = await coberturaDe(await banco(), usuario.id);
  if (!cobertura) redirect("/cobertura");
  const { empresas, setor } = cobertura;
  const observacoes = empresas.flatMap((e) => avisos(e).map((a) => `${e.nome}: ${a}`));
  return (
    <>
      <Cabecalho usuario={usuario} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground"><Link href="/" className="underline underline-offset-4">Início</Link> · {setor.nome}</p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Números</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Demonstrações anuais de 2025 entregues à CVM, em R$ milhões. Esta página não usa o Claude.</p>
        <div className="mt-6 overflow-x-auto rounded-lg border bg-card" tabIndex={0} role="region" aria-label="Tabela de números">
          <table className="w-full text-right text-sm tabular-nums">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="sticky left-0 bg-muted p-3 text-left font-medium">Indicador</th>
                {empresas.map((e) => <th scope="col" key={e.codigo} className="p-3 font-medium">{e.nome}</th>)}
              </tr>
            </thead>
            <tbody>
              {LINHAS.map(([rotulo, valor]) => (
                <tr key={rotulo} className="border-t">
                  <th scope="row" className="sticky left-0 bg-card p-3 text-left font-normal">{rotulo}</th>
                  {empresas.map((e) => <td key={e.codigo} className="p-3 whitespace-nowrap">{valor(e)}</td>)}
                </tr>
              ))}
              <tr className="border-t">
                <th scope="row" className="sticky left-0 bg-card p-3 text-left font-normal">Documento original, em ZIP</th>
                {empresas.map((e) => <td key={e.codigo} className="p-3"><a href={e.link} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4" aria-label={`versão ${e.versao} do documento de ${e.nome} na CVM`}>versão {e.versao}</a></td>)}
              </tr>
            </tbody>
          </table>
        </div>
        {observacoes.length > 0 && (
          <section className="mt-6 max-w-2xl rounded-lg bg-primary-fixed p-4 text-sm text-on-primary-fixed">
            <h2 className="font-semibold">Antes de comparar</h2>
            <ul className="mt-1 list-disc space-y-1 pl-5">{observacoes.map((o) => <li key={o}>{o}</li>)}</ul>
          </section>
        )}
        <section className="mt-8 max-w-2xl">
          <h2 className="font-heading text-xl font-semibold">O calculado não é igual ao informado</h2>
          <p className="mt-2">Estes números saem das contas padronizadas da CVM, com a mesma fórmula para todas as empresas. No release, a empresa pode mostrar um EBITDA ajustado e incluir outros itens na dívida, como derivativos.</p>
          <p className="mt-2">Exemplo de 2025: o EBITDA da Equatorial é de 10.891,7 por esta conta e de 12.190,0 no critério usado na wiki do curso. Os dois podem estar certos; o que importa é dizer qual critério você usou.</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>EBITDA contábil: EBIT mais depreciação e amortização.</li>
            <li>Dívida líquida: empréstimos e financiamentos de curto e longo prazo, menos caixa e aplicações financeiras.</li>
          </ul>
        </section>
      </main>
    </>
  );
}
