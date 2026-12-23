import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { DIAS_DE_SESSAO, sair, usuarioDaSessao } from "./acesso";
import { banco } from "./banco";

const COOKIE = "sessao";
const NAVEGADOR = "navegador";
const opcoes = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;

export const navegadorAtual = async () => (await cookies()).get(NAVEGADOR)?.value;

export async function identificarNavegador() {
  const atual = await navegadorAtual();
  if (atual) return atual;
  const novo = randomBytes(32).toString("base64url");
  (await cookies()).set(NAVEGADOR, novo, { ...opcoes, maxAge: 86400 });
  return novo;
}

export async function guardarSessao(token: string) {
  (await cookies()).set(COOKIE, token, { ...opcoes, maxAge: DIAS_DE_SESSAO * 86400 });
}

export async function encerrarSessao() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await sair(await banco(), token);
  jar.delete(COOKIE);
}

export const usuarioAtual = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? usuarioDaSessao(await banco(), token) : null;
});

export async function exigirUsuario() {
  return (await usuarioAtual()) ?? redirect("/entrar");
}

export async function exigirProfessor() {
  const usuario = await exigirUsuario();
  if (usuario.papel !== "professor") redirect("/");
  return usuario;
}
