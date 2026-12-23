import { createHash, randomBytes, randomInt } from "node:crypto";
import type { Banco } from "./banco.ts";

export type Usuario = { id: string; email: string; papel: "aluno" | "professor" };
export type Pedido = "enviado" | "nao-cadastrado" | "muitos-pedidos" | "falha-no-envio";

export const DIAS_DE_SESSAO = 60;
export const MINUTOS_DO_CODIGO = 15;
const TENTATIVAS = 5;
const PEDIDOS_POR_HORA = 5;

export const normalizar = (email: string) => email.trim().toLowerCase();
const sha256 = (texto: string) => createHash("sha256").update(texto).digest("hex");
const hashDoCodigo = (usuarioId: string, codigo: string) => sha256(`${usuarioId}:${codigo}`);

export async function gerarCodigo(db: Banco, usuarioId: string, origem: "email" | "professor") {
  const codigo = String(randomInt(1_000_000)).padStart(6, "0");
  await db("UPDATE codigos SET encerrado = true WHERE usuario_id = $1", [usuarioId]);
  await db(
    "INSERT INTO codigos (usuario_id, hash, origem, expira_em) VALUES ($1, $2, $3, now() + make_interval(mins => $4))",
    [usuarioId, hashDoCodigo(usuarioId, codigo), origem, MINUTOS_DO_CODIGO],
  );
  return codigo;
}

export async function pedirCodigo(db: Banco, email: string, enviar: (para: string, codigo: string) => Promise<void>): Promise<Pedido> {
  const [usuario] = await db<Usuario>("SELECT id, email FROM usuarios WHERE email = $1", [normalizar(email)]);
  if (!usuario) return "nao-cadastrado";
  const [{ pedidos }] = await db<{ pedidos: number }>(
    "SELECT count(*)::int AS pedidos FROM codigos WHERE usuario_id = $1 AND origem = 'email' AND criado_em > now() - interval '1 hour'",
    [usuario.id],
  );
  if (pedidos >= PEDIDOS_POR_HORA) return "muitos-pedidos";
  const codigo = await gerarCodigo(db, usuario.id, "email");
  try {
    await enviar(usuario.email, codigo);
    return "enviado";
  } catch (erro) {
    console.error("Falha no envio do código:", erro instanceof Error ? erro.message : "erro desconhecido");
    return "falha-no-envio";
  }
}

// Devolve o token da sessão, ou null se o código não vale.
export async function entrar(db: Banco, email: string, codigo: string): Promise<string | null> {
  // A tentativa é contada antes da comparação, para que pedidos simultâneos não passem do limite.
  const [tentativa] = await db<{ id: string; usuario_id: string; hash: string }>(
    `UPDATE codigos SET tentativas = tentativas + 1
     WHERE usuario_id = (SELECT id FROM usuarios WHERE email = $1) AND NOT encerrado AND expira_em > now() AND tentativas < $2
     RETURNING id, usuario_id, hash`,
    [normalizar(email), TENTATIVAS],
  );
  if (!tentativa || tentativa.hash !== hashDoCodigo(tentativa.usuario_id, codigo.trim())) return null;
  const usado = await db("UPDATE codigos SET encerrado = true WHERE id = $1 AND NOT encerrado RETURNING id", [tentativa.id]);
  if (!usado.length) return null;
  const token = randomBytes(32).toString("base64url");
  await db("INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES ($1, $2, now() + make_interval(days => $3))", [sha256(token), tentativa.usuario_id, DIAS_DE_SESSAO]);
  await db("UPDATE usuarios SET ultimo_acesso = now() WHERE id = $1", [tentativa.usuario_id]);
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
