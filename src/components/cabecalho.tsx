import { Check } from "lucide-react";
import Link from "next/link";
import { deslogar } from "@/app/entrar/acoes";
import { Button } from "@/components/ui/button";
import type { Usuario } from "@/lib/acesso";
import { TRILHAS, type Andamento } from "@/lib/trilhas";

const item = "flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm whitespace-nowrap";
const link = `${item} text-primary hover:bg-muted aria-[current]:bg-primary aria-[current]:font-medium aria-[current]:text-primary-foreground`;

const MATERIAIS = [{ nome: "Aula Interativa", endereco: "/aulas" }, { nome: "Vídeos Explicativos", endereco: "/videos" }];

// Fora de uma trilha, a barra leva às três, às aulas e aos vídeos. Dentro, mostra só os passos dela, e as aulas e os vídeos ficam na linha de cima.
export function Cabecalho({ usuario, trilha, aqui }: { usuario: Usuario; trilha?: Andamento; aqui?: string }) {
  const atual = trilha?.passos.findIndex((p) => !p.feito);
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3">
        <Link href="/" className="font-heading font-bold text-primary">Oficina de IA para Finanças</Link>
        {usuario.papel === "professor" && <Link href="/professor" className="text-sm text-primary underline-offset-4 hover:underline">Painel do professor</Link>}
        <form action={deslogar} className="ml-auto flex items-center gap-3">
          <span className="text-sm text-muted-foreground">{usuario.email}</span>
          <Button type="submit" variant="outline">Sair</Button>
        </form>
      </div>
      <div className="border-t">
        <div className="mx-auto w-full max-w-5xl px-6 py-2">
          {trilha && (
            <div className="flex flex-wrap items-center justify-between gap-x-4">
              <span className="font-heading font-semibold text-primary">{trilha.nome}</span>
              <div className="flex flex-wrap gap-x-4">
                {[...MATERIAIS, { nome: "Trocar de trilha", endereco: "/" }].map(({ nome, endereco }) => <Link key={endereco} href={endereco} className="py-1 text-sm text-primary underline underline-offset-4">{nome}</Link>)}
              </div>
            </div>
          )}
          <nav aria-label={trilha ? `Passos de ${trilha.nome}` : "Menu"} className="-mx-3 flex flex-wrap items-center gap-x-1">
            {trilha ? (
              <>
                <ol className="flex flex-wrap gap-x-1">
                  {trilha.passos.map((p, i) => {
                    const dentro = <>{p.feito ? <Check aria-hidden className="size-4" /> : <span aria-hidden className="tabular-nums">{i + 1}.</span>}{p.nome}{p.feito && <span className="sr-only"> (feito)</span>}</>;
                    return (
                      <li key={p.nome}>
                        {p.endereco
                          ? <Link href={p.endereco} aria-current={p.endereco === aqui ? "page" : undefined} className={link}>{dentro}</Link>
                          : <span aria-current={i === atual ? "step" : undefined} className={`${item} text-muted-foreground aria-[current]:bg-primary-fixed aria-[current]:font-medium aria-[current]:text-on-primary-fixed`}>{dentro}</span>}
                      </li>
                    );
                  })}
                </ol>
                {Boolean(trilha.consultas?.length) && (
                  <ul aria-label="Consultas" className="flex gap-x-1 sm:ml-auto">
                    {trilha.consultas!.map(({ nome, endereco }) => <li key={endereco}><Link href={endereco} aria-current={endereco === aqui ? "page" : undefined} className={link}>{nome}</Link></li>)}
                  </ul>
                )}
              </>
            ) : (
              <ul className="flex flex-wrap gap-x-1">
                {TRILHAS.map((t) => <li key={t.id}><Link href={t.endereco} className={link}>{t.nome}</Link></li>)}
                {MATERIAIS.map(({ nome, endereco }) => <li key={endereco}><Link href={endereco} aria-current={aqui === endereco ? "page" : undefined} className={link}>{nome}</Link></li>)}
              </ul>
            )}
          </nav>
        </div>
      </div>
    </header>
  );
}
