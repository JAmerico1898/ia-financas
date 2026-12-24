"use server";

import { redirect } from "next/navigation";
import { entrar, entrarComChave, normalizar, pedirCodigo } from "@/lib/acesso";
import { banco } from "@/lib/banco";
import { enviarCodigo } from "@/lib/email";
import { encerrarSessao, guardarSessao, identificarNavegador, navegadorAtual } from "@/lib/sessao";

export type Estado = { etapa: "email" | "codigo"; email: string; erro?: string; aviso?: string };

const ERROS = {
  "nao-cadastrado": "Este e-mail não está cadastrado. Use o endereço que você informou ao professor.",
  "muitos-pedidos": "Foram pedidos códigos demais para este e-mail. Use o último recebido ou peça um ao professor.",
  "falha-no-envio": "Não foi possível enviar o e-mail. Tente de novo ou peça um código ao professor.",
};

export async function acessar(_: Estado, dados: FormData): Promise<Estado> {
  const email = normalizar(String(dados.get("email") ?? ""));
  const intencao = dados.get("intencao");
  if (intencao === "trocar") return { etapa: "email", email };
  if (!email) return { etapa: "email", email, erro: "Digite o seu e-mail." };
  if (intencao === "tenho") return { etapa: "codigo", email };

  const db = await banco();
  if (intencao === "chave") {
    const token = await entrarComChave(db, email, String(dados.get("chave") ?? ""), process.env.CHAVE_PROVISORIA);
    if (!token) return { etapa: "email", email, erro: "E-mail ou chave inválidos." };
    await guardarSessao(token);
    redirect("/");
  }
  if (intencao === "pedir") {
    const pedido = await pedirCodigo(db, email, await identificarNavegador(), enviarCodigo);
    if (pedido === "enviado") return { etapa: "codigo", email, aviso: `Enviamos um código para ${email}. Se não aparecer, veja a pasta de spam.` };
    return { etapa: pedido === "nao-cadastrado" ? "email" : "codigo", email, erro: ERROS[pedido] };
  }

  const token = await entrar(db, email, String(dados.get("codigo") ?? ""), await navegadorAtual());
  if (!token) return { etapa: "codigo", email, erro: "Código inválido ou vencido. Confira os números, use o mesmo navegador em que pediu ou peça outro." };
  await guardarSessao(token);
  redirect("/");
}

export async function deslogar() {
  await encerrarSessao();
  redirect("/entrar");
}
