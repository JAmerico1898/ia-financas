import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { GuardarNaWiki } from "@/components/guardar-na-wiki";
import { banco } from "@/lib/banco";
import { cerebroDe } from "@/lib/cerebro";
import { contratoDe } from "@/lib/contrato";
import { saldoDe } from "@/lib/gasto";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDe } from "@/lib/trilhas";
import { guardarNaWiki } from "./acoes";
import { Anexar } from "./anexar";
import { Quadro } from "./quadro";

export default async function PaginaDoContrato() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const [cerebro, { gerando, contrato }, saldo, trilha] = await Promise.all([cerebroDe(db, usuario.id), contratoDe(db, usuario.id), saldoDe(db, usuario.id), trilhaDe(db, usuario.id, "cobertura")]);
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/contrato" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="font-heading text-3xl font-bold text-primary">Contrato</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Quem deve fazer o quê, até quando, e o que acontece se não fizer. O Claude monta o quadro; você confere linhas sorteadas no original.</p>
        <Anexar gerando={gerando} atual={contrato?.nome ?? null} saldo={saldo.disponivel} />
        {contrato && !gerando && <Quadro contrato={contrato} />}
        {contrato && !gerando && (cerebro?.modelo === "cobertura" || cerebro?.modelo === "contratos") && <GuardarNaWiki acao={guardarNaWiki} titulo="4. Guarde no seu cérebro" texto="Depois da conferência, o quadro vira a página Obrigações do contrato, com o contrato como fonte." />}
        <Continuidade trilha={trilha} aqui="/contrato" />
      </main>
    </>
  );
}
