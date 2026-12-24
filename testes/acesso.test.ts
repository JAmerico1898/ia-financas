import { beforeAll, beforeEach, expect, test } from "vitest";
import type { Banco } from "../src/lib/banco.ts";
import { entrar, entrarComChave, gerarCodigo, pedirCodigo, sair, usuarioDaSessao } from "../src/lib/acesso.ts";
import { bancoDeTeste } from "./banco-de-teste.ts";

const NAV = "navegador-da-ana";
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
  expect(await pedirCodigo(db, "intruso@exemplo.com", NAV, enviar)).toBe("nao-cadastrado");
  expect(enviados).toEqual([]);
});

test("e-mail cadastrado recebe um código de 6 dígitos, mesmo com maiúsculas e espaços", async () => {
  expect(await pedirCodigo(db, "  Ana@Exemplo.com ", NAV, enviar)).toBe("enviado");
  expect(enviados[0].para).toBe("ana@exemplo.com");
  expect(enviados[0].codigo).toMatch(/^\d{6}$/);
});

test("o código não fica legível no banco", async () => {
  await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  expect(JSON.stringify(await db("SELECT * FROM codigos"))).not.toContain(enviados[0].codigo);
});

test("o código certo abre uma sessão da própria pessoa", async () => {
  await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  const token = await entrar(db, "ana@exemplo.com", enviados[0].codigo, NAV);
  expect((await usuarioDaSessao(db, token!))?.email).toBe("ana@exemplo.com");
});

test("o token da sessão não fica legível no banco", async () => {
  await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  const token = await entrar(db, "ana@exemplo.com", enviados[0].codigo, NAV);
  expect(JSON.stringify(await db("SELECT * FROM sessoes"))).not.toContain(token);
});

test("código usado não serve de novo", async () => {
  await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  await entrar(db, "ana@exemplo.com", enviados[0].codigo, NAV);
  expect(await entrar(db, "ana@exemplo.com", enviados[0].codigo, NAV)).toBeNull();
});

test("código vencido é recusado", async () => {
  await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  await db("UPDATE codigos SET expira_em = now() - interval '1 second'");
  expect(await entrar(db, "ana@exemplo.com", enviados[0].codigo, NAV)).toBeNull();
});

test("depois de 5 erros, nem o código certo entra", async () => {
  await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  const { codigo } = enviados[0];
  for (let i = 0; i < 5; i++) expect(await entrar(db, "ana@exemplo.com", outro(codigo), NAV)).toBeNull();
  expect(await entrar(db, "ana@exemplo.com", codigo, NAV)).toBeNull();
});

test("depois de 4 erros, o código certo ainda entra", async () => {
  await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  const { codigo } = enviados[0];
  for (let i = 0; i < 4; i++) await entrar(db, "ana@exemplo.com", outro(codigo), NAV);
  expect(await entrar(db, "ana@exemplo.com", codigo, NAV)).not.toBeNull();
});

test("o código de uma pessoa não abre a conta de outra", async () => {
  await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  expect(await entrar(db, "bia@exemplo.com", enviados[0].codigo, NAV)).toBeNull();
});

test("pedir um código novo cancela o anterior", async () => {
  await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  const [velho, novo] = enviados;
  if (velho.codigo !== novo.codigo) expect(await entrar(db, "ana@exemplo.com", velho.codigo, NAV)).toBeNull();
  expect(await entrar(db, "ana@exemplo.com", novo.codigo, NAV)).not.toBeNull();
});

test("o sexto pedido em uma hora é recusado, mas o código do professor funciona", async () => {
  for (let i = 0; i < 5; i++) expect(await pedirCodigo(db, "ana@exemplo.com", NAV, enviar)).toBe("enviado");
  expect(await pedirCodigo(db, "ana@exemplo.com", NAV, enviar)).toBe("muitos-pedidos");
  const [{ id }] = await db<{ id: string }>("SELECT id FROM usuarios WHERE email = 'ana@exemplo.com'");
  expect(await entrar(db, "ana@exemplo.com", await gerarCodigo(db, id, "professor"), NAV)).not.toBeNull();
});

test("falha no envio é informada", async () => {
  expect(await pedirCodigo(db, "ana@exemplo.com", NAV, async () => { throw new Error("SMTP"); })).toBe("falha-no-envio");
});

test("sessão vencida, encerrada ou inventada não vale", async () => {
  await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  const token = (await entrar(db, "ana@exemplo.com", enviados[0].codigo, NAV))!;
  expect(await usuarioDaSessao(db, "inventado")).toBeNull();
  await db("UPDATE sessoes SET expira_em = now() - interval '1 second'");
  expect(await usuarioDaSessao(db, token)).toBeNull();
  await db("UPDATE sessoes SET expira_em = now() + interval '1 day'");
  expect(await usuarioDaSessao(db, token)).not.toBeNull();
  await sair(db, token);
  expect(await usuarioDaSessao(db, token)).toBeNull();
});

test("pedidos simultâneos não passam do limite de 5 por hora", async () => {
  const r = await Promise.all(Array.from({ length: 12 }, () => pedirCodigo(db, "ana@exemplo.com", NAV, enviar)));
  expect(r.filter((x) => x === "enviado")).toHaveLength(5);
  expect(enviados).toHaveLength(5);
});

test("o limite por hora se renova, mas são no máximo 10 pedidos por dia", async () => {
  const passaUmaHora = () => db("UPDATE usuarios SET hora_inicio = hora_inicio - interval '61 minutes'");
  for (let i = 0; i < 5; i++) await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  await passaUmaHora();
  for (let i = 0; i < 5; i++) expect(await pedirCodigo(db, "ana@exemplo.com", NAV, enviar)).toBe("enviado");
  await passaUmaHora();
  expect(await pedirCodigo(db, "ana@exemplo.com", NAV, enviar)).toBe("muitos-pedidos");
  await db("UPDATE usuarios SET dia_inicio = dia_inicio - interval '25 hours'");
  expect(await pedirCodigo(db, "ana@exemplo.com", NAV, enviar)).toBe("enviado");
});

test("o código enviado por e-mail só vale no navegador que o pediu", async () => {
  await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  expect(await entrar(db, "ana@exemplo.com", enviados[0].codigo, "outro-navegador")).toBeNull();
  expect(await entrar(db, "ana@exemplo.com", enviados[0].codigo, undefined)).toBeNull();
  expect(await entrar(db, "ana@exemplo.com", enviados[0].codigo, NAV)).not.toBeNull();
});

test("um estranho não cancela o código da pessoa nem gasta as tentativas dela", async () => {
  await pedirCodigo(db, "ana@exemplo.com", NAV, enviar);
  await pedirCodigo(db, "ana@exemplo.com", "estranho", enviar);
  for (let i = 0; i < 6; i++) await entrar(db, "ana@exemplo.com", outro(enviados[0].codigo), "estranho");
  expect(await entrar(db, "ana@exemplo.com", enviados[0].codigo, NAV)).not.toBeNull();
});

test("o código do professor vale em qualquer navegador e não é cancelado por um pedido de e-mail", async () => {
  const [{ id }] = await db<{ id: string }>("SELECT id FROM usuarios WHERE email = 'ana@exemplo.com'");
  const codigo = await gerarCodigo(db, id, "professor");
  await pedirCodigo(db, "ana@exemplo.com", "estranho", enviar);
  expect(await entrar(db, "ana@exemplo.com", codigo, undefined)).not.toBeNull();
});

const CHAVE = "chave-provisoria-de-teste";

test("a chave provisória abre a sessão do professor, quantas vezes for preciso", async () => {
  await db("UPDATE usuarios SET papel = 'professor' WHERE email = 'ana@exemplo.com'");
  for (let i = 0; i < 2; i++) {
    const token = await entrarComChave(db, " Ana@Exemplo.com ", ` ${CHAVE} `, CHAVE);
    expect((await usuarioDaSessao(db, token!))?.email).toBe("ana@exemplo.com");
  }
});

test("a chave provisória não abre conta de aluno nem e-mail não cadastrado", async () => {
  expect(await entrarComChave(db, "bia@exemplo.com", CHAVE, CHAVE)).toBeNull();
  expect(await entrarComChave(db, "intruso@exemplo.com", CHAVE, CHAVE)).toBeNull();
});

test("chave errada, não configurada ou curta demais não abre sessão", async () => {
  await db("UPDATE usuarios SET papel = 'professor' WHERE email = 'ana@exemplo.com'");
  expect(await entrarComChave(db, "ana@exemplo.com", "errada", CHAVE)).toBeNull();
  expect(await entrarComChave(db, "ana@exemplo.com", "", undefined)).toBeNull();
  expect(await entrarComChave(db, "ana@exemplo.com", "", "")).toBeNull();
  expect(await entrarComChave(db, "ana@exemplo.com", "curta", "curta")).toBeNull();
});
