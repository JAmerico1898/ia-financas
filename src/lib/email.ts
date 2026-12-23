import { appendFile, mkdir } from "node:fs/promises";
import nodemailer from "nodemailer";
import { MINUTOS_DO_CODIGO } from "./acesso.ts";
import { bancoLocal } from "./banco.ts";

export async function enviarCodigo(para: string, codigo: string) {
  if (bancoLocal()) {
    await mkdir(".dados", { recursive: true });
    await appendFile(".dados/emails.log", `${para} ${codigo}\n`);
    return;
  }
  const { GMAIL_USUARIO: user, GMAIL_SENHA_DE_APP: pass } = process.env;
  if (!user || !pass) throw new Error("GMAIL_USUARIO ou GMAIL_SENHA_DE_APP não configurados");
  await nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass: pass.replace(/\s/g, "") } }).sendMail({
    from: { name: "Oficina de IA para Finanças", address: user },
    to: para,
    subject: `${codigo} é o seu código da Oficina`,
    text: `Seu código de acesso à Oficina de IA para Finanças é ${codigo}.\n\nEle vale por ${MINUTOS_DO_CODIGO} minutos e só pode ser usado uma vez.\nSe você não pediu este código, ignore esta mensagem.\n`,
  });
}
