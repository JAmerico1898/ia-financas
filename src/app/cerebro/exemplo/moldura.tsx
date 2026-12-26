import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Cabecalho } from "@/components/cabecalho";
import type { Usuario } from "@/lib/acesso";
import { banco } from "@/lib/banco";
import { exemploLiberado, exemploVisivel } from "@/lib/exemplo";
import { exigirUsuario } from "@/lib/sessao";

const TELAS = [["Páginas", "/cerebro/exemplo"], ["Fontes", "/cerebro/exemplo/fontes"], ["Nova fonte", "/cerebro/exemplo/nova-fonte"], ["Regras e registro", "/cerebro/exemplo/registro"]] as const;

// Sem liberação, só o professor abre; para o aluno, a tela não existe.
export async function abrirExemplo() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cerebro = await exemploVisivel(db, usuario);
  if (!cerebro) notFound();
  return { usuario, db, cerebro };
}

export const Moldura = ({ usuario, aqui, children }: { usuario: Usuario; aqui: (typeof TELAS)[number][1]; children: ReactNode }) => (
  <>
    <Cabecalho usuario={usuario} />
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <p className="rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">Exemplo do professor, só para leitura.{!exemploLiberado() && <strong> Só você vê: ainda não foi liberado para a turma.</strong>}</p>
      <nav aria-label="Exemplo" className="mt-6 flex flex-wrap gap-x-2 border-b">
        {TELAS.map(([nome, endereco]) => <Link key={endereco} href={endereco} aria-current={endereco === aqui ? "page" : undefined} className="-mb-px border-b-2 border-transparent px-4 py-2.5 text-primary hover:bg-muted aria-[current]:border-primary aria-[current]:font-semibold">{nome}</Link>)}
      </nav>
      {children}
    </main>
  </>
);
