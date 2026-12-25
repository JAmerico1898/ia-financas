import { banco } from "@/lib/banco";
import { zipDoCerebro } from "@/lib/levar";
import { exigirUsuario } from "@/lib/sessao";

export async function GET() {
  const usuario = await exigirUsuario();
  const zip = await zipDoCerebro(await banco(), usuario.id);
  if (!zip) return new Response("Você ainda não tem um cérebro.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(zip, { headers: { "content-type": "application/zip", "content-disposition": 'attachment; filename="meu-cerebro.zip"', "cache-control": "no-store" } });
}
