import Link from "next/link";
import { deslogar } from "@/app/entrar/acoes";
import { Button } from "@/components/ui/button";
import type { Usuario } from "@/lib/acesso";

export function Cabecalho({ usuario }: { usuario: Usuario }) {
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
    </header>
  );
}
