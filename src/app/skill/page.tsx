import { Cabecalho } from "@/components/cabecalho";
import { Continuidade } from "@/components/continuidade";
import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { saldoDe } from "@/lib/gasto";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDe } from "@/lib/trilhas";
import { arquivoFinal, CAMPOS_DA_FICHA, custosDe, fichasDe, progressoSkill, PROMPT_DA_AULA, regrasDaSkill, regrasDaTarefa, skillDe } from "@/lib/skill";
import { Tarefa } from "./tarefa";
import { Trabalho } from "./trabalho";

export default async function MinhaSkill() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const [skill, saldo, progresso, cobertura, trilha] = await Promise.all([skillDe(db, usuario.id), saldoDe(db, usuario.id), progressoSkill(db, usuario.id), coberturaDe(db, usuario.id), trilhaDe(db, usuario.id, "skill")]);
  const fichas = !skill && cobertura ? await fichasDe(db, usuario.id, cobertura) : [];
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/skill" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="font-heading text-3xl font-bold text-primary">Minha Skill</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Uma skill é um arquivo de texto que ensina o Claude a fazer uma tarefa sua do mesmo jeito, sempre. Aqui você faz a tarefa uma vez, transforma em skill e testa em outro caso.</p>
        <p className="mt-4 font-medium">{progresso.feitos} de {progresso.total} passos feitos</p>
        {skill
          ? <Trabalho
              skill={{ ...skill, versoes: skill.versoes.map((v) => ({ numero: v.numero, origem: v.origem, quando: new Date(v.criada_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) })) }}
              final={skill.aprovada ? arquivoFinal(skill) : ""}
              custos={custosDe(skill)}
              saldo={saldo.disponivel}
              promptDaAula={PROMPT_DA_AULA}
              regras={{ tarefa: regrasDaTarefa(), skill: regrasDaSkill() }}
            />
          : (
            <section className="mt-8 rounded-lg border bg-card p-6">
              <h2 className="font-heading text-xl font-semibold">1. Escolha a tarefa</h2>
              <p className="mt-2 max-w-prose text-muted-foreground">Descreva uma tarefa que você repete, como a ficha de uma empresa ou o resumo de um fato relevante.</p>
              <Tarefa fichas={fichas} daFicha={CAMPOS_DA_FICHA} />
            </section>
          )}
        <Continuidade trilha={trilha} aqui="/skill" />
      </main>
    </>
  );
}
