import { redirect } from "next/navigation";
import { usuarioAtual } from "@/lib/sessao";
import { Formulario } from "./formulario";

export default async function Entrar() {
  if (await usuarioAtual()) redirect("/");
  const provisorio = !!process.env.CHAVE_PROVISORIA;
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-12">
      <h1 className="font-heading text-3xl font-bold text-primary">Oficina de IA para Finanças</h1>
      <p className="mt-2 text-muted-foreground">{provisorio ? "Professor: use o seu e-mail e a chave provisória. Aluno: peça um código ao professor." : "Digite o e-mail cadastrado pelo professor para receber um código de acesso."}</p>
      <Formulario provisorio={provisorio} />
      <p className="mt-8 text-sm text-muted-foreground">Seu e-mail e seus textos serão apagados em 30/04/2027. Até lá, você pode baixar tudo.</p>
    </main>
  );
}
