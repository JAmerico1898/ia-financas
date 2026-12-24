import { Check } from "lucide-react";
import Link from "next/link";
import type { Andamento } from "@/lib/trilhas";

// Ao lado da página, em tela larga. No celular, a posição e o link para o índice bastam.
export function PaginasDaWiki({ trilha, aqui }: { trilha: Andamento; aqui: string }) {
  const paginas = trilha.telas.filter((t) => t.endereco.startsWith("/wiki/"));
  return (
    <aside className="mb-4 shrink-0 lg:mb-0 lg:w-52">
      <p className="text-sm text-muted-foreground">Página {paginas.findIndex((p) => p.endereco === aqui) + 1} de {paginas.length}</p>
      <nav aria-label="Páginas da wiki" className="hidden lg:sticky lg:top-6 lg:mt-2 lg:block">
        <ol className="space-y-0.5 border-l text-sm">
          {paginas.map((p) => (
            <li key={p.endereco}>
              <Link href={p.endereco} aria-current={p.endereco === aqui ? "page" : undefined} className="-ml-px flex items-start justify-between gap-2 border-l-2 border-transparent py-1.5 pl-3 text-primary hover:bg-muted aria-[current]:border-primary aria-[current]:font-semibold">
                <span>{p.nome}{p.feita && <span className="sr-only"> (aprovada)</span>}</span>
                {p.feita && <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-secondary" />}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
    </aside>
  );
}
