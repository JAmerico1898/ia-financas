import { beforeAll, beforeEach, expect, test } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { entrar, gerarCodigo, pedirCodigo, sair, usuarioDaSessao } from "../src/lib/acesso.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";

let db: Banco;
let enviados: { para: string; codigo: string }[];
const enviar = async (para: string, codigo: string) => void enviados.push({ para, codigo });
const outro = (codigo: string) => (codigo === "000000" ? "111111" : "000000");

beforeAll(async () => { db = await bancoDeTeste(); });
beforeEach(async () => {
  enviados = [];
  await db("DELETE FROM usuarios");
  await db("INSERT INTO usuarios (email) VALUES ('ana@exemplo.com'), ('bia@exemplo.com')");
});

test("e-mail não cadastrado é recusado e nada é enviado", async () => {
  expect(await pedirCodigo(db, "intruso@exemplo.com", enviar)).toBe("nao-cadastrado");
  expect(enviados).toEqual([]);
});

test("e-mail cadastrado recebe um código de 6 dígitos, mesmo com maiúsculas e espaços", async () => {
  expect(await pedirCodigo(db, "  Ana@Exemplo.com ", enviar)).toBe("enviado");
  expect(enviados[0].para).toBe("ana@exemplo.com");
  expect(enviados[0].codigo).toMatch(/^\d{6}$/);
});

test("o código não fica legível no banco", async () => {
  await pedirCodigo(db, "ana@exemplo.com", enviar);
  expect(JSON.stringify(await db("SELECT * FROM codigos"))).not.toContain(enviados[0].codigo);
});

test("o código certo abre uma sessão da própria pessoa", async () => {
  await pedirCodigo(db, "ana@exemplo.com", enviar);
  const token = await entrar(db, "ana@exemplo.com", enviados[0].codigo);
  expect((await usuarioDaSessao(db, token!))?.email).toBe("ana@exemplo.com");
});

test("o token da sessão não fica legível no banco", async () => {
  await pedirCodigo(db, "ana@exemplo.com", enviar);
  const token = await entrar(db, "ana@exemplo.com", enviados[0].codigo);
  expect(JSON.stringify(await db("SELECT * FROM sessoes"))).not.toContain(token);
});

test("código usado não serve de novo", async () => {
  await pedirCodigo(db, "ana@exemplo.com", enviar);
  await entrar(db, "ana@exemplo.com", enviados[0].codigo);
  expect(await entrar(db, "ana@exemplo.com", enviados[0].codigo)).toBeNull();
});

test("código vencido é recusado", async () => {
  await pedirCodigo(db, "ana@exemplo.com", enviar);
  await db("UPDATE codigos SET expira_em = now() - interval '1 second'");
  expect(await entrar(db, "ana@exemplo.com", enviados[0].codigo)).toBeNull();
});

test("depois de 5 erros, nem o código certo entra", async () => {
  await pedirCodigo(db, "ana@exemplo.com", enviar);
  const { codigo } = enviados[0];
  for (let i = 0; i < 5; i++) expect(await entrar(db, "ana@exemplo.com", outro(codigo))).toBeNull();
  expect(await entrar(db, "ana@exemplo.com", codigo)).toBeNull();
});

test("depois de 4 erros, o código certo ainda entra", async () => {
  await pedirCodigo(db, "ana@exemplo.com", enviar);
  const { codigo } = enviados[0];
  for (let i = 0; i < 4; i++) await entrar(db, "ana@exemplo.com", outro(codigo));
  expect(await entrar(db, "ana@exemplo.com", codigo)).not.toBeNull();
});

test("o código de uma pessoa não abre a conta de outra", async () => {
  await pedirCodigo(db, "ana@exemplo.com", enviar);
  expect(await entrar(db, "bia@exemplo.com", enviados[0].codigo)).toBeNull();
});

test("pedir um código novo cancela o anterior", async () => {
  await pedirCodigo(db, "ana@exemplo.com", enviar);
  await pedirCodigo(db, "ana@exemplo.com", enviar);
  const [velho, novo] = enviados;
  if (velho.codigo !== novo.codigo) expect(await entrar(db, "ana@exemplo.com", velho.codigo)).toBeNull();
  expect(await entrar(db, "ana@exemplo.com", novo.codigo)).not.toBeNull();
});

test("o sexto pedido em uma hora é recusado, mas o código do professor funciona", async () => {
  for (let i = 0; i < 5; i++) expect(await pedirCodigo(db, "ana@exemplo.com", enviar)).toBe("enviado");
  expect(await pedirCodigo(db, "ana@exemplo.com", enviar)).toBe("muitos-pedidos");
  const [{ id }] = await db<{ id: string }>("SELECT id FROM usuarios WHERE email = 'ana@exemplo.com'");
  expect(await entrar(db, "ana@exemplo.com", await gerarCodigo(db, id, "professor"))).not.toBeNull();
});

test("falha no envio é informada", async () => {
  expect(await pedirCodigo(db, "ana@exemplo.com", async () => { throw new Error("SMTP"); })).toBe("falha-no-envio");
});

test("sessão vencida, encerrada ou inventada não vale", async () => {
  await pedirCodigo(db, "ana@exemplo.com", enviar);
  const token = (await entrar(db, "ana@exemplo.com", enviados[0].codigo))!;
  expect(await usuarioDaSessao(db, "inventado")).toBeNull();
  await db("UPDATE sessoes SET expira_em = now() - interval '1 second'");
  expect(await usuarioDaSessao(db, token)).toBeNull();
  await db("UPDATE sessoes SET expira_em = now() + interval '1 day'");
  expect(await usuarioDaSessao(db, token)).not.toBeNull();
  await sair(db, token);
  expect(await usuarioDaSessao(db, token)).toBeNull();
});
