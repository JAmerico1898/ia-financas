import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { wikiEmPartes } from "@/lib/dossie";
import { exigirUsuario } from "@/lib/sessao";
import { baixar } from "@/lib/word";

export async function GET() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  return baixar(cobertura && await wikiEmPartes(db, usuario.id, cobertura), `Wiki ${cobertura?.setor.nome}`);
}
