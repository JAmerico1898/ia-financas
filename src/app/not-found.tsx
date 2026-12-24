import Link from "next/link";

export const metadata = { title: "Página não encontrada" };

export default function NaoEncontrada() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-16">
      <h1 className="font-heading text-3xl font-bold text-primary">Página não encontrada</h1>
      <p className="mt-4">O endereço está errado ou a página não faz parte da sua cobertura.</p>
      <p className="mt-6"><Link href="/" className="text-primary underline underline-offset-4">Voltar ao início</Link></p>
    </main>
  );
}
