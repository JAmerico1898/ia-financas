import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { pendente, vizinhas, type Andamento } from "@/lib/trilhas";

const grande = "h-auto min-h-11 max-w-full gap-2 px-5 py-2 text-base whitespace-normal";

// O fim de cada tela diz para onde ir. Na última, mostra o que ficou para trás ou encerra a trilha.
export function Continuidade({ trilha, aqui }: { trilha: Andamento; aqui: string }) {
  const { anterior, proxima } = vizinhas(trilha, aqui);
  const falta = pendente(trilha, aqui);
  const feita = trilha.telas.find((t) => t.endereco === aqui)?.feita;
  const [rotulo, destino] = proxima ? [`Próxima: ${proxima.nome}`, proxima.endereco] : falta ? [`Falta fazer: ${falta.nome}`, falta.endereco] : trilha.feitos === trilha.total ? ["Trilha concluída: voltar ao início", "/"] : [];
  if (!anterior && !destino) return null;
  return (
    <nav aria-label="Continuar na trilha" className="mt-10 flex flex-wrap justify-between gap-3 border-t pt-6">
      {anterior && <Link href={anterior.endereco} className={cn(buttonVariants({ variant: "outline" }), grande)}><ArrowLeft aria-hidden />Anterior: {anterior.nome}</Link>}
      {destino && <Link href={destino} className={cn(buttonVariants({ variant: feita ? "default" : "outline" }), "ml-auto", grande)}>{rotulo}<ArrowRight aria-hidden /></Link>}
    </nav>
  );
}
