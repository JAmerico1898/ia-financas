// Marca a fonte cujo endereço não existe mais. Site que recusa ou demora pode abrir no navegador: não é marcado.
import type { Fonte } from "./texto.ts";

const PRAZO = 8000;

// Só endereço público: o servidor não pode ser usado para alcançar a rede interna.
function publico(url: string) {
  const { protocol, hostname, port } = new URL(url);
  return /^https?:$/.test(protocol) && !port && /\.[a-z][a-z\d-]+$/i.test(hostname) && !/\.(?:internal|local|localhost)$/i.test(hostname);
}

async function sumiu(url: string, buscar: typeof fetch) {
  try {
    const r = await buscar(url, { redirect: "manual", signal: AbortSignal.timeout(PRAZO), headers: { "user-agent": "Mozilla/5.0" } });
    await r.body?.cancel();
    return r.status === 404 || r.status === 410;
  } catch (erro) {
    return ((erro as Error).cause as { code?: string } | undefined)?.code === "ENOTFOUND";
  }
}

export const marcarForaDoAr = (fontes: Fonte[], buscar: typeof fetch = fetch, conferidas: Fonte[] = []) =>
  Promise.all(fontes.map(async (f) => (f.url && !conferidas.some((c) => c.url === f.url) && publico(f.url) && (await sumiu(f.url, buscar)) ? { ...f, foraDoAr: true } : f)));
