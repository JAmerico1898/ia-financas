// O que o app monta e guarda no cérebro sem chamar o Claude: a tabela da CVM, os comparáveis e o contrato.
import type { Banco } from "./banco.ts";
import { cerebroDe, criarCerebro, MAXIMO_DO_ASSUNTO, SEM_CEREBRO, type Cerebro } from "./cerebro.ts";
import type { Modelo } from "./cerebro-modelos.ts";
import type { CitacaoDaFonte } from "./cerebro-texto.ts";
import { coberturaDe, salvarCobertura, type Cobertura } from "./cobertura.ts";
import { pendentesDe, releasesDe, type Release } from "./comparaveis.ts";
import { comUnidade, indicadoresDe } from "./comparaveis-indicadores.ts";
import { dia } from "./comparaveis-leitura.ts";
import { brutosDe, mostrar, tabelaDe, valeNaPlanilha } from "./comparaveis-planilha.ts";
import { contratoDe, paginasDoContrato, tudoConferido, type Ponto, type Secao } from "./contrato.ts";
import { avisos } from "./cvm.ts";
import { paginasDoCerebro } from "./escrita.ts";
import { montando, salvarPagina } from "./estrutura.ts";
import { fontesDe, guardarFonte, type Bloco, type FonteBruta, type TipoDeFonte } from "./fontes.ts";
import { simples } from "./formato.ts";
import { ABANDONADA, MONTANDO, mudancaAberta, termineAntes, type Plano } from "./nova-fonte.ts";
import { LINHAS, observacoesDe, tabelaEmMarkdown } from "./numeros.ts";
import { PERGUNTA_DA_FICHA } from "./paginas.ts";

const EM_DIA = "A página já está em dia: nada mudou desde a última vez.";
const CRITERIO = "Demonstrações anuais de 2025 entregues à CVM, em R$ milhões, critério contábil";

// O texto do aluno, do release ou do contrato não pode virar marcador, link nem coluna de tabela.
const escapar = (t: string) => t.replace(/\s+/g, " ").trim().replace(/[\\`*_[\]<>|~]/g, "\\$&");
const linhaDe = (celulas: string[]) => `| ${celulas.join(" | ")} |`;
const tabela = (cabecalho: string[], linhas: string[][]) => [cabecalho, cabecalho.map(() => "---"), ...linhas].map(linhaDe).join("\n");
export const mesmosBlocos = (a: Bloco[], b: Bloco[]) => a.length === b.length && a.every((x, i) => x.rotulo === b[i].rotulo && x.texto === b[i].texto);

// Numera as citações na ordem em que aparecem no texto.
function citador() {
  const citacoes: CitacaoDaFonte[] = [];
  return {
    citacoes,
    citar: (fonteId: string, bloco: number) => {
      const i = citacoes.findIndex((c) => c.fonteId === fonteId && c.bloco === bloco);
      return `[${i < 0 ? citacoes.push({ fonteId, bloco }) : i + 1}]`;
    },
  };
}

// ---- Tabela da CVM ----

// O primeiro bloco é a tabela; depois, um por empresa, com o documento de onde saíram os números.
export const fonteDaCvm = (c: Cobertura): Bloco[] => [
  `${CRITERIO}.\n\n${tabelaEmMarkdown(c.empresas)}`,
  ...c.empresas.map((e) => [`${e.nome} (${e.nomeOficial}): demonstrações de ${dia(e.fim)}, versão ${e.versao}, ${e.consolidado ? "consolidado" : "individual"}.`, `Documento original: ${e.link}`, ...avisos(e)].join("\n")),
].map((texto, i) => ({ rotulo: `trecho ${i + 1}`, texto }));

function paginaNumeros(c: Cobertura, fonteId: string) {
  const { citar, citacoes } = citador();
  const observacoes = c.empresas.flatMap((e, i) => avisos(e).map((a) => `- ${e.nome}: ${a.replace(/\.$/, "")} ${citar(fonteId, i + 1)}.`));
  const t = citador();
  const tabelaCitada = tabela(["Indicador", ...c.empresas.map((e) => e.nome), "Fonte"], LINHAS.map(([rotulo, valor]) => [rotulo, ...c.empresas.map(valor), t.citar(fonteId, 0)]));
  // A tabela vem primeiro no texto: o marcador dela é o 1, e os das observações vêm depois.
  const depois = observacoes.map((o) => o.replace(/\[(\d+)\]\.$/, (_, n) => `[${+n + 1}].`));
  return {
    citacoes: [...t.citacoes, ...citacoes],
    texto: [
      `${CRITERIO} [1]. O app montou esta página, sem o Claude.`, tabelaCitada,
      ...(depois.length ? [`## Antes de comparar\n\n${depois.join("\n")}`] : []),
      "## Critérios\n\n- EBITDA contábil: EBIT mais depreciação e amortização.\n- Dívida líquida: empréstimos e financiamentos de curto e longo prazo, menos caixa e aplicações financeiras.\n- O release da empresa pode trazer um EBITDA ajustado e incluir outros itens na dívida.",
    ].join("\n\n"),
  };
}

const assuntoDe = (c: Cobertura) => {
  const t = `${c.setor.nome}: ${c.empresas.map((e) => e.nome).join(", ")}`;
  return t.length > MAXIMO_DO_ASSUNTO ? `${t.slice(0, MAXIMO_DO_ASSUNTO - 1)}…` : t;
};

// Guarda a tabela como fonte e monta "Números". Se as empresas já são estas, não muda nada. Devolve a fonte, ou a mensagem de erro.
// "soFonte": se a fonte já existe, "Números" fica como o aluno a deixou. Refeita sobre texto do aluno, ela volta para revisão.
async function prepararCvm(db: Banco, usuarioId: string, cerebro: Cerebro, c: Cobertura, soFonte = false): Promise<FonteBruta | string> {
  const blocos = fonteDaCvm(c);
  const daCvm = async () => (await fontesDe(db, cerebro.id)).filter((f) => f.tipo === "cvm");
  let atual = (await daCvm()).find((f) => mesmosBlocos(f.blocos, blocos));
  const numeros = (await paginasDoCerebro(db, cerebro.id)).find((p) => p.slug === "numeros");
  if (atual && (soFonte || numeros?.fontes.includes(atual.slug))) return atual;
  if (!atual) {
    const g = await guardarFonte(db, usuarioId, { titulo: "CVM 2025", tipo: "cvm", blocos, resumo: `${CRITERIO}: ${c.empresas.map((e) => e.nome).join(", ")}.` }, true, true);
    if (!g.ok) return g.aviso;
    atual = (await daCvm()).find((f) => f.id === g.id)!;
  }
  const { texto, citacoes } = paginaNumeros(c, atual.id);
  await db(
    `WITH c AS (
       UPDATE cerebros SET assunto = $5 WHERE id = $1 RETURNING id
     ), u AS (
       UPDATE cerebro_paginas p SET versao = (SELECT coalesce(max(numero), 0) + 1 FROM cerebro_versoes WHERE pagina_id = p.id),
         estado = CASE WHEN EXISTS (SELECT 1 FROM cerebro_versoes v WHERE v.pagina_id = p.id AND v.numero = p.versao AND v.origem <> 'app') THEN 'revisao' ELSE 'aceita' END, fontes = jsonb_build_array($2::text)
       FROM c WHERE p.cerebro_id = c.id AND p.slug = 'numeros' RETURNING p.id, p.versao
     ), n AS (
       INSERT INTO cerebro_paginas (cerebro_id, slug, titulo, pergunta, fontes, ordem, versao, estado)
       SELECT id, 'numeros', 'Números', 'Quais são os números de cada empresa, e com que critério?', jsonb_build_array($2::text), (SELECT coalesce(max(ordem), 0) + 1 FROM cerebro_paginas WHERE cerebro_id = $1), 1, 'aceita'
       FROM c WHERE NOT EXISTS (SELECT 1 FROM cerebro_paginas WHERE cerebro_id = $1 AND slug = 'numeros') RETURNING id, versao
     ), o AS (
       UPDATE cerebro_paginas p SET fontes = (p.fontes - $6::text[]) || jsonb_build_array($2::text) FROM c WHERE p.cerebro_id = c.id AND p.slug <> 'numeros' AND p.fontes ?| $6::text[]
     ), r AS (
       INSERT INTO cerebro_registro (cerebro_id, tipo, titulo, linhas) SELECT id, 'edicao', 'Números: tabela da CVM', jsonb_build_array('Empresas: ' || $7::text) FROM c
     )
     INSERT INTO cerebro_versoes (pagina_id, numero, origem, texto, citacoes) SELECT id, versao, 'app', $3, $4::jsonb FROM (SELECT * FROM u UNION ALL SELECT * FROM n) p`,
    [cerebro.id, atual.slug, texto, JSON.stringify(citacoes), assuntoDe(c), (await daCvm()).filter((f) => f.id !== atual.id).map((f) => f.slug), c.empresas.map((e) => e.nome).join(", ")],
  );
  return atual;
}

// Com "objetivo", cria também o cérebro de cobertura. Sem ele, só guarda setor e empresas, que é o que o dossiê precisa,
// e leva a troca de empresas ao cérebro de cobertura, se houver um.
export async function salvarSetorEEmpresas(db: Banco, usuarioId: string, p: { setor: string; empresas: string[]; objetivo?: string }): Promise<string | null> {
  const [existe, antes] = await Promise.all([cerebroDe(db, usuarioId), coberturaDe(db, usuarioId)]);
  if (existe && p.objetivo !== undefined) return "Você já tem um cérebro. Baixe e apague antes de começar outro.";
  const cerebro = existe?.modelo === "cobertura" ? existe : null;
  if (cerebro && antes && antes.setor.id !== p.setor) return "Seu cérebro é de outro setor. Para mudar de setor, baixe e apague o cérebro no passo Assunto. Aqui você pode trocar as empresas.";
  if (cerebro && (await montando(db, cerebro.id))) return MONTANDO;
  // Marcar as mesmas empresas em outra ordem não é uma troca.
  const codigos = antes?.empresas.map((e) => e.codigo) ?? [];
  const iguais = antes?.setor.id === p.setor && codigos.length === new Set(p.empresas).size && codigos.every((x) => p.empresas.includes(x));
  const erro = await salvarCobertura(db, usuarioId, p.setor, iguais ? codigos : p.empresas);
  if (erro) return erro;

  const c = (await coberturaDe(db, usuarioId))!;
  if (p.objetivo !== undefined) {
    const recusa = await criarCerebro(db, usuarioId, { modelo: "cobertura", assunto: assuntoDe(c), objetivo: p.objetivo });
    if (recusa) return recusa;
  }
  const alvo = cerebro ?? (p.objetivo !== undefined ? await cerebroDe(db, usuarioId) : null);
  if (!alvo) return null;
  const cvm = await prepararCvm(db, usuarioId, alvo, c);
  if (typeof cvm === "string") return cvm;
  if (!alvo.estruturaAprovada) return null; // as fichas vêm na proposta da estrutura
  const titulos = (await paginasDoCerebro(db, alvo.id)).map((x) => simples(x.titulo));
  for (const e of c.empresas) {
    if (codigos.includes(e.codigo) || titulos.includes(simples(e.nome))) continue;
    const recusa = await salvarPagina(db, usuarioId, { titulo: e.nome, pergunta: PERGUNTA_DA_FICHA, fontes: [cvm.slug] });
    if (recusa) return recusa;
  }
  return null;
}

// ---- Guardar na wiki, pela tela de mudanças ----

// O cérebro que pode receber a página, ou por que não pode.
async function abrir(db: Banco, usuarioId: string, modelos: Modelo[], recusa: string): Promise<Cerebro | string> {
  const c = await cerebroDe(db, usuarioId);
  if (!c) return SEM_CEREBRO;
  if (!modelos.includes(c.modelo)) return recusa;
  if (!c.estruturaAprovada) return "Aprove a estrutura do seu cérebro antes de guardar na wiki.";
  if (await montando(db, c.id)) return MONTANDO;
  return (await mudancaAberta(db, c.id)) ? termineAntes(db, c.id) : c;
}

// A fonte já guardada com o mesmo texto serve. O endereço só vai na primeira: o cérebro não aceita dois iguais.
async function fonteCom(db: Banco, usuarioId: string, guardadas: FonteBruta[], f: { titulo: string; url?: string; tipo: TipoDeFonte; blocos: Bloco[] }): Promise<FonteBruta | string> {
  const cerebroId = (await cerebroDe(db, usuarioId))!.id;
  const mesma = guardadas.find((x) => x.tipo === f.tipo && mesmosBlocos(x.blocos, f.blocos));
  if (mesma) return mesma;
  let g = await guardarFonte(db, usuarioId, f, true);
  if (!g.ok && f.url) g = await guardarFonte(db, usuarioId, { ...f, url: undefined }, true);
  if (!g.ok) return g.aviso;
  const { id } = g;
  return (await fontesDe(db, cerebroId)).find((x) => x.id === id)!;
}

// Abre uma mudança com a proposta pronta: a decisão é a mesma de uma fonte nova.
async function propor(db: Banco, c: Cerebro, fonteId: string, p: { titulo: string; pergunta: string; porque: string; texto: string; citacoes: CitacaoDaFonte[] }): Promise<string | null> {
  const pagina = (await paginasDoCerebro(db, c.id)).find((x) => simples(x.titulo) === simples(p.titulo));
  if (pagina?.escrevendo) return "O Claude está escrevendo esta página. Espere terminar.";
  if (pagina?.texto === p.texto && JSON.stringify(pagina.citacoes.map((x) => [x.fonteId, x.bloco])) === JSON.stringify(p.citacoes.map((x) => [x.fonteId, x.bloco]))) return EM_DIA;
  const plano: Plano = {
    paginas: pagina ? [{ id: pagina.id, porque: p.porque }] : [], contradicoes: [], fora: [],
    novas: pagina ? [] : [{ titulo: p.titulo, pergunta: p.pergunta, porque: p.porque }],
  };
  await db(`DELETE FROM cerebro_mudancas m WHERE m.cerebro_id = $1 AND ${ABANDONADA}`, [c.id]);
  const [aberta] = await db(
    `WITH m AS (
       INSERT INTO cerebro_mudancas (cerebro_id, fonte_id, tipo, plano) VALUES ($1, $2, 'fonte', $3::jsonb) ON CONFLICT DO NOTHING RETURNING id
     )
     INSERT INTO cerebro_propostas (mudanca_id, pagina_id, titulo, versao_de_partida, texto, citacoes) SELECT id, $4::uuid, $5, $6::int, $7, $8::jsonb FROM m RETURNING id`,
    [c.id, fonteId, JSON.stringify(plano), pagina?.id ?? null, pagina?.titulo ?? p.titulo, pagina?.versao ?? null, p.texto, JSON.stringify(p.citacoes)],
  );
  return aberta ? null : termineAntes(db, c.id);
}

// ---- Comparáveis ----

const confirmados = (c: Cobertura, r: Release) => indicadoresDe(c.setor.id).flatMap((i) => {
  const n = r.numeros[i.id], valor = valeNaPlanilha(n);
  return valor === null ? [] : [{ indicador: i, valor, numero: n, pagina: n.pagina! }];
});

// Uma parte por página do release com número confirmado. Sem o texto da página, fica o que o aluno conferiu.
function blocosDoRelease(c: Cobertura, r: Release, textos: Record<string, string>): Bloco[] {
  const numeros = confirmados(c, r);
  return [...new Set(numeros.map((n) => n.pagina))].sort((a, b) => a - b).map((pagina) => ({
    rotulo: `página ${pagina}`,
    texto: textos[pagina] ?? [
      "O app não guardou o texto desta página. Número conferido pelo aluno no documento:",
      ...numeros.filter((n) => n.pagina === pagina).map(({ indicador, valor, numero }) => `- ${comUnidade(indicador)}: ${mostrar({ formula: "", valor }, indicador.unidade === "x" ? "vezes" : "numero")}.${numero.criterio ? ` Critério: ${numero.criterio}.` : ""}${numero.situacao === "confirmado" && numero.trecho ? ` Trecho: “${numero.trecho}”` : ""}`),
    ].join("\n"),
  }));
}

export async function guardarComparaveis(db: Banco, usuarioId: string): Promise<string | null> {
  const cerebro = await abrir(db, usuarioId, ["cobertura"], "Os comparáveis só vão para um cérebro do modelo Cobertura de setor.");
  if (typeof cerebro === "string") return cerebro;
  const c = await coberturaDe(db, usuarioId);
  if (!c) return "Escolha antes o setor e as empresas.";
  const releases = await releasesDe(db, usuarioId, c);
  if (releases.some((r) => r.lendo)) return "O Claude está lendo um release. Espere terminar.";
  const comNumero = c.empresas.flatMap((empresa) => releases.filter((r) => r.empresa === empresa.codigo && confirmados(c, r).length).map((r) => ({ empresa, r })));
  if (!comNumero.length) return "Confirme antes pelo menos um número de um release.";
  const cvm = await prepararCvm(db, usuarioId, cerebro, c, true);
  if (typeof cvm === "string") return cvm;

  const textos = await db<{ empresa: string; textos: Record<string, string> }>("SELECT empresa, textos FROM comparaveis_releases WHERE usuario_id = $1", [usuarioId]);
  const guardadas = await fontesDe(db, cerebro.id), fontes = new Map<string, FonteBruta>();
  for (const { empresa, r } of comNumero) {
    const f = await fonteCom(db, usuarioId, guardadas, { titulo: `Release de ${empresa.nome}: ${r.arquivo}`, url: r.endereco || undefined, tipo: "empresa", blocos: blocosDoRelease(c, r, textos.find((t) => t.empresa === r.empresa)?.textos ?? {}) });
    if (typeof f === "string") return f;
    fontes.set(r.empresa, f);
  }

  const { citar, citacoes } = citador();
  const t = tabelaDe(c, brutosDe(c, releases));
  const noRelease = (codigo: string, indicador: string) => {
    const f = fontes.get(codigo), n = releases.find((r) => r.empresa === codigo)?.numeros[indicador];
    return f && valeNaPlanilha(n) !== null ? ` ${citar(f.id, f.blocos.findIndex((b) => b.rotulo === `página ${n!.pagina}`))}` : "";
  };
  const linhas = t.colunas.flatMap((coluna, i) => {
    const valores = [...t.linhas.map((l) => mostrar(l.celulas[i], coluna.formato)), mostrar(t.medianas[i], coluna.formato)];
    if (valores.every((v) => v === "—")) return [];
    const citados = valores.map((v, k) => (coluna.doRelease && !coluna.mista && k < c.empresas.length ? v + noRelease(c.empresas[k].codigo, coluna.doRelease) : v));
    // A tela só dispensa a linha do aviso "sem fonte" se a coluna se chamar Fonte e trouxer a citação.
    const daCvm = `CVM ${citar(cvm.id, 0)}`;
    if (!coluna.doRelease && !coluna.mista) return [[coluna.titulo, ...citados, daCvm]];
    const releasesDaLinha = [...new Set(c.empresas.map((e, k) => (valores[k] === "—" ? "" : noRelease(e.codigo, coluna.doRelease!))).filter(Boolean))].join("");
    return [[coluna.titulo, ...citados, `${coluna.mista ? `${daCvm} e release` : "Release"}${releasesDaLinha}`]];
  });
  const criterios = comNumero.flatMap(({ empresa, r }) => confirmados(c, r).map(({ indicador, numero }) => `- ${empresa.nome}, ${indicador.nome}: ${numero.criterio ? escapar(numero.criterio) : "critério não informado"}${noRelease(empresa.codigo, indicador.id)}.`));
  const pendentes = pendentesDe(releases), observacoes = observacoesDe(c.empresas);
  const texto = [
    "Exercício de 2025. “Calculado” sai das demonstrações entregues à CVM; “informado” vem do release e foi conferido pelo aluno. O app montou esta página, sem o Claude.",
    ...(pendentes ? [pendentes === 1 ? "Falta conferir um número dos releases, que não entrou nesta página." : "Falta conferir outros números dos releases, que não entraram nesta página."] : []),
    tabela(["Indicador", ...c.empresas.map((e) => e.nome), "Mediana", "Fonte"], linhas),
    `## Critérios do release\n\n${criterios.join("\n")}`,
    ...(observacoes.length ? [`## Antes de comparar\n\n${observacoes.map((o) => `- ${o.replace(/\.$/, "")} ${citar(cvm.id, 0)}.`).join("\n")}`] : []),
  ].join("\n\n");
  const nova = [...fontes.values()].find((f) => !guardadas.some((g) => g.id === f.id)) ?? [...fontes.values()][0];
  return propor(db, cerebro, nova.id, { titulo: "Comparáveis", pergunta: "Como as empresas se comparam, pelos números da CVM e pelos que elas informam?", porque: "Números dos releases que você conferiu.", texto, citacoes });
}

// ---- Contrato ----

export async function guardarContrato(db: Banco, usuarioId: string): Promise<string | null> {
  const cerebro = await abrir(db, usuarioId, ["cobertura", "contratos"], "O contrato só vai para um cérebro do modelo Cobertura de setor ou Contratos e regulação.");
  if (typeof cerebro === "string") return cerebro;
  const { gerando, contrato } = await contratoDe(db, usuarioId);
  if (gerando) return "O Claude está lendo o contrato. Espere terminar.";
  if (!contrato) return "Anexe antes um contrato.";
  const faltam = contrato.amostra.length - contrato.conferidas;
  if (!tudoConferido(contrato)) return faltam ? `Confira antes as linhas sorteadas. ${faltam === 1 ? "Falta 1." : `Faltam ${faltam}.`}` : "O quadro não tem obrigações para conferir.";

  const blocos = (await paginasDoContrato(db, usuarioId)).map((p) => ({ rotulo: `página ${p.numero}`, texto: p.texto }));
  const fonte = await fonteCom(db, usuarioId, await fontesDe(db, cerebro.id), { titulo: contrato.nome, tipo: "oficial", blocos });
  if (typeof fonte === "string") return fonte;

  const { citar, citacoes } = citador();
  const marca = (pagina: number | null) => { const i = fonte.blocos.findIndex((b) => b.rotulo === `página ${pagina}`); return i < 0 ? "[sem fonte]" : citar(fonte.id, i); };
  const clausula = (l: { clausula: string; pagina: number | null }) => `${escapar(l.clausula)}${l.pagina ? ` (p. ${l.pagina})` : ""} ${marca(l.pagina)}`;
  const da = (secao: Secao) => contrato.linhas.filter((l) => l.secao === secao);
  // O que o contrato não diz pode não ter página; o que ele diz, precisa.
  const pontos = (lista: Ponto[], exigePagina: boolean) => lista.map((p) => `- ${escapar(p.texto)}${exigePagina || p.pagina ? ` ${marca(p.pagina)}` : ""}`).join("\n");
  const secao = (titulo: string, corpo: string) => (corpo ? [`## ${titulo}\n\n${corpo}`] : []);
  const curta = (s: Secao, titulo: string) => (da(s).length ? tabela([titulo, "Fonte (cláusula)"], da(s).map((l) => [escapar(l.texto), clausula(l)])) : "");
  const texto = [
    "O Claude montou o quadro, e o aluno conferiu as linhas sorteadas com o original. Não é parecer jurídico.",
    ...secao("Resumo", pontos(contrato.resumo, true)),
    `## Quadro de obrigações\n\n${tabela(["Obrigação", "Quem cumpre", "Prazo ou periodicidade", "Consequência do descumprimento", "Fonte (cláusula)"], da("quadro").map((l) => [escapar(l.texto), escapar(l.quem), escapar(l.prazo), escapar(l.consequencia), clausula(l)]))}`,
    ...secao("Preço ou tarifa", curta("preco", "Evento")),
    ...secao("Desempenho e extinção", curta("desempenho", "O que o contrato diz")),
    ...secao("O que o contrato não diz", pontos(contrato.naoDiz, false)),
  ].join("\n\n");
  return propor(db, cerebro, fonte.id, { titulo: "Obrigações do contrato", pergunta: "Quem deve fazer o quê, até quando, e o que acontece se não fizer?", porque: "Quadro do contrato que você conferiu.", texto, citacoes });
}
