import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { comentariosDe, dossieEmPartes, ehDossie } from "@/lib/dossie";
import { acharPagina } from "@/lib/paginas";
import { exigirUsuario } from "@/lib/sessao";
import { paginaDe } from "@/lib/wiki";
import { baixar } from "@/lib/word";

export async function GET(_: Request, { params }: { params: Promise<{ chave: string }> }) {
  const usuario = await exigirUsuario();
  const { chave } = await params;
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  const definicao = cobertura && ehDossie(chave) && acharPagina(cobertura, chave);
  if (!definicao) return baixar(null, "");
  const pagina = await paginaDe(db, usuario.id, cobertura.setor.id, chave);
  return baixar(pagina?.versao ? dossieEmPartes(pagina, await comentariosDe(db, usuario.id)) : null, definicao.titulo);
}
