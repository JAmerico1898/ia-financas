import { banco } from "@/lib/banco";
import { exigirUsuario } from "@/lib/sessao";
import { zipDe } from "@/lib/skill";

export async function GET() {
  const usuario = await exigirUsuario();
  const zip = await zipDe(await banco(), usuario.id);
  if (!zip) return new Response("Aprove a skill antes de baixar.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(zip.bytes, { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${zip.nome}.zip"`, "cache-control": "no-store" } });
}
