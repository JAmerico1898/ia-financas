import { progressoApp } from "./app.ts";
import type { Banco } from "./banco.ts";
import { progressoChat } from "./chat.ts";
import { coberturaDe } from "./cobertura.ts";
import { progressoComparaveis } from "./comparaveis.ts";
import { progressoContrato } from "./contrato.ts";
import type { Trilha } from "./gasto.ts";
import { paginasDe } from "./paginas.ts";
import { progressoSkill } from "./skill.ts";
import { estados } from "./wiki.ts";

export type Etapa = { id: string; nome: string; trilha: Trilha; endereco: string; feitos: number; total: number };

async function progressoWiki(db: Banco, usuarioId: string) {
  const c = await coberturaDe(db, usuarioId);
  if (!c) return { feitos: 0, total: 0 };
  const situacao = await estados(db, usuarioId, c.setor.id), paginas = paginasDe(c);
  return { feitos: paginas.filter((p) => situacao[p.chave] === "aprovada").length, total: paginas.length };
}

// Na ordem em que o aluno faz.
const ETAPAS: (Omit<Etapa, "feitos" | "total"> & { medir: (db: Banco, usuarioId: string) => Promise<{ feitos: number; total: number }> })[] = [
  { id: "wiki", nome: "Wiki", trilha: "cobertura", endereco: "/wiki", medir: progressoWiki },
  { id: "comparaveis", nome: "Comparáveis", trilha: "cobertura", endereco: "/comparaveis", medir: progressoComparaveis },
  { id: "contrato", nome: "Contrato", trilha: "cobertura", endereco: "/contrato", medir: progressoContrato },
  { id: "chat", nome: "Use sua cobertura", trilha: "cobertura", endereco: "/chat", medir: progressoChat },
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

// O painel mostra se publicou, nunca o endereço.
export const quemPublicou = async (db: Banco) => new Set((await db<{ id: string }>("SELECT usuario_id AS id FROM apps WHERE publicado_em IS NOT NULL")).map((a) => a.id));

// A Cobertura é a trilha mais cara e vem antes das outras duas.
export const guardarSaldo = (disponivel: number, etapas: Pick<Etapa, "trilha" | "feitos" | "total">[]) =>
  disponivel > 0 && disponivel < 3 && etapas.some((e) => e.trilha !== "cobertura" && !concluida(e));
