import Link from "next/link";

const TELAS = [["Perguntar", "/chat"], ["Revisar", "/cerebro/revisar"]] as const;

// O passo 6 tem duas telas.
export const Abas = ({ aqui }: { aqui: (typeof TELAS)[number][1] }) => (
  <nav aria-label="Perguntar e revisar" className="mt-6 flex gap-2 border-b">
    {TELAS.map(([nome, endereco]) => <Link key={endereco} href={endereco} aria-current={endereco === aqui ? "page" : undefined} className="-mb-px border-b-2 border-transparent px-4 py-2.5 text-primary hover:bg-muted aria-[current]:border-primary aria-[current]:font-semibold">{nome}</Link>)}
  </nav>
);
