import { progressoApp } from "./app.ts";
import type { Banco } from "./banco.ts";
import { progressoCerebro } from "./cerebro.ts";
import { MODELOS, type Modelo } from "./cerebro-modelos.ts";
import type { Trilha } from "./gasto.ts";
import { progressoSkill } from "./skill.ts";

export type Etapa = { id: string; nome: string; trilha: Trilha; endereco: string; feitos: number; total: number };

// Na ordem em que o aluno faz.
const ETAPAS: (Omit<Etapa, "feitos" | "total"> & { medir: (db: Banco, usuarioId: string) => Promise<{ feitos: number; total: number }> })[] = [
  { id: "cerebro", nome: "Meu Segundo Cérebro", trilha: "cobertura", endereco: "/cerebro", medir: progressoCerebro },
  { id: "skill", nome: "Minha Skill", trilha: "skill", endereco: "/skill", medir: progressoSkill },
  { id: "app", nome: "Meu App", trilha: "app", endereco: "/meu-app", medir: progressoApp },
];

export const progressoDe = (db: Banco, usuarioId: string): Promise<Etapa[]> =>
  Promise.all(ETAPAS.map(async ({ medir, ...e }) => ({ ...e, ...(await medir(db, usuarioId)) })));

export const concluida = (e: Pick<Etapa, "feitos" | "total">) => e.total > 0 && e.feitos === e.total;

export function resumoDaTurma(alunos: Etapa[][]) {
  return (alunos[0] ?? []).map(({ id, nome, trilha }, i) => ({
    id, nome, trilha, concluiram: alunos.filter((a) => concluida(a[i])).length,
  }));
}

// O modelo do cérebro de cada aluno. O assunto não sai daqui: o painel só mostra o ponto de partida.
export const modelosDosAlunos = async (db: Banco) => new Map((await db<{ id: string; modelo: Modelo }>("SELECT usuario_id AS id, modelo FROM cerebros WHERE usuario_id IS NOT NULL")).map((c) => [c.id, MODELOS[c.modelo].nome]));

export const resumoDosModelos = (modelos: Map<string, string>) =>
  Object.values(MODELOS).map(({ nome }) => ({ nome, alunos: [...modelos.values()].filter((m) => m === nome).length })).filter((m) => m.alunos);

// O painel mostra se publicou, nunca o endereço.
export const quemPublicou = async (db: Banco) => new Set((await db<{ id: string }>("SELECT usuario_id AS id FROM apps WHERE publicado_em IS NOT NULL")).map((a) => a.id));

// A Cobertura é a trilha mais cara e vem antes das outras duas.
export const guardarSaldo = (disponivel: number, etapas: Pick<Etapa, "trilha" | "feitos" | "total">[]) =>
  disponivel > 0 && disponivel < 3 && etapas.some((e) => e.trilha !== "cobertura" && !concluida(e));
