// Regras da seção 12 da spec, aplicadas aos dados abertos da CVM. Valores em R$ milhões.
import { SETORES } from "./setores.ts";

export type Linha = Record<string, string>;
export type Empresa = {
  codigo: string; nome: string; nomeOficial: string; nomeComercial: string;
  setor: string | null; // null: "sem setor principal"; só aparece na busca por nome
  consolidado: boolean; inicio: string; fim: string; versao: number; link: string;
  receita: number; ebit: number; da: number; financeiro: number; impostos: number; lucro: number; dividaBruta: number; dividaLiquida: number;
};
export type Fonte = { cadastro: Linha[]; documentos: Linha[]; con: Linha[]; ind: Linha[] };

export const CONTAS = ["3.01", "3.05", "3.06", "3.08", "3.11", "7.04.01", "2.01.04", "2.02.01", "1.01.01", "1.01.02"];
const FINANCEIROS = /Bancos|Intermediação|Segurador|Previdência|Arrendamento|Securitização|Crédito Imobiliário|Bolsas/;
const EXCLUIDAS = ["016772"]; // BNDESPAR: braço de um banco público, mas sem setor na CVM
const NOMES: Record<string, string> = { "015539": "Neoenergia", "002453": "Cemig", "002437": "Axia Energia", "014826": "GPA (Pão de Açúcar)", ...Object.assign({}, ...SETORES.map((s) => s.sugeridas)) };

const seisDigitos = (codigo: string) => codigo.padStart(6, "0");

export function lerCsv(texto: string, manter: (linha: string) => boolean = () => true): Linha[] {
  const [cabecalho, ...linhas] = texto.split(/\r?\n/);
  const colunas = cabecalho.split(";");
  return linhas.filter((l) => l && manter(l)).map((l) => {
    const valores = l.split(";");
    return Object.fromEntries(colunas.map((c, i) => [c, valores[i]]));
  });
}

function nomeLegivel(oficial: string) {
  const limpo = oficial.replace(/\s+/g, " ").replace(/[\s,-]*\b(S[./]?\s?A\.?)(?=\s|$|-)/i, "").trim();
  return limpo.split(" ").map((p, i) => {
    if (i && /^(D[AEO]S?|E|EM)$/i.test(p)) return p.toLowerCase();
    if (!/[AEIOUÁÉÍÓÚÂÊÔÃÕ]/i.test(p) || /[&.]/.test(p)) return p;
    return p.charAt(0) + p.slice(1).toLowerCase();
  }).join(" ");
}

export function extrair({ cadastro, documentos, con, ind }: Fonte): Empresa[] {
  const agrupar = (linhas: Linha[]) => {
    const grupos = new Map<string, Linha[]>();
    for (const l of linhas) {
      if (l.ORDEM_EXERC !== "ÚLTIMO" || !CONTAS.includes(l.CD_CONTA)) continue;
      const chave = `${seisDigitos(l.CD_CVM)}|${l.DT_REFER}|${l.VERSAO}`;
      const grupo = grupos.get(chave);
      if (grupo) grupo.push(l); else grupos.set(chave, [l]);
    }
    return grupos;
  };
  const consolidadas = agrupar(con), individuais = agrupar(ind);
  const ultimo = new Map<string, Linha>();
  for (const d of documentos) {
    const codigo = seisDigitos(d.CD_CVM), atual = ultimo.get(codigo);
    if (!atual || d.DT_REFER > atual.DT_REFER || (d.DT_REFER === atual.DT_REFER && +d.VERSAO > +atual.VERSAO)) ultimo.set(codigo, d);
  }

  const empresas = new Map<string, Empresa>();
  for (const c of cadastro) {
    const codigo = seisDigitos(c.CD_CVM), doc = ultimo.get(codigo);
    if (c.SIT !== "ATIVO" || FINANCEIROS.test(c.SETOR_ATIV) || EXCLUIDAS.includes(codigo) || !doc || empresas.has(codigo)) continue;
    const chave = `${codigo}|${doc.DT_REFER}|${doc.VERSAO}`;
    const consolidado = consolidadas.has(chave);
    const linhas = (consolidado ? consolidadas : individuais).get(chave);
    if (!linhas) continue;
    const conta = (numero: string) => {
      const valores = new Set(linhas.filter((l) => l.CD_CONTA === numero).map((l) => {
        if (l.MOEDA !== "REAL" || !["MIL", "UNIDADE"].includes(l.ESCALA_MOEDA)) throw new Error(`${c.DENOM_SOCIAL}: moeda ou escala desconhecida`);
        return (Number(l.VL_CONTA) * (l.ESCALA_MOEDA === "MIL" ? 1000 : 1)) / 1e6;
      }));
      if (valores.size !== 1) throw new Error(`${c.DENOM_SOCIAL}: conta ${numero} com ${valores.size} valores`);
      return [...valores][0];
    };
    const dre = linhas.find((l) => l.CD_CONTA === "3.01")!;
    const dividaBruta = conta("2.01.04") + conta("2.02.01");
    const setorCvm = c.SETOR_ATIV.replace("Emp. Adm. Part. - ", "");
    empresas.set(codigo, {
      codigo, nome: NOMES[codigo] ?? nomeLegivel(c.DENOM_SOCIAL), nomeOficial: c.DENOM_SOCIAL, nomeComercial: c.DENOM_COMERC,
      setor: SETORES.find((s) => s.cvm.includes(setorCvm))?.id ?? null,
      consolidado, inicio: dre.DT_INI_EXERC, fim: dre.DT_FIM_EXERC, versao: Number(doc.VERSAO), link: doc.LINK_DOC,
      receita: conta("3.01"), ebit: conta("3.05"), da: Math.abs(conta("7.04.01")), financeiro: conta("3.06"), impostos: conta("3.08"), lucro: conta("3.11"),
      dividaBruta, dividaLiquida: dividaBruta - conta("1.01.01") - conta("1.01.02"),
    });
  }
  return [...empresas.values()].sort((a, b) => b.receita - a.receita);
}

export function indicadores(e: Pick<Empresa, "receita" | "ebit" | "da" | "dividaLiquida">) {
  if (e.da === 0 && e.receita > 0) return { ebitda: null, margem: null, alavancagem: "não disponível" };
  const ebitda = e.ebit + e.da;
  const alavancagem = ebitda <= 0 ? "não se aplica" : e.dividaLiquida < 0 ? "caixa líquido" : e.dividaLiquida / ebitda;
  return { ebitda, margem: e.receita > 0 ? ebitda / e.receita : null, alavancagem };
}

// O que o aluno precisa saber antes de comparar esta empresa com as outras.
export function avisos(e: Pick<Empresa, "consolidado" | "inicio" | "fim">) {
  const meses = Math.round((Date.parse(e.fim) - Date.parse(e.inicio)) / 86_400_000 / 30.4);
  const [ano, mes, dia] = e.fim.split("-");
  return [
    !e.consolidado && "Só tem demonstração individual: não inclui controladas, se houver.",
    meses !== 12 && `Os números são de ${meses} ${meses === 1 ? "mês" : "meses"}, e não de um ano.`,
    mes !== "12" && `O exercício terminou em ${dia}/${mes}/${ano}, e não em dezembro.`,
  ].filter((a): a is string => Boolean(a));
}
