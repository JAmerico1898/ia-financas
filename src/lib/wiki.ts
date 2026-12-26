import type Anthropic from "@anthropic-ai/sdk";
import type { Banco } from "./banco.ts";
import { chamar, type Evento } from "./claude.ts";
import type { Cobertura } from "./cobertura.ts";
import { compactar, marcarNaoRevisado, materialDo, type Material } from "./dossie.ts";
import { reservaPara } from "./gasto.ts";
import { acharPagina, sistema } from "./paginas.ts";
import { hoje, montar, type Fonte } from "./texto.ts";

export type Modo = "gerar" | "revisar" | "pesquisar";
export type Estado = "revisao" | "aprovada";
export type Pagina = { prompt: string | null; versao: number | null; texto: string; fontes: Fonte[]; conclusao: string; estado: Estado; gerando: boolean };
export type Versao = { numero: number; origem: Modo | "editar"; criada_em: Date };

export const MINIMO_DA_CONCLUSAO = 40;
export const MAXIMO_DO_PEDIDO = 4000;
const MAXIMO_DO_TEXTO = 40_000;
const BUSCAS = 4;
const MINUTOS_DA_TRAVA = 6; // uma função da Vercel dura no máximo 5

const LIVRE = "(gerando_ate IS NULL OR gerando_ate < now())";
const ESTA = "usuario_id = $1 AND setor = $2 AND chave = $3";

export async function paginaDe(db: Banco, usuarioId: string, setor: string, chave: string): Promise<Pagina | null> {
  const [p] = await db<Pagina>(
    `SELECT p.prompt, p.versao, p.conclusao, p.estado, NOT ${LIVRE} AS gerando, coalesce(v.texto, '') AS texto, coalesce(v.fontes, '[]'::jsonb) AS fontes
     FROM paginas p LEFT JOIN versoes v ON (v.usuario_id, v.setor, v.chave, v.numero) = (p.usuario_id, p.setor, p.chave, p.versao)
     WHERE p.usuario_id = $1 AND p.setor = $2 AND p.chave = $3`,
    [usuarioId, setor, chave],
  );
  return p ?? null;
}

// Só as páginas que já têm texto.
export async function estados(db: Banco, usuarioId: string, setor: string): Promise<Record<string, Estado>> {
  const linhas = await db<{ chave: string; estado: Estado }>("SELECT chave, estado FROM paginas WHERE usuario_id = $1 AND setor = $2 AND versao IS NOT NULL", [usuarioId, setor]);
  return Object.fromEntries(linhas.map((l) => [l.chave, l.estado]));
}

export const versoesDe = (db: Banco, usuarioId: string, setor: string, chave: string) =>
  db<Versao>(`SELECT numero, origem, criada_em FROM versoes WHERE ${ESTA} ORDER BY numero DESC`, [usuarioId, setor, chave]);

// ---- Claude ----

const listar = (fontes: Fonte[]) => `<fontes>\n${fontes.map((f, i) => `[${i + 1}] ${f.titulo}${f.url && ` (${f.url})`}\n${f.trechos.join("\n")}`).join("\n\n")}\n</fontes>`;

function mensagem(modo: Modo, pedido: string, p: Pick<Pagina, "texto" | "fontes"> | null, material: Material | null): Anthropic.MessageParam[] {
  if (material && modo === "gerar") {
    const base = material.textos.length
      ? `<paginas_aprovadas>\n${material.textos.join("\n\n")}\n</paginas_aprovadas>\n\n${listar(material.fontes)}\n\nUse primeiro as páginas aprovadas acima e pesquise só o que faltar. Os marcadores [1], [2] apontam para as fontes acima: ao usar uma afirmação, copie o marcador dela, e não crie números novos.`
      : "Não há páginas aprovadas: pesquise na web.";
    return [{ role: "user", content: `${pedido}\n\n${base} Termine com "(não revisado)" o título de cada seção escrita, no todo ou em parte, com material que não veio das páginas aprovadas nem da CVM.` }];
  }
  if (modo === "gerar" || !p) return [{ role: "user", content: pedido }];
  const regra = modo === "revisar"
    ? "Faça só a mudança pedida, sem pesquisar, usando apenas o texto e as fontes acima. Se a mudança exigir um fato que não está neles, escreva [sem fonte]."
    : "Pesquise de novo na web e atualize a página com o que achar, conforme o pedido.";
  return [{ role: "user", content: `<pagina>\n${p.texto}\n</pagina>\n\n${listar(p.fontes)}\n\nMUDANÇA PEDIDA\n${pedido}\n\n${regra} Devolva a página inteira. Os marcadores [1], [2] apontam para as fontes acima: mantenha cada um junto da afirmação que ele sustenta e não crie números novos.` }];
}

const chamada = (c: Cobertura, modo: Modo, pedido: string, p: Pick<Pagina, "texto" | "fontes"> | null, material: Material | null) =>
  ({ system: sistema(c), messages: mensagem(modo, pedido, p, material), buscas: modo === "revisar" ? 0 : BUSCAS });

// O máximo que a chamada pode reservar, com o maior pedido que cabe no campo, arredondado para cima.
export const custoMaximo = (c: Cobertura, p: Pagina | null, modo: Modo, material: Material | null = null) => Math.ceil(reservaPara(chamada(c, modo, "\n".repeat(MAXIMO_DO_PEDIDO), p, material)) * 100) / 100;

export type Gerada = { ok: true; aviso?: string } | { ok: false; aviso: string };

export async function gerar(db: Banco, cliente: Anthropic, usuarioId: string, c: Cobertura, chave: string, { modo, pedido }: { modo: Modo; pedido: string }, aoChegar?: (e: Evento) => void, conferirLinks = async (fontes: Fonte[], _conferidas: Fonte[]) => fontes): Promise<Gerada> {
  const setor = c.setor.id, qual = [usuarioId, setor, chave];
  if (!acharPagina(c, chave)) return { ok: false, aviso: "Esta página não faz parte da sua cobertura." };
  if (!pedido.trim()) return { ok: false, aviso: modo === "gerar" ? "Escreva o prompt." : "Escreva o que mudar." };
  if (pedido.length > MAXIMO_DO_PEDIDO) return { ok: false, aviso: `O pedido passa de ${MAXIMO_DO_PEDIDO.toLocaleString("pt-BR")} caracteres. Encurte e tente de novo.` };
  if (modo !== "gerar" && !(await paginaDe(db, usuarioId, setor, chave))?.versao) return { ok: false, aviso: "Gere a página antes de pedir uma mudança." };

  // Conferir e travar no mesmo comando impede pagar duas vezes por dois cliques.
  const [travada] = await db(
    `INSERT INTO paginas (usuario_id, setor, chave, prompt, gerando_ate) VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))
     ON CONFLICT (usuario_id, setor, chave) DO UPDATE SET gerando_ate = excluded.gerando_ate, prompt = coalesce(excluded.prompt, paginas.prompt)
     WHERE paginas.gerando_ate IS NULL OR paginas.gerando_ate < now() RETURNING chave`,
    [...qual, modo === "gerar" ? pedido.trim() : null, MINUTOS_DA_TRAVA],
  );
  if (!travada) return { ok: false, aviso: "Esta página já está sendo escrita. Espere terminar." };
  try {
    const atual = modo === "gerar" ? null : await paginaDe(db, usuarioId, setor, chave);
    const material = await materialDo(db, usuarioId, c, chave);
    const anteriores = atual?.fontes ?? material?.fontes ?? [];
    const r = await chamar(db, cliente, { usuarioId, trilha: "cobertura", etapa: `wiki:${chave}:${modo}`, ...chamada(c, modo, pedido.trim(), atual, material) }, undefined, aoChegar);
    if (!r.ok) return { ok: false, aviso: r.aviso };
    let { texto, fontes } = montar(r.content, anteriores, hoje(), atual?.texto ?? material?.textos.join("\n\n"));
    if (material) ({ texto, fontes } = compactar(marcarNaoRevisado(texto, fontes, material), fontes));
    if (!texto || r.parada === "refusal") return { ok: false, aviso: "O Claude não escreveu a página. Mude o pedido e tente de novo. A chamada foi descontada do saldo." };
    fontes = await conferirLinks(fontes, anteriores);
    await db(
      `WITH p AS (UPDATE paginas SET versao = (SELECT coalesce(max(numero), 0) + 1 FROM versoes WHERE ${ESTA}), estado = 'revisao' WHERE ${ESTA} RETURNING versao)
       INSERT INTO versoes (usuario_id, setor, chave, numero, origem, texto, fontes) SELECT $1, $2, $3, versao, $4, $5, $6::jsonb FROM p`,
      [...qual, modo, texto, JSON.stringify(fontes)],
    );
    return r.parada === "end_turn" ? { ok: true } : { ok: true, aviso: "A resposta chegou ao limite de tamanho, e o texto pode estar cortado no fim. Peça uma página mais curta." };
  } finally {
    await db(`UPDATE paginas SET gerando_ate = NULL WHERE ${ESTA}`, qual);
  }
}

// ---- Aluno. Cada função devolve a mensagem de erro, ou null se deu certo. ----

async function motivo(db: Banco, usuarioId: string, setor: string, chave: string) {
  const p = await paginaDe(db, usuarioId, setor, chave);
  if (!p?.versao) return "Esta página ainda não tem texto.";
  return p.gerando ? "O Claude está escrevendo esta página: geração em andamento. Espere terminar." : "A página mudou em outra aba. Copie o que você escreveu, recarregue e tente de novo.";
}

export async function editar(db: Banco, usuarioId: string, setor: string, chave: string, versao: number, bruto: string): Promise<string | null> {
  const texto = bruto.replace(/\r\n/g, "\n").trim();
  if (!texto) return "O texto está vazio.";
  if (texto.length > MAXIMO_DO_TEXTO) return "O texto passa de 40 mil caracteres.";
  const atual = await paginaDe(db, usuarioId, setor, chave);
  if (atual?.versao === versao && !atual.gerando && atual.texto === texto) return null;
  const [salva] = await db(
    `WITH p AS (
       UPDATE paginas SET versao = (SELECT max(numero) + 1 FROM versoes WHERE ${ESTA}), estado = 'revisao' WHERE ${ESTA} AND versao = $4 AND ${LIVRE} RETURNING versao
     )
     INSERT INTO versoes (usuario_id, setor, chave, numero, origem, texto, fontes)
     SELECT $1, $2, $3, p.versao, 'editar', $5, v.fontes FROM p, versoes v WHERE v.usuario_id = $1 AND v.setor = $2 AND v.chave = $3 AND v.numero = $4 RETURNING numero`,
    [usuarioId, setor, chave, versao, texto],
  );
  return salva ? null : motivo(db, usuarioId, setor, chave);
}

export async function voltar(db: Banco, usuarioId: string, setor: string, chave: string, numero: number): Promise<string | null> {
  const qual = [usuarioId, setor, chave];
  if (!(await db(`SELECT 1 FROM versoes WHERE ${ESTA} AND numero = $4`, [...qual, numero])).length) return "Essa versão não existe.";
  const [mudou] = await db(`UPDATE paginas SET versao = $4, estado = 'revisao' WHERE ${ESTA} AND ${LIVRE} RETURNING versao`, [...qual, numero]);
  return mudou ? null : motivo(db, usuarioId, setor, chave);
}

export async function concluir(db: Banco, usuarioId: string, setor: string, chave: string, versao: number, bruta: string, aprovar: boolean): Promise<string | null> {
  const conclusao = bruta.replace(/\s+/g, " ").trim();
  if (aprovar && conclusao.length < MINIMO_DA_CONCLUSAO) return `Escreva sua conclusão com ${MINIMO_DA_CONCLUSAO} caracteres ou mais.`;
  if (conclusao.length > MAXIMO_DO_PEDIDO) return "A conclusão está longa demais.";
  const [salva] = await db(
    `UPDATE paginas SET conclusao = $5, estado = $6 WHERE ${ESTA} AND versao = $4 AND ${LIVRE} RETURNING versao`,
    [usuarioId, setor, chave, versao, conclusao, aprovar ? "aprovada" : "revisao"],
  );
  return salva ? null : motivo(db, usuarioId, setor, chave);
}
