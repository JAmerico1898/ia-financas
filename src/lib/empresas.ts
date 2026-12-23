import dados from "../dados/empresas.json" with { type: "json" };
import type { Empresa } from "./cvm.ts";
import { simples } from "./formato.ts";

export const EMPRESAS = dados as Empresa[];
// Sem receita não há o que comparar: holdings sem operação e projetos que não começaram.
export const COM_RECEITA = EMPRESAS.filter((e) => e.receita > 0);

export const porCodigo = (codigo: string) => COM_RECEITA.find((e) => e.codigo === codigo);
export const empresasDoSetor = (setor: string) => COM_RECEITA.filter((e) => e.setor === setor);
export const textoDeBusca = (e: Empresa) => simples(`${e.nome} ${e.nomeOficial} ${e.nomeComercial}`);
export const buscar = (termo: string) => COM_RECEITA.filter((e) => textoDeBusca(e).includes(simples(termo)));
