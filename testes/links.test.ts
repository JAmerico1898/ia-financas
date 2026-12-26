import { expect, test } from "vitest";
import { marcarForaDoAr } from "../src/lib/links.ts";

const fonte = (url: string, resto = {}) => ({ url, titulo: "t", trechos: [], acesso: "24/12/2026", ...resto });
const rede = (respostas: Record<string, number | string>) => {
  const pedidos: string[] = [];
  const buscar = (async (url: string) => {
    pedidos.push(url);
    const r = respostas[url];
    if (typeof r === "string") throw Object.assign(new TypeError("fetch failed"), { cause: { code: r } });
    return new Response("x", { status: r });
  }) as typeof fetch;
  return { pedidos, buscar };
};

test("só o que com certeza não existe é marcado; recusa e demora não provam nada", async () => {
  const { buscar } = rede({ "https://a.com/": 200, "https://b.com/": 404, "https://c.com/": 410, "https://d.com/": 403, "https://e.com/": 500, "https://f.com/": "ENOTFOUND", "https://g.com/": "ETIMEDOUT" });
  const r = await marcarForaDoAr(["a", "b", "c", "d", "e", "f", "g"].map((x) => fonte(`https://${x}.com/`)), buscar);
  expect(r.filter((f) => f.foraDoAr).map((f) => f.url)).toEqual(["https://b.com/", "https://c.com/", "https://f.com/"]);
  expect(r[0]).toEqual(fonte("https://a.com/"));
});

test("fonte já conferida não é pedida de novo", async () => {
  const { pedidos, buscar } = rede({ "https://nova.com/": 200 });
  const antiga = fonte("https://antiga.com/", { foraDoAr: true });
  expect(await marcarForaDoAr([antiga, fonte("https://nova.com/"), fonte("")], buscar, [antiga])).toEqual([antiga, fonte("https://nova.com/"), fonte("")]); // fonte guardada sem endereço
  expect(pedidos).toEqual(["https://nova.com/"]);
});

test("endereço de rede interna nunca é pedido", async () => {
  const { pedidos, buscar } = rede({});
  await marcarForaDoAr(["http://localhost/", "http://127.0.0.1/", "http://169.254.169.254/x", "http://[::1]/", "ftp://a.com/", "https://a.com:8080/", "http://servidor/", "http://x.internal/"].map((u) => fonte(u)), buscar);
  expect(pedidos).toEqual([]);
});
