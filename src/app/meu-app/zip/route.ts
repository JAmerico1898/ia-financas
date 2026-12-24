import { strToU8, zipSync } from "fflate";
import { appDe } from "@/lib/app";
import { arquivosDe } from "@/lib/app-publicar";
import { banco } from "@/lib/banco";
import { exigirUsuario } from "@/lib/sessao";

export async function GET() {
  const usuario = await exigirUsuario();
  const a = await appDe(await banco(), usuario.id);
  if (!a?.versao) return new Response("O app ainda não foi construído.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const zip = zipSync(Object.fromEntries(Object.entries(arquivosDe(a)).map(([nome, texto]) => [nome, strToU8(texto)])));
  return new Response(new Uint8Array(zip), { headers: { "content-type": "application/zip", "content-disposition": 'attachment; filename="meu-app.zip"', "cache-control": "no-store" } });
}
