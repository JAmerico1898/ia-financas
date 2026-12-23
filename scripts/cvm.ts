// Baixa os dados abertos da CVM e grava src/dados/empresas.json. Se algo não conferir, mantém o arquivo anterior.
import { writeFileSync } from "node:fs";
import { unzipSync } from "fflate";
import { CONTAS, extrair, indicadores, lerCsv, type Linha } from "../src/lib/cvm.ts";

const ANO = 2025; // fixo para a turma de janeiro de 2027
const BASE = "https://dados.cvm.gov.br/dados/CIA_ABERTA";
const baixar = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
};
const texto = (b: Uint8Array) => new TextDecoder("latin1").decode(b);

const [cad, dfp] = await Promise.all([baixar(`${BASE}/CAD/DADOS/cad_cia_aberta.csv`), baixar(`${BASE}/DOC/DFP/DADOS/dfp_cia_aberta_${ANO}.zip`)]);
const prefixo = "dfp_cia_aberta_";
const zip = unzipSync(dfp, { filter: (f) => new RegExp(`^${prefixo}((DRE|BPA|BPP|DVA)_(con|ind)_)?${ANO}\\.csv$`).test(f.name) });
const demonstracoes = (tipo: string): Linha[] => ["DRE", "BPA", "BPP", "DVA"].flatMap((d) =>
  lerCsv(texto(zip[`${prefixo}${d}_${tipo}_${ANO}.csv`]), (l) => CONTAS.some((c) => l.includes(`;${c};`))));

const empresas = extrair({ cadastro: lerCsv(texto(cad)), documentos: lerCsv(texto(zip[`${prefixo}${ANO}.csv`])), con: demonstracoes("con"), ind: demonstracoes("ind") });
if (empresas.length < 500) throw new Error(`Só ${empresas.length} empresas: a CVM pode ter mudado o formato`);

writeFileSync("src/dados/empresas.json", `[\n${empresas.map((e) => JSON.stringify(e)).join(",\n")}\n]\n`);
const conta = (f: (e: (typeof empresas)[number]) => boolean) => empresas.filter(f).length;
console.log(`${empresas.length} empresas; ${conta((e) => !e.consolidado)} só com individual; ${conta((e) => e.receita === 0)} sem receita; ${conta((e) => indicadores(e).ebitda === null)} sem EBITDA; ${conta((e) => !e.setor)} sem setor principal`);
