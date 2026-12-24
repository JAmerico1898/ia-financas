import { banco } from "@/lib/banco";
import { coberturaDe } from "@/lib/cobertura";
import { registrarExportacao, releasesDe } from "@/lib/comparaveis";
import { paraExcel } from "@/lib/comparaveis-excel";
import { exigirUsuario } from "@/lib/sessao";

export async function GET() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cobertura = await coberturaDe(db, usuario.id);
  if (!cobertura) return new Response("Escolha antes o setor e as empresas.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  await registrarExportacao(db, usuario.id, cobertura);
  return new Response(await paraExcel(cobertura, await releasesDe(db, usuario.id, cobertura)), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="Comparaveis ${cobertura.setor.id}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
