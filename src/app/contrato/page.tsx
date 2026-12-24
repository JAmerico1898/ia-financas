import Link from "next/link";
import { Cabecalho } from "@/components/cabecalho";
import { banco } from "@/lib/banco";
import { contratoDe } from "@/lib/contrato";
import { saldoDe } from "@/lib/gasto";
import { exigirUsuario } from "@/lib/sessao";
import { Anexar } from "./anexar";
import { Quadro } from "./quadro";

export default async function PaginaDoContrato() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const [{ gerando, contrato }, saldo] = await Promise.all([contratoDe(db, usuario.id), saldoDe(db, usuario.id)]);
  return (
    <>
      <Cabecalho usuario={usuario} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <p className="text-sm text-muted-foreground"><Link href="/" className="underline underline-offset-4">Início</Link></p>
        <h1 className="mt-1 font-heading text-3xl font-bold text-primary">Contrato</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Quem deve fazer o quê, até quando, e o que acontece se não fizer. O Claude monta o quadro; você confere linhas sorteadas no original.</p>
        <Anexar gerando={gerando} atual={contrato?.nome ?? null} saldo={saldo.disponivel} />
        {contrato && !gerando && <Quadro contrato={contrato} />}
      </main>
    </>
  );
}
