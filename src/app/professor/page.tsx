import { Cabecalho } from "@/components/cabecalho";
import { percentual } from "@/components/saldo";
import { banco } from "@/lib/banco";
import { dolares } from "@/lib/formato";
import { gastoTotal, situacao } from "@/lib/gasto";
import { exigirProfessor } from "@/lib/sessao";
import { listarAlunos } from "@/lib/turma";
import { AcoesDoAluno, Cadastro, LimiteDoAluno } from "./formularios";

const quando = (data: Date | null) => data?.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) ?? "Ainda não entrou";

export default async function Professor() {
  const usuario = await exigirProfessor();
  const db = await banco();
  const total = await gastoTotal(db);
  const alunos = await listarAlunos(db);
  return (
    <>
      <Cabecalho usuario={usuario} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="font-heading text-3xl font-bold text-primary">Painel do professor</h1>
        <p className="mt-2 text-muted-foreground">Os textos dos alunos não são visíveis aqui.</p>
        <section className="mt-8 max-w-xl">
          <h2 className="font-heading text-xl font-semibold">Cadastrar alunos</h2>
          <Cadastro />
        </section>
        <section className="mt-10">
          <h2 className="font-heading text-xl font-semibold">Alunos cadastrados: {alunos.length}</h2>
          <p className="mt-2">Gasto total do app: {dolares(total.gasto)}</p>
          <p className="text-sm text-muted-foreground">Inclui o seu uso e o de alunos removidos. Compare com o Console da Anthropic.{total.perdidas > 0 && ` Chamadas sem custo registrado, por queda do servidor: ${total.perdidas}.`}</p>
          <div className="mt-3 overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted">
                <tr><th className="p-3 font-medium">E-mail</th><th className="p-3 font-medium">Último acesso</th><th className="p-3 font-medium">Gasto</th><th className="p-3 font-medium">Limite, em US$</th><th className="p-3 text-right font-medium">Ações</th></tr>
              </thead>
              <tbody>
                {alunos.map((a) => (
                  <tr key={a.id} className="border-t">
                    <td className="p-3">{a.email}</td>
                    <td className="p-3">{quando(a.ultimo_acesso)}</td>
                    <td className={`p-3 whitespace-nowrap tabular-nums ${situacao(a) === "normal" ? "" : "font-semibold text-error"}`}>{dolares(a.gasto)} ({percentual(a)}%)</td>
                    <td className="p-3"><LimiteDoAluno id={a.id} email={a.email} limite={a.limite.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} /></td>
                    <td className="p-3"><AcoesDoAluno id={a.id} email={a.email} /></td>
                  </tr>
                ))}
                {!alunos.length && <tr><td colSpan={5} className="p-3 text-muted-foreground">Nenhum aluno cadastrado.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </>
  );
}
