import { randomInt } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import type { Banco } from "./banco.ts";
import { linhasCitadas, type Linha as LinhaCitada, type PaginaDePdf } from "./citacoes.ts";
import { chamar } from "./claude.ts";
import { numerosAusentes, numerosDaClausula, paginaDaClausula, tituloAnterior, trechoDe } from "./contrato-clausula.ts";
import { limpar, MAXIMO_DE_PAGINAS, MAXIMO_DO_CAMPO, pedidoDe, type Anexo } from "./contrato-pedido.ts";
import type { Documento } from "./dossie.ts";

export type Secao = "quadro" | "preco" | "desempenho";
export type Campos = { texto: string; quem: string; prazo: string; consequencia: string; clausula: string; pagina: number | null };
export type Linha = Campos & { id: number; secao: Secao; versao: number; conferencia: "confere" | "nao-confere" | null; corrigida: boolean; aviso: string | null };
export type Sorteada = Linha & { trecho: string | null; paginaInteira: string | null };
export type Ponto = { texto: string; pagina: number | null };
export type Contrato = {
  nome: string; totalDePaginas: number; resumo: Ponto[]; naoDiz: Ponto[]; aviso: string | null; linhas: Linha[];
  amostra: Sorteada[]; conferidas: number; exportado: boolean;
};

const AMOSTRA = 5;
const MINUTOS_DA_TRAVA = 6; // uma função da Vercel dura no máximo 5
const NAO_ACHOU = "não encontrei";

// ---- Ler a resposta do Claude ----

const CAMPO = /^[\s*•-]*(resumo|obriga[cç][aã]o|quem|prazo|consequ[eê]ncia|cl[aá]usula|pre[cç]o|desempenho|n[aã]o diz)[\s*]*:[\s*]*(.*)$/i;
const chaveDe = (campo: string) => campo.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const SECOES: Record<string, Secao> = { obrigacao: "quadro", preco: "preco", desempenho: "desempenho" };

type Lida = Campos & { secao: Secao };

// Linha sem número de cláusula não entra, diga o que disser o Claude. "descartadas" conta as que ficaram de fora.
export function lerResposta(respostas: LinhaCitada[], paginas: PaginaDePdf[]) {
  const resumo: Ponto[] = [], naoDiz: Ponto[] = [];
  const itens: { secao: Secao; campos: Record<string, string>; citadas: number[] }[] = [];
  let aberto: (typeof itens)[number] | null = null;
  for (const { texto, citacoes } of respostas) {
    const [, campo, bruto] = CAMPO.exec(texto) ?? [];
    if (!campo) continue;
    const chave = chaveDe(campo), valor = limpar(bruto).trim().slice(0, MAXIMO_DO_CAMPO), citadas = citacoes.map((c) => c.pagina);
    if (chave === "resumo" || chave === "nao diz") {
      aberto = null;
      if (valor) (chave === "resumo" ? resumo : naoDiz).push({ texto: valor, pagina: citadas[0] ?? null });
    } else if (SECOES[chave]) {
      aberto = { secao: SECOES[chave], campos: { texto: valor }, citadas };
      itens.push(aberto);
    } else if (aberto) {
      aberto.campos[chave] = valor;
      aberto.citadas.push(...citadas);
    }
  }
  const linhas = itens.flatMap(({ secao, campos, citadas }): Lida[] => {
    const { texto, quem = "", prazo = "", consequencia = "", clausula = "" } = campos;
    if (!texto || !numerosDaClausula(clausula).length) return [];
    const temClausula = (n: number) => !numerosAusentes(paginas[n - 1].texto, clausula, tituloAnterior(paginas, n)?.numero).length;
    // A subcláusula citada tem página certa; a citação pode ser a da multa, em outra cláusula.
    const achada = paginaDaClausula(clausula, paginas);
    const doQuadro = (v: string) => (secao === "quadro" ? v || NAO_ACHOU : "");
    return [{ secao, texto, quem: doQuadro(quem), prazo: doQuadro(prazo), consequencia: doQuadro(consequencia), clausula, pagina: (/subcl/i.test(clausula) ? achada : null) ?? citadas.find(temClausula) ?? achada ?? citadas[0] ?? null }];
  });
  return { resumo, naoDiz, linhas, descartadas: itens.length - linhas.length };
}

// ---- Claude ----

export type Gerado = { ok: true } | { ok: false; aviso: string };

export async function montarQuadro(db: Banco, cliente: Anthropic, usuarioId: string, anexo: Anexo, aoChegar: (e: { obrigacoes: number }) => void = () => {}): Promise<Gerado> {
  // Conferir e travar no mesmo comando impede pagar duas vezes por dois cliques.
  const [travado] = await db(
    `INSERT INTO contratos (usuario_id, gerando_ate) VALUES ($1, now() + make_interval(mins => $2))
     ON CONFLICT (usuario_id) DO UPDATE SET gerando_ate = excluded.gerando_ate
     WHERE contratos.gerando_ate IS NULL OR contratos.gerando_ate < now() RETURNING usuario_id`,
    [usuarioId, MINUTOS_DA_TRAVA],
  );
  if (!travado) return { ok: false, aviso: "O Claude já está lendo um contrato seu. Espere terminar." };
  try {
    let chegou = "", obrigacoes = 0;
    const r = await chamar(db, cliente, { usuarioId, trilha: "cobertura", etapa: "contrato", ...pedidoDe(anexo) }, undefined, (e) => {
      if (!("texto" in e)) return;
      chegou += e.texto;
      const agora = chegou.match(/^obriga[cç][aã]o:/gim)?.length ?? 0;
      if (agora > obrigacoes) aoChegar({ obrigacoes: (obrigacoes = agora) });
    });
    if (!r.ok) return { ok: false, aviso: r.aviso };
    const cortada = r.parada !== "end_turn";
    const respostas = linhasCitadas(r.content, anexo.paginas);
    // A última linha de uma resposta cortada pode trazer meia cláusula.
    const { resumo, naoDiz, linhas, descartadas } = lerResposta(cortada ? respostas.slice(0, -1) : respostas, anexo.paginas);
    if (r.parada === "refusal" || !linhas.some((l) => l.secao === "quadro")) return { ok: false, aviso: "O Claude não achou obrigações com número de cláusula neste documento. Confira se é o contrato inteiro. A chamada foi descontada do saldo." };
    const avisos = [
      ...(descartadas ? [descartadas === 1 ? "1 linha veio sem número de cláusula e ficou de fora." : `${descartadas} linhas vieram sem número de cláusula e ficaram de fora.`] : []),
      ...(cortada ? ["A resposta chegou ao limite de tamanho: o quadro pode estar incompleto no fim."] : []),
    ];
    const citadas = new Set([...linhas, ...resumo, ...naoDiz].map((l) => l.pagina));
    // A página do título vai junto: sem ela, o app não saberia que cláusula continua na página citada.
    for (const l of linhas) if (l.pagina && !numerosDaClausula(l.clausula).every((n) => n.includes("."))) citadas.add(tituloAnterior(anexo.paginas, l.pagina)?.pagina ?? null);
    const guardadas = Object.fromEntries(anexo.paginas.filter((p) => citadas.has(p.numero)).map((p) => [p.numero, p.texto]));
    await db(
      `WITH c AS (
         UPDATE contratos SET nome = $2, total_de_paginas = $3, resumo = $4::jsonb, nao_diz = $5::jsonb, paginas = $6::jsonb, aviso = $7, exportado_em = NULL
         WHERE usuario_id = $1 RETURNING usuario_id
       ), anteriores AS (DELETE FROM contrato_linhas USING c WHERE contrato_linhas.usuario_id = c.usuario_id)
       INSERT INTO contrato_linhas (usuario_id, secao, ordem, sorteio, texto, quem, prazo, consequencia, clausula, pagina)
       SELECT c.usuario_id, l.secao, l.ordem, l.sorteio, l.texto, l.quem, l.prazo, l.consequencia, l.clausula, l.pagina
       FROM c, jsonb_to_recordset($8::jsonb) AS l(secao text, ordem int, sorteio int, texto text, quem text, prazo text, consequencia text, clausula text, pagina int)`,
      [usuarioId, anexo.nome, anexo.paginas.length, JSON.stringify(resumo), JSON.stringify(naoDiz), JSON.stringify(guardadas), avisos.join(" ") || null,
        JSON.stringify(linhas.map((l, ordem) => ({ ...l, ordem, sorteio: randomInt(2 ** 31 - 1) })))],
    );
    return { ok: true };
  } finally {
    await db("UPDATE contratos SET gerando_ate = NULL WHERE usuario_id = $1", [usuarioId]);
  }
}

// ---- Ler ----

function avisoDa({ clausula, pagina }: Campos, texto: string | undefined, vigente: number | null): string | null {
  if (!pagina) return "Sem página citada. Procure a cláusula no seu PDF.";
  if (texto === undefined) return `O app não guardou o texto da página ${pagina}. Confira no seu PDF.`;
  const ausentes = numerosAusentes(texto, clausula, vigente);
  return ausentes.length ? `${ausentes.length > 1 ? `Os números ${ausentes.join(" e ")} não aparecem` : `O número ${ausentes[0]} não aparece`} como cláusula na página ${pagina}. A cláusula pode começar antes, ou a citação está errada.` : null;
}

export async function contratoDe(db: Banco, usuarioId: string): Promise<{ gerando: boolean; contrato: Contrato | null }> {
  const [c] = await db<{ gerando: boolean; nome: string | null; totalDePaginas: number; resumo: Ponto[]; naoDiz: Ponto[]; paginas: Record<string, string>; aviso: string | null; exportado: boolean }>(
    `SELECT coalesce(gerando_ate > now(), false) AS gerando, nome, total_de_paginas AS "totalDePaginas", resumo, nao_diz AS "naoDiz", paginas, aviso, exportado_em IS NOT NULL AS exportado
     FROM contratos WHERE usuario_id = $1`,
    [usuarioId],
  );
  if (!c?.nome) return { gerando: Boolean(c?.gerando), contrato: null };
  const { gerando, paginas, nome, ...resto } = c;
  const lidas = await db<Omit<Linha, "aviso"> & { sorteio: number }>(
    `SELECT id::int AS id, secao, texto, quem, prazo, consequencia, clausula, pagina, conferencia, corrigida, versao, sorteio
     FROM contrato_linhas WHERE usuario_id = $1 ORDER BY ordem`,
    [usuarioId],
  );
  const guardadas = Object.entries(paginas).map(([numero, texto]) => ({ numero: +numero, texto }));
  const vigenteNa = (pagina: number | null) => (pagina ? tituloAnterior(guardadas, pagina)?.numero ?? null : null);
  const linhas = lidas.map(({ sorteio: _, ...l }): Linha => ({ ...l, aviso: avisoDa(l, paginas[l.pagina ?? 0], vigenteNa(l.pagina)) }));
  const posicao = new Map(lidas.map((l) => [l.id, l.sorteio]));
  // Linha excluída sai, e a próxima do sorteio entra no lugar. Com menos de cinco linhas no quadro, conferem-se todas.
  const amostra = linhas.filter((l) => l.secao === "quadro").sort((a, b) => posicao.get(a.id)! - posicao.get(b.id)! || a.id - b.id).slice(0, AMOSTRA).map((l): Sorteada => {
    const texto = paginas[l.pagina ?? 0];
    return { ...l, trecho: texto === undefined ? null : trechoDe(texto, l.clausula, vigenteNa(l.pagina)), paginaInteira: texto ?? null };
  });
  return { gerando, contrato: { ...resto, nome, linhas, amostra, conferidas: amostra.filter((l) => l.conferencia === "confere").length } };
}

// O texto das páginas citadas e das que trazem o título da cláusula, que vira a fonte em raw/ quando o aluno guarda na wiki.
export async function paginasDoContrato(db: Banco, usuarioId: string): Promise<PaginaDePdf[]> {
  const [c] = await db<{ paginas: Record<string, string> }>("SELECT paginas FROM contratos WHERE usuario_id = $1", [usuarioId]);
  return Object.entries(c?.paginas ?? {}).map(([numero, texto]) => ({ numero: +numero, texto })).sort((a, b) => a.numero - b.numero);
}

export const tudoConferido = (c: Contrato) => c.amostra.length > 0 && c.conferidas === c.amostra.length;

// Quadro montado; linhas sorteadas conferidas; Word baixado depois da conferência, que é o critério de avanço.
export async function progressoContrato(db: Banco, usuarioId: string): Promise<{ feitos: number; total: number }> {
  const { contrato } = await contratoDe(db, usuarioId);
  const feitos = !contrato ? 0 : !tudoConferido(contrato) ? 1 : !contrato.exportado ? 2 : 3;
  return { feitos, total: 3 };
}

// ---- Aluno. Cada função devolve a mensagem de erro, ou null se deu certo. ----

const MUDOU = "O quadro mudou em outra aba. Recarregue a página e tente de novo.";
// Toda mudança no quadro pede um Word novo.
const comNovoWord = (mudanca: string) => `WITH l AS (${mudanca} RETURNING usuario_id) UPDATE contratos SET exportado_em = NULL FROM l WHERE contratos.usuario_id = l.usuario_id RETURNING 1`;

export async function marcar(db: Banco, usuarioId: string, id: number, versao: number, confere: boolean): Promise<string | null> {
  const [marcada] = await db(
    comNovoWord(`UPDATE contrato_linhas SET conferencia = $4 WHERE usuario_id = $1 AND id = $2 AND versao = $3
      AND id IN (SELECT id FROM contrato_linhas WHERE usuario_id = $1 AND secao = 'quadro' ORDER BY sorteio, id LIMIT ${AMOSTRA})`),
    [usuarioId, id, versao, confere ? "confere" : "nao-confere"],
  );
  return marcada ? null : MUDOU;
}

// Linha corrigida perde a marca: o que foi conferido era o texto anterior.
export async function corrigir(db: Banco, usuarioId: string, id: number, versao: number, novos: Campos): Promise<string | null> {
  const campos = [novos.texto, novos.quem, novos.prazo, novos.consequencia, novos.clausula].map((v) => limpar(v).replace(/\s+/g, " ").trim());
  if (campos.some((v) => v.length > MAXIMO_DO_CAMPO)) return `Cada campo aceita até ${MAXIMO_DO_CAMPO.toLocaleString("pt-BR")} caracteres.`;
  if (!campos[0]) return "Escreva o que a cláusula diz.";
  if (!numerosDaClausula(campos[4]).length) return "Escreva o número da cláusula. Linha sem cláusula não entra no quadro.";
  const [c] = await db<{ total: number }>("SELECT total_de_paginas AS total FROM contratos WHERE usuario_id = $1", [usuarioId]);
  const total = c?.total ?? MAXIMO_DE_PAGINAS;
  if (novos.pagina === null || !Number.isInteger(novos.pagina) || novos.pagina < 1 || novos.pagina > total) return `A página vai de 1 a ${total}.`;
  const [atual] = await db<Campos & { versao: number }>("SELECT texto, quem, prazo, consequencia, clausula, pagina, versao FROM contrato_linhas WHERE usuario_id = $1 AND id = $2", [usuarioId, id]);
  if (atual?.versao === versao && [atual.texto, atual.quem, atual.prazo, atual.consequencia, atual.clausula].every((v, i) => v === campos[i]) && atual.pagina === novos.pagina) return "Você não mudou nada na linha.";
  const [salva] = await db(
    comNovoWord(`UPDATE contrato_linhas SET texto = $4, quem = $5, prazo = $6, consequencia = $7, clausula = $8, pagina = $9, conferencia = NULL, corrigida = true, versao = versao + 1
      WHERE usuario_id = $1 AND id = $2 AND versao = $3`),
    [usuarioId, id, versao, ...campos, novos.pagina],
  );
  return salva ? null : MUDOU;
}

export async function excluir(db: Banco, usuarioId: string, id: number, versao: number): Promise<string | null> {
  const [excluida] = await db(comNovoWord("DELETE FROM contrato_linhas WHERE usuario_id = $1 AND id = $2 AND versao = $3"), [usuarioId, id, versao]);
  return excluida ? null : MUDOU;
}

// ---- Word ----

// O texto do contrato não pode virar título, link nem coluna de tabela no documento.
const literal = (t: string) => t.replace(/\s+/g, " ").replace(/[!-/:-@[-`{-~]/g, "\\$&");
const comPagina = (t: string, pagina: number | null) => `${literal(t)}${pagina ? ` (p. ${pagina})` : ""}`;
const RESULTADO = { confere: "confere", "nao-confere": "não confere, falta corrigir" };

export function contratoEmPartes(c: Contrato): Documento {
  const tabela = (cabecalho: string[], linhas: string[][]) => [cabecalho, cabecalho.map(() => "---"), ...linhas].map((l) => `| ${l.join(" | ")} |`).join("\n");
  const da = (secao: Secao) => c.linhas.filter((l) => l.secao === secao);
  const pontos = (lista: Ponto[]) => lista.map((p) => `- ${comPagina(p.texto, p.pagina)}`).join("\n") || NAO_ACHOU;
  const comClausula = (secao: Secao, titulo: string) => (da(secao).length ? tabela([titulo, "Cláusula"], da(secao).map((l) => [literal(l.texto), comPagina(l.clausula, l.pagina)])) : NAO_ACHOU);
  const texto = [
    `# ${literal(c.nome)}: quadro de obrigações`,
    `## Resumo\n\n${pontos(c.resumo)}`,
    `## Quadro de obrigações\n\n${tabela(["Obrigação", "Quem cumpre", "Prazo ou periodicidade", "Consequência do descumprimento", "Cláusula"], da("quadro").map((l) => [literal(l.texto), literal(l.quem), literal(l.prazo), literal(l.consequencia), comPagina(l.clausula, l.pagina)]))}`,
    `## Preço ou tarifa\n\n${comClausula("preco", "Evento")}`,
    `## Desempenho e extinção\n\n${comClausula("desempenho", "O que o contrato diz")}`,
    `## O que o contrato não diz\n\n${pontos(c.naoDiz)}`,
    `## Conferência\n\n${c.conferidas} de ${c.amostra.length} linhas sorteadas conferem com o original.${tudoConferido(c) ? "" : " **Termine a conferência antes de usar este quadro.**"}\n\n${tabela(["Obrigação", "Cláusula", "Resultado"], c.amostra.map((l) => [literal(l.texto), comPagina(l.clausula, l.pagina), l.conferencia ? RESULTADO[l.conferencia] : "não conferida"]))}`,
    ...(c.aviso ? [literal(c.aviso)] : []),
    "Quadro montado com o Claude a partir do texto do contrato. Não é parecer jurídico.",
  ].join("\n\n");
  return { partes: [{ texto, conferir: false }], fontes: [] };
}

export const registrarExportacao = (db: Banco, usuarioId: string) => db("UPDATE contratos SET exportado_em = now() WHERE usuario_id = $1 AND nome IS NOT NULL", [usuarioId]);
