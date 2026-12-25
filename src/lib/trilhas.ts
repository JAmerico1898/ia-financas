// As três trilhas são independentes. Aqui fica a ordem das telas de cada uma, que o cabeçalho, a tela inicial e os botões "Próxima" seguem.
import { progressoApp } from "./app.ts";
import type { Banco } from "./banco.ts";
import { passosDoCerebro } from "./cerebro.ts";
import { progressoChat } from "./chat.ts";
import { coberturaDe } from "./cobertura.ts";
import { progressoComparaveis } from "./comparaveis.ts";
import { progressoContrato } from "./contrato.ts";
import type { Trilha } from "./gasto.ts";
import { paginasDe } from "./paginas.ts";
import { progressoSkill } from "./skill.ts";
import { estados } from "./wiki.ts";

export type Tela = { nome: string; endereco: string; feita: boolean };
// `passos` vai na barra da trilha; sem endereço, só mostra o andamento.
export type Andamento = { id: Trilha; nome: string; telas: Tela[]; passos: { nome: string; endereco?: string; feito: boolean }[]; feitos: number; total: number; consultas?: { nome: string; endereco: string }[] };

export const TRILHAS: { id: Trilha; nome: string; endereco: string }[] = [
  { id: "cobertura", nome: "Meu Segundo Cérebro", endereco: "/wiki" },
  { id: "skill", nome: "Minha Skill", endereco: "/skill" },
  { id: "app", nome: "Meu App", endereco: "/meu-app" },
];

const PASSOS = {
  skill: ["Tarefa", "Fazer uma vez", "Virar skill", "Testar", "Conferir", "Aprovar"],
  app: ["Ideia", "Spec", "Critérios", "Plano", "Testar", "Aprovar"],
};

async function cobertura(db: Banco, usuarioId: string): Promise<Pick<Andamento, "telas" | "passos" | "consultas">> {
  const [c, ...etapas] = await Promise.all([coberturaDe(db, usuarioId), progressoComparaveis(db, usuarioId), progressoContrato(db, usuarioId), progressoChat(db, usuarioId)]);
  const [comparaveis, contrato, chat] = etapas.map((e) => e.total > 0 && e.feitos === e.total);
  const situacao = c ? await estados(db, usuarioId, c.setor.id) : {};
  const wiki: Tela[] = c ? paginasDe(c).map((p) => ({ nome: p.titulo, endereco: `/wiki/${p.chave}`, feita: situacao[p.chave] === "aprovada" })) : [{ nome: "Wiki", endereco: "/wiki", feita: false }];
  const setor = { nome: "Setor e empresas", endereco: "/cobertura", feita: Boolean(c) };
  const depois = [
    { nome: "Comparáveis", endereco: "/comparaveis", feita: comparaveis },
    { nome: "Contrato", endereco: "/contrato", feita: contrato },
    { nome: "Use sua cobertura", endereco: "/chat", feita: chat },
  ];
  return {
    consultas: c ? [{ nome: "Números", endereco: "/numeros" }, { nome: "Dossiê", endereco: "/dossie" }] : [],
    telas: [setor, ...wiki, ...depois],
    passos: [setor, { nome: "Wiki", endereco: "/wiki", feita: wiki.every((p) => p.feita) }, ...depois].map(({ feita, ...p }) => ({ ...p, feito: feita })),
  };
}

export async function trilhaDe(db: Banco, usuarioId: string, id: Trilha): Promise<Andamento> {
  const { nome, endereco } = TRILHAS.find((t) => t.id === id)!;
  if (id === "cobertura") {
    const t = await cobertura(db, usuarioId);
    return { id, nome, ...t, feitos: t.telas.filter((x) => x.feita).length, total: t.telas.length };
  }
  const { feitos, total } = await (id === "skill" ? progressoSkill : progressoApp)(db, usuarioId);
  return { id, nome, telas: [{ nome, endereco, feita: feitos === total }], passos: PASSOS[id].map((p, i) => ({ nome: p, feito: i < feitos })), feitos, total };
}

// Os sete passos do cérebro. Sem endereço, a tela do passo ainda não existe.
const PASSOS_DO_CEREBRO: { nome: string; endereco?: string }[] = [
  { nome: "Assunto", endereco: "/cerebro/assunto" },
  { nome: "Fontes", endereco: "/cerebro/fontes" },
  { nome: "Estrutura", endereco: "/cerebro/estrutura" },
  { nome: "Páginas", endereco: "/cerebro/paginas" },
  { nome: "Nova fonte", endereco: "/cerebro/nova-fonte" },
  { nome: "Perguntar e revisar" },
  { nome: "Levar", endereco: "/cerebro/levar" },
];

export async function trilhaDoCerebro(db: Banco, usuarioId: string): Promise<Andamento> {
  const feitos = await passosDoCerebro(db, usuarioId);
  const passos = PASSOS_DO_CEREBRO.map((p, i) => ({ ...p, feito: feitos[i] }));
  const telas = passos.flatMap(({ nome, endereco, feito }) => (endereco ? [{ nome, endereco, feita: feito }] : []));
  return { id: "cobertura", nome: "Meu Segundo Cérebro", telas, passos, feitos: feitos.filter(Boolean).length, total: feitos.length };
}

export const pendente = (t: Pick<Andamento, "telas">, menos?: string) => t.telas.find((x) => !x.feita && x.endereco !== menos);

export function vizinhas(t: Pick<Andamento, "telas">, endereco: string): { anterior?: Tela; proxima?: Tela } {
  const i = t.telas.findIndex((x) => x.endereco === endereco);
  return i < 0 ? {} : { anterior: t.telas[i - 1], proxima: t.telas[i + 1] };
}
