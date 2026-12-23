// Cria as tabelas e o professor. Pode ser repetido sem apagar nada.
import { Client } from "pg";
import { conexaoSegura, criarProfessor, type Banco } from "../src/lib/banco.ts";
import { ESQUEMA } from "../src/lib/esquema.ts";

const { DATABASE_URL, PROFESSOR_EMAIL } = process.env;
if (!DATABASE_URL || !PROFESSOR_EMAIL) throw new Error("Defina DATABASE_URL e PROFESSOR_EMAIL");
const cliente = new Client({ connectionString: conexaoSegura(DATABASE_URL) });
await cliente.connect();
await cliente.query(ESQUEMA);
const db: Banco = async <T>(sql: string, valores: unknown[] = []) => (await cliente.query(sql, valores)).rows as T[];
await criarProfessor(db, PROFESSOR_EMAIL);
console.log("Tabelas e professor prontos.");
await cliente.end();
