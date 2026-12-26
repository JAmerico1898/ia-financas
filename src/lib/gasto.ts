import type Anthropic from "@anthropic-ai/sdk";
import type { Banco } from "./banco.ts";

export type Trilha = "cobertura" | "skill" | "app";
export type Uso = { entrada: number; escrita: number; leitura: number; saida: number; raciocinio: number; buscas: number };
export type Saldo = { limite: number; gasto: number; reservado: number; disponivel: number };

export const MAXIMO_DE_SAIDA = 8000; // tokens; a maior resposta do protótipo teve 5,1 mil
export const SAIDA_DA_WIKI = 16_000; // para ler a wiki inteira: com dez páginas, só o raciocínio usou 5,9 mil
const MINUTOS_DA_RESERVA = 10; // uma função da Vercel dura no máximo 5
const LIMITE_MAXIMO = 200;
// US$ por token. A escrita e a leitura são do cache; a busca é por unidade.
const SONNET = { entrada: 2e-6, escrita: 2.5e-6, leitura: 0.1e-6, saida: 10e-6, busca: 0.01 };
const HAIKU = { entrada: 0.1e-6, escrita: 0.125e-6, leitura: 0.01e-6, saida: 0.5e-6, busca: 0.01 };
const HAIKU_LONGO = { entrada: 0.5e-6, escrita: 0.625e-6, leitura: 0.05e-6, saida: 2.5e-6, busca: 0.01 }; // pedido com mais de 100 mil tokens
export type Modelo = "claude-sonnet-5-6" | "claude-haiku-5-5";
const precoDe = (modelo: Modelo, tokensDoPedido: number) => (modelo === "claude-sonnet-5-6" ? SONNET : tokensDoPedido > 100_000 ? HAIKU_LONGO : HAIKU);
// Reserva por busca: o preço dela mais 32 mil tokens de resultados. O medido foi de cerca de 9 mil.
const RESERVA_POR_BUSCA = SONNET.busca + 32_000 * SONNET.escrita;

// Guardar uma página da web ou um PDF pelo endereço. O tamanho só se conhece depois: cobre o maior pedido que o Haiku aceita, 1 milhão de tokens.
export const RESERVA_PARA_LER = 0.51;

// Medido na API: 2,3 em português corrido e 1,7 na página de ITR com mais números.
const BYTES_POR_TOKEN = 1.5;

// O raciocínio já está na saída.
export function custoDe(u: Uso, modelo: Modelo = "claude-sonnet-5-6") {
  const preco = precoDe(modelo, u.entrada + u.escrita + u.leitura);
  return u.entrada * preco.entrada + u.escrita * preco.escrita + u.leitura * preco.leitura + u.saida * preco.saida + u.buscas * preco.busca;
}

export function reservaPara(p: { system: string; messages: Anthropic.MessageParam[]; buscas?: number; modelo?: Modelo; maximoDeSaida?: number; ler?: object }) {
  if (p.ler) return RESERVA_PARA_LER;
  const tokens = new TextEncoder().encode(p.system + JSON.stringify(p.messages)).length / BYTES_POR_TOKEN;
  const preco = precoDe(p.modelo ?? "claude-sonnet-5-6", tokens);
  return tokens * preco.escrita + (p.maximoDeSaida ?? MAXIMO_DE_SAIDA) * preco.saida + (p.buscas ?? 0) * RESERVA_POR_BUSCA;
}

// Reserva de chamada que nunca terminou, porque o servidor caiu: volta ao saldo.
const liberarVencidas = (db: Banco) => db(
  `WITH vencidas AS (
     UPDATE chamadas SET estado = 'perdida', encerrada_em = now()
     WHERE estado = 'reservada' AND criada_em < now() - make_interval(mins => $1)
     RETURNING usuario_id, reserva
   )
   UPDATE usuarios SET comprometido = comprometido - v.total
   FROM (SELECT usuario_id, sum(reserva) AS total FROM vencidas GROUP BY usuario_id) v WHERE usuarios.id = v.usuario_id`,
  [MINUTOS_DA_RESERVA],
);

// Conferir o saldo e reservar no mesmo UPDATE impede que chamadas simultâneas usem o mesmo saldo.
// Devolve o número da chamada, ou null se não cabe.
export async function reservar(db: Banco, usuarioId: string, p: { trilha: Trilha; etapa: string; reserva: number }): Promise<string | null> {
  await liberarVencidas(db);
  const [chamada] = await db<{ id: string }>(
    `WITH u AS (
       UPDATE usuarios SET comprometido = comprometido + $2::numeric(10, 6)
       WHERE id = $1 AND comprometido + $2::numeric(10, 6) <= limite RETURNING id
     )
     INSERT INTO chamadas (usuario_id, reserva, trilha, etapa) SELECT id, $2::numeric(10, 6), $3, $4 FROM u RETURNING id`,
    [usuarioId, p.reserva, p.trilha, p.etapa],
  );
  return chamada?.id ?? null;
}

// Troca a reserva pelo custo. Só age sobre reserva em aberto: repetir não muda nada.
export async function encerrar(db: Banco, chamadaId: string, estado: "concluida" | "falhou" | "interrompida", uso: Uso, custo: number) {
  await db(
    `WITH c AS (
       UPDATE chamadas SET estado = $2, custo = $3, entrada = $4, escrita = $5, leitura = $6, saida = $7, raciocinio = $8, buscas = $9, encerrada_em = now()
       WHERE id = $1 AND estado = 'reservada' RETURNING usuario_id, reserva, custo
     )
     UPDATE usuarios SET comprometido = comprometido - c.reserva + c.custo FROM c WHERE usuarios.id = c.usuario_id`,
    [chamadaId, estado, custo, uso.entrada, uso.escrita, uso.leitura, uso.saida, uso.raciocinio, uso.buscas],
  );
}

export async function saldoDe(db: Banco, usuarioId: string): Promise<Saldo> {
  await liberarVencidas(db);
  const [saldo] = await db<Saldo>(
    `SELECT limite::float8 AS limite, (comprometido - r.total)::float8 AS gasto, r.total::float8 AS reservado, greatest(limite - comprometido, 0)::float8 AS disponivel
     FROM usuarios, LATERAL (SELECT coalesce(sum(reserva), 0) AS total FROM chamadas WHERE usuario_id = usuarios.id AND estado = 'reservada') r
     WHERE id = $1`,
    [usuarioId],
  );
  return saldo;
}

export const situacao = (s: Pick<Saldo, "gasto" | "limite">) => (s.gasto >= s.limite ? "esgotado" : s.gasto >= s.limite * 0.8 ? "aviso" : "normal");

// Todo o gasto do app, com o do professor e o de alunos removidos, para comparar com o Console.
export async function gastoTotal(db: Banco) {
  await liberarVencidas(db);
  const [t] = await db<{ gasto: number; perdidas: number }>("SELECT coalesce(sum(custo), 0)::float8 AS gasto, (count(*) FILTER (WHERE estado = 'perdida'))::int AS perdidas FROM chamadas");
  return t;
}

export function lerLimite(texto: string): number | null {
  if (!/^\d+([.,]\d{1,2})?$/.test(texto.trim())) return null;
  const valor = Number(texto.trim().replace(",", "."));
  return valor <= LIMITE_MAXIMO ? valor : null;
}

export async function mudarLimite(db: Banco, usuarioId: string, limite: number) {
  await db("UPDATE usuarios SET limite = $2 WHERE id = $1", [usuarioId, limite]);
}
