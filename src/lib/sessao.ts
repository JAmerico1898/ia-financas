import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { DIAS_DE_SESSAO, sair, usuarioDaSessao } from "./acesso";
import { banco } from "./banco";

const COOKIE = "sessao";

export async function guardarSessao(token: string) {
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: DIAS_DE_SESSAO * 86400 });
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
