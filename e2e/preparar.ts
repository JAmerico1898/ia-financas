import type { FullConfig } from "@playwright/test";

// O banco na memória só liga no primeiro uso. Uma sessão inválida obriga cada servidor a ligá-lo antes dos testes.
export default async function preparar({ projects }: FullConfig) {
  await Promise.all(projects.map(async ({ name, use }) => {
    const r = await fetch(`${use.baseURL}/`, { headers: { cookie: "sessao=invalida" }, redirect: "manual", signal: AbortSignal.timeout(120_000) });
    if (r.status >= 500) throw new Error(`O servidor "${name}" não ligou: ${r.status}`);
  }));
}
