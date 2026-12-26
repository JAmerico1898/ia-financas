import { Cabecalho } from "@/components/cabecalho";
import { percentual } from "@/components/saldo";
import { banco } from "@/lib/banco";
import { dolares } from "@/lib/formato";
import { gastoTotal, situacao } from "@/lib/gasto";
import { modelosDosAlunos, progressoDe, quemPublicou, resumoDaTurma, resumoDosModelos, type Etapa } from "@/lib/progresso";
import { exigirProfessor } from "@/lib/sessao";
import { listarAlunos } from "@/lib/turma";
import { AcoesDoAluno, Cadastro, LimiteDoAluno } from "./formularios";

const quando = (data: Date | null) => data?.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) ?? "Ainda não entrou";

const TRILHAS = [["cobertura", "Segundo Cérebro"], ["skill", "Minha Skill"], ["app", "Meu App"]] as const;
const passos = (etapas: Etapa[], trilha: Etapa["trilha"]) => {
  const da = etapas.filter((e) => e.trilha === trilha);
  return `${da.reduce((n, e) => n + e.feitos, 0)} de ${da.reduce((n, e) => n + e.total, 0)}`;
};

export default async function Professor() {
  const usuario = await exigirProfessor();
  const db = await banco();
  const total = await gastoTotal(db);
  const alunos = await listarAlunos(db);
  const [publicaram, modelos, progresso] = await Promise.all([quemPublicou(db), modelosDosAlunos(db), Promise.all(alunos.map((a) => progressoDe(db, a.id)))]);
  return (
    <>
      <Cabecalho usuario={usuario} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="font-heading text-3xl font-bold text-primary">Painel do professor</h1>
        <p className="mt-2 text-muted-foreground">Os textos e os assuntos dos alunos não são visíveis aqui.</p>
        <section className="mt-8 max-w-xl">
          <h2 className="font-heading text-xl font-semibold">Cadastrar alunos</h2>
          <Cadastro />
        </section>
        <section className="mt-10">
          <h2 className="font-heading text-xl font-semibold">Alunos cadastrados: {alunos.length}</h2>
          <p className="mt-2">Gasto total do app: {dolares(total.gasto)}</p>
          <p className="text-sm text-muted-foreground">Inclui o seu uso e o de alunos removidos. Compare com o Console da Anthropic.{total.perdidas > 0 && ` Chamadas sem custo registrado, por queda do servidor: ${total.perdidas}.`}</p>
          {alunos.length > 0 && (
            <>
              <h3 className="mt-6 font-heading font-semibold">Quantos concluíram cada etapa</h3>
              <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                {resumoDaTurma(progresso).map((e) => <li key={e.id}>{e.nome}: <span className="font-medium tabular-nums">{e.concluiram} de {alunos.length}</span></li>)}
                <li>Publicaram o app: <span className="font-medium tabular-nums">{alunos.filter((a) => publicaram.has(a.id)).length} de {alunos.length}</span></li>
              </ul>
              {modelos.size > 0 && (
                <>
                  <h3 className="mt-4 font-heading font-semibold">Pontos de partida do segundo cérebro</h3>
                  <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">{resumoDosModelos(modelos).map((m) => <li key={m.nome}>{m.nome}: <span className="font-medium tabular-nums">{m.alunos}</span></li>)}</ul>
                </>
              )}
            </>
          )}
          <div tabIndex={0} role="region" aria-label="Alunos cadastrados" className="mt-6 overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted">
                <tr><th className="p-3 font-medium">E-mail</th><th className="p-3 font-medium">Último acesso</th>{TRILHAS.map(([id, nome]) => <th key={id} className="p-3 font-medium">{nome}, passos</th>)}<th className="p-3 font-medium">Gasto</th><th className="p-3 font-medium">Limite, em US$</th><th className="p-3 text-right font-medium">Ações</th></tr>
              </thead>
              <tbody>
                {alunos.map((a, i) => (
                  <tr key={a.id} className="border-t">
                    <td className="p-3">{a.email}</td>
                    <td className="p-3">{quando(a.ultimo_acesso)}</td>
                    {TRILHAS.map(([id]) => <td key={id} className="p-3 whitespace-nowrap tabular-nums">{passos(progresso[i], id)}{id === "cobertura" && modelos.has(a.id) && <span className="block text-muted-foreground">{modelos.get(a.id)}</span>}{id === "app" && publicaram.has(a.id) && <span className="block text-muted-foreground">publicou</span>}</td>)}
                    <td className={`p-3 whitespace-nowrap tabular-nums ${situacao(a) === "normal" ? "" : "font-semibold text-error"}`}>{dolares(a.gasto)} ({percentual(a)}%)</td>
                    <td className="p-3"><LimiteDoAluno id={a.id} email={a.email} limite={a.limite.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} /></td>
                    <td className="p-3"><AcoesDoAluno id={a.id} email={a.email} /></td>
                  </tr>
                ))}
                {!alunos.length && <tr><td colSpan={5 + TRILHAS.length} className="p-3 text-muted-foreground">Nenhum aluno cadastrado.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </>
  );
}
