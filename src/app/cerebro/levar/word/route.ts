import { banco } from "@/lib/banco";
import { cerebroEmPartes } from "@/lib/levar";
import { exigirUsuario } from "@/lib/sessao";
import { baixar } from "@/lib/word";

export async function GET() {
  const usuario = await exigirUsuario();
  return baixar(await cerebroEmPartes(await banco(), usuario.id), "Meu segundo cérebro");
}
