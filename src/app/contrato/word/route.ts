import { banco } from "@/lib/banco";
import { contratoDe, contratoEmPartes, registrarExportacao } from "@/lib/contrato";
import { exigirUsuario } from "@/lib/sessao";
import { baixar } from "@/lib/word";

export async function GET() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const { contrato } = await contratoDe(db, usuario.id);
  const resposta = await baixar(contrato && contratoEmPartes(contrato), `Quadro ${contrato?.nome}`);
  if (contrato) await registrarExportacao(db, usuario.id);
  return resposta;
}
