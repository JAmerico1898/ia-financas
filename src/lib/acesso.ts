import { createHash, randomBytes, randomInt } from "node:crypto";
import type { Banco } from "./banco.ts";

export type Usuario = { id: string; email: string; papel: "aluno" | "professor" };
export type Pedido = "enviado" | "nao-cadastrado" | "muitos-pedidos" | "falha-no-envio";

export const DIAS_DE_SESSAO = 60;
export const MINUTOS_DO_CODIGO = 15;
const TENTATIVAS = 5;
const PEDIDOS_POR_HORA = 5;
const PEDIDOS_POR_DIA = 10;

export const normalizar = (email: string) => email.trim().toLowerCase();
const sha256 = (texto: string) => createHash("sha256").update(texto).digest("hex");
const hashDoCodigo = (usuarioId: string, codigo: string) => sha256(`${usuarioId}:${codigo}`);

// Código pedido por e-mail vale só no navegador que o pediu; o gerado pelo professor vale em qualquer um.
export async function gerarCodigo(db: Banco, usuarioId: string, origem: "email" | "professor", navegador?: string) {
  const codigo = String(randomInt(1_000_000)).padStart(6, "0");
  const navegadorHash = navegador ? sha256(navegador) : null;
  await db("UPDATE codigos SET encerrado = true WHERE usuario_id = $1 AND origem = $2 AND navegador_hash IS NOT DISTINCT FROM $3", [usuarioId, origem, navegadorHash]);
  await db(
    "INSERT INTO codigos (usuario_id, hash, origem, navegador_hash, expira_em) VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))",
    [usuarioId, hashDoCodigo(usuarioId, codigo), origem, navegadorHash, MINUTOS_DO_CODIGO],
  );
  return codigo;
}

export async function pedirCodigo(db: Banco, email: string, navegador: string, enviar: (para: string, codigo: string) => Promise<void>): Promise<Pedido> {
  const [usuario] = await db<Usuario>("SELECT id, email FROM usuarios WHERE email = $1", [normalizar(email)]);
  if (!usuario) return "nao-cadastrado";
  // Conferir e contar no mesmo comando impede que pedidos simultâneos passem do limite.
  const contado = await db(
    `UPDATE usuarios SET
       pedidos_na_hora = CASE WHEN hora_inicio < now() - interval '1 hour' THEN 1 ELSE pedidos_na_hora + 1 END,
       hora_inicio = CASE WHEN hora_inicio < now() - interval '1 hour' THEN now() ELSE hora_inicio END,
       pedidos_no_dia = CASE WHEN dia_inicio < now() - interval '1 day' THEN 1 ELSE pedidos_no_dia + 1 END,
       dia_inicio = CASE WHEN dia_inicio < now() - interval '1 day' THEN now() ELSE dia_inicio END
     WHERE id = $1
       AND (pedidos_na_hora < $2 OR hora_inicio < now() - interval '1 hour')
       AND (pedidos_no_dia < $3 OR dia_inicio < now() - interval '1 day')
     RETURNING id`,
    [usuario.id, PEDIDOS_POR_HORA, PEDIDOS_POR_DIA],
  );
  if (!contado.length) return "muitos-pedidos";
  const codigo = await gerarCodigo(db, usuario.id, "email", navegador);
  try {
    await enviar(usuario.email, codigo);
    return "enviado";
  } catch (erro) {
    console.error("Falha no envio do código:", erro instanceof Error ? erro.message : "erro desconhecido");
    return "falha-no-envio";
  }
}

// Devolve o token da sessão, ou null se o código não vale.
export async function entrar(db: Banco, email: string, codigo: string, navegador: string | undefined): Promise<string | null> {
  // A tentativa é contada antes da comparação, para que tentativas simultâneas não passem do limite.
  const tentados = await db<{ id: string; usuario_id: string; hash: string }>(
    `UPDATE codigos SET tentativas = tentativas + 1
     WHERE usuario_id = (SELECT id FROM usuarios WHERE email = $1) AND (origem = 'professor' OR navegador_hash = $2)
       AND NOT encerrado AND expira_em > now() AND tentativas < $3
     RETURNING id, usuario_id, hash`,
    [normalizar(email), navegador ? sha256(navegador) : null, TENTATIVAS],
  );
  const certo = tentados.find((t) => t.hash === hashDoCodigo(t.usuario_id, codigo.trim()));
  if (!certo) return null;
  const usado = await db("UPDATE codigos SET encerrado = true WHERE id = $1 AND NOT encerrado RETURNING id", [certo.id]);
  if (!usado.length) return null;
  return abrirSessao(db, certo.usuario_id);
}

// Provisório, enquanto o envio de e-mail não funciona: a chave fixa abre só a conta do professor.
// É longa e sorteada, por isso não há contagem de tentativas.
export async function entrarComChave(db: Banco, email: string, chave: string, esperada: string | undefined): Promise<string | null> {
  if (!esperada || esperada.length < 16 || sha256(chave.trim()) !== sha256(esperada)) return null;
  const [usuario] = await db<{ id: string }>("SELECT id FROM usuarios WHERE email = $1 AND papel = 'professor'", [normalizar(email)]);
  return usuario ? abrirSessao(db, usuario.id) : null;
}

async function abrirSessao(db: Banco, usuarioId: string) {
  const token = randomBytes(32).toString("base64url");
  await db("INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES ($1, $2, now() + make_interval(days => $3))", [sha256(token), usuarioId, DIAS_DE_SESSAO]);
  await db("UPDATE usuarios SET ultimo_acesso = now() WHERE id = $1", [usuarioId]);
  return token;
}

export async function usuarioDaSessao(db: Banco, token: string): Promise<Usuario | null> {
  const [usuario] = await db<Usuario>(
    "SELECT u.id, u.email, u.papel FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = $1 AND s.expira_em > now()",
    [sha256(token)],
  );
  return usuario ?? null;
}

export async function sair(db: Banco, token: string) {
  await db("DELETE FROM sessoes WHERE token_hash = $1", [sha256(token)]);
}
