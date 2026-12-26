// As três trilhas são independentes. Aqui fica a ordem das telas de cada uma, que o cabeçalho, a tela inicial e os botões "Próxima" seguem.
import { progressoApp } from "./app.ts";
import type { Banco } from "./banco.ts";
import { cerebroDe, passosDoCerebro } from "./cerebro.ts";
import { coberturaDe } from "./cobertura.ts";
import type { Trilha } from "./gasto.ts";
import { progressoSkill } from "./skill.ts";

export type Tela = { nome: string; endereco: string; feita: boolean };
// `passos` vai na barra da trilha; sem endereço, só mostra o andamento.
export type Andamento = { id: Trilha; nome: string; telas: Tela[]; passos: { nome: string; endereco?: string; feito: boolean }[]; feitos: number; total: number; consultas?: { nome: string; endereco: string }[] };

export const TRILHAS: { id: Trilha; nome: string; endereco: string }[] = [
  { id: "cobertura", nome: "Meu Segundo Cérebro", endereco: "/cerebro" },
  { id: "skill", nome: "Minha Skill", endereco: "/skill" },
  { id: "app", nome: "Meu App", endereco: "/meu-app" },
];

const PASSOS = {
  skill: ["Tarefa", "Fazer uma vez", "Virar skill", "Testar", "Conferir", "Aprovar"],
  app: ["Ideia", "Spec", "Critérios", "Plano", "Testar", "Aprovar"],
};

export async function trilhaDe(db: Banco, usuarioId: string, id: Trilha): Promise<Andamento> {
  const { nome, endereco } = TRILHAS.find((t) => t.id === id)!;
  if (id === "cobertura") return trilhaDoCerebro(db, usuarioId);
  const { feitos, total } = await (id === "skill" ? progressoSkill : progressoApp)(db, usuarioId);
  return { id, nome, telas: [{ nome, endereco, feita: feitos === total }], passos: PASSOS[id].map((p, i) => ({ nome: p, feito: i < feitos })), feitos, total };
}

// Os sete passos do cérebro.
const PASSOS_DO_CEREBRO: { nome: string; endereco: string }[] = [
  { nome: "Assunto", endereco: "/cerebro/assunto" },
  { nome: "Fontes", endereco: "/cerebro/fontes" },
  { nome: "Estrutura", endereco: "/cerebro/estrutura" },
  { nome: "Páginas", endereco: "/cerebro/paginas" },
  { nome: "Nova fonte", endereco: "/cerebro/nova-fonte" },
  { nome: "Perguntar e revisar", endereco: "/chat" },
  { nome: "Levar", endereco: "/cerebro/levar" },
];

// As ferramentas de cada modelo. Quem só escolheu empresas para um dossiê, sem cérebro, tem as da cobertura.
const CONTRATO = { nome: "Contrato", endereco: "/contrato" };
const DA_COBERTURA = [{ nome: "Números", endereco: "/numeros" }, { nome: "Comparáveis", endereco: "/comparaveis" }, CONTRATO, { nome: "Dossiê", endereco: "/dossie" }];

export async function trilhaDoCerebro(db: Banco, usuarioId: string): Promise<Andamento> {
  const [feitos, cerebro, setor] = await Promise.all([passosDoCerebro(db, usuarioId), cerebroDe(db, usuarioId), coberturaDe(db, usuarioId)]);
  const modelo = cerebro?.modelo ?? (setor ? "cobertura" : null);
  const passos = PASSOS_DO_CEREBRO.map((p, i) => ({ ...p, feito: feitos[i] }));
  const telas = passos.map(({ nome, endereco, feito }) => ({ nome, endereco, feita: feito }));
  return { id: "cobertura", nome: "Meu Segundo Cérebro", telas, passos, feitos: feitos.filter(Boolean).length, total: feitos.length, consultas: modelo === "cobertura" ? DA_COBERTURA : modelo === "contratos" ? [CONTRATO] : [] };
}

export const pendente = (t: Pick<Andamento, "telas">, menos?: string) => t.telas.find((x) => !x.feita && x.endereco !== menos);

export function vizinhas(t: Pick<Andamento, "telas">, endereco: string): { anterior?: Tela; proxima?: Tela } {
  const i = t.telas.findIndex((x) => x.endereco === endereco);
  return i < 0 ? {} : { anterior: t.telas[i - 1], proxima: t.telas[i + 1] };
}
