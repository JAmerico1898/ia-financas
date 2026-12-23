import { Cabecalho } from "@/components/cabecalho";
import { exigirUsuario } from "@/lib/sessao";

export default async function Inicio() {
  const usuario = await exigirUsuario();
  return (
    <>
      <Cabecalho usuario={usuario} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="font-heading text-3xl font-bold text-primary">Bem-vindo à Oficina</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Seu acesso está funcionando. A escolha do setor e das empresas aparecerá aqui.</p>
      </main>
    </>
  );
}
