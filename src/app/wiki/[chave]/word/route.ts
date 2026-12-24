import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { conclusoesDe, dossieEmPartes, ehDossie, wikiEmPartes } from "@/lib/dossie";
import { acharPagina } from "@/lib/paginas";
import { exigirUsuario } from "@/lib/sessao";
import { paginaDe } from "@/lib/wiki";
import { baixar } from "@/lib/word";

export async function GET(_: Request, { params }: { params: Promise<{ chave: string }> }) {
  const usuario = await exigirUsuario();
  const { chave } = await params;
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  const definicao = cobertura && acharPagina(cobertura, chave);
  if (!definicao) return baixar(null, "");
  if (!ehDossie(chave)) return baixar(await wikiEmPartes(db, usuario.id, cobertura, chave), definicao.titulo);
  const pagina = await paginaDe(db, usuario.id, cobertura.setor.id, chave);
  return baixar(pagina?.versao ? dossieEmPartes(pagina, await conclusoesDe(db, usuario.id, cobertura, chave)) : null, definicao.titulo);
}
