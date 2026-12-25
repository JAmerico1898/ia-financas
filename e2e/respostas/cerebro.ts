import type { Responder } from "../claude.ts";

const PAGINAS = [
  { url: "https://sono.example.org/revisao", title: "Revisão sobre sono", tipo: "artigo", motivo: "Reúne 40 estudos." },
  { url: "https://saude.example.gov/guia", title: "Guia oficial do sono", tipo: "oficial", motivo: "É o documento original." },
  { url: "https://fechado.example.com/noticia", title: "Notícia fechada", tipo: "noticia", motivo: "Dados recentes." },
  { url: "https://sono.example.org/relatorio.pdf", title: "Relatório em PDF", tipo: "oficial", motivo: "Traz as tabelas." },
];
const uso = { input_tokens: 9000, output_tokens: 300 };

// O que o Claude simulado responde aos pedidos deste módulo; null se o pedido não é dele.
export const responder: Responder = (texto, pedido) => {
  const ferramenta = (pedido.tools as { name: string }[] | undefined)?.[0]?.name;
  if (ferramenta === "web_fetch") {
    const url = /https?:\S+/.exec(texto)![0];
    if (url.includes("fechado")) return { tipo: "completa", texto: "", uso, blocos: [{ leitura: { url, erro: "url_not_accessible" } }, { texto: "Não consegui." }] };
    return { tipo: "completa", texto: "", uso, demora: 700, blocos: [
      { leitura: { url, titulo: "Título da página", texto: `# Sono e memória\n\nVeja [o estudo](https://x.example/1). ${"O sono profundo consolida a memória do dia. ".repeat(60)}` } },
      { texto: "A página resume o que se sabe sobre sono e memória." },
    ] };
  }
  if (texto.includes("Proponha as regras e a lista de páginas.")) {
    const fontes = [...JSON.stringify(pedido.messages).matchAll(/Arquivo: ([\w-]+)/g)].map((m) => m[1]);
    const paginas = ["Visão geral", "Fases do sono", "Memória", "O que fazer na aula", "Perguntas em aberto"].map((titulo, i) => ({ titulo, pergunta: `O que as fontes dizem sobre ${titulo.toLowerCase()}?`, fontes: [fontes[i % fontes.length], "inventada"] }));
    return { tipo: "completa", texto: JSON.stringify({ regras: "## Objetivo\nPreparar uma aula sobre sono.\n\n## Estilo\nFrases curtas.", paginas }), uso, demora: 1500 };
  }
  if (texto.includes("Revise a base.")) {
    const vazio = { trechos: [], problema: "", fontes: [], titulo: "", pergunta: "", busca: "" };
    const nova = /Arquivo: ([\w-]*artigo-tres)/.exec(JSON.stringify(pedido.messages))![1];
    return { tipo: "completa", uso, demora: 1500, texto: JSON.stringify({ achados: [
      { ...vazio, tipo: "contradicao", trechos: [{ slug: "memoria", trecho: "Adultos dormem 9 horas" }, { slug: "visao-geral", trecho: "Adultos dormem 7 horas" }], problema: "As horas de sono não batem." },
      { ...vazio, tipo: "contradicao", trechos: [{ slug: "memoria", trecho: "Trecho inventado" }, { slug: "visao-geral", trecho: "Adultos dormem 7 horas" }], problema: "x" },
      { ...vazio, tipo: "vencido", trechos: [{ slug: "fases-do-sono", trecho: "Fixa o que foi aprendido" }], fontes: [nova], problema: "O artigo novo limita o efeito ao sono profundo." },
      { ...vazio, tipo: "falta-pagina", trechos: [{ slug: "memoria", trecho: "O sono consolida a memória" }], titulo: "Sonecas", pergunta: "Soneca curta ajuda a memória?", problema: "Várias páginas citam o assunto." },
      { ...vazio, tipo: "lacuna", trechos: [{ slug: "memoria", trecho: "O efeito em crianças é" }], problema: "Falta o efeito em crianças.", busca: "efeito do sono na memória de crianças" },
    ] }) };
  }
  if (texto.includes("Uma revisão da base encontrou pontos")) {
    const pagina = /<pagina>\n([\s\S]*)\n<\/pagina>/.exec(texto)![1];
    const [antes, depois] = pagina.split(/Adultos dormem \d horas/);
    return { tipo: "completa", texto: "", uso, demora: 700, blocos: [{ texto: antes }, { texto: "Adultos dormem de 7 a 9 horas", citacoes: [{ documento: 0, bloco: 1, cited_text: "x" }] }, { texto: depois ?? "." }] };
  }
  if (texto.includes("Diga o que muda na base com a fonte nova.")) {
    const vazio = { paginas: [], novas: [], contradicoes: [] };
    const plano = JSON.stringify(pedido.messages).includes("Sem relação") ? vazio : {
      paginas: [{ slug: "fases-do-sono", porque: "Atualiza as horas de sono de adultos." }, { slug: "memoria", porque: "Traz um limite para o efeito do sono." }, { slug: "o-que-fazer-na-aula", porque: "Traz uma atividade nova." }],
      novas: [{ titulo: "Sonecas", pergunta: "Soneca curta ajuda a memória?", porque: "Nenhuma página trata de sonecas." }],
      contradicoes: [{ slug: "memoria", trecho: "O sono consolida a memória", novo: "O efeito só aparece com mais de 6 horas de sono." }, { slug: "memoria", trecho: "Trecho inventado", novo: "x" }],
    };
    return { tipo: "completa", texto: JSON.stringify(plano), uso, demora: 1500 };
  }
  if (texto.includes("Entrou uma fonte nova, o documento 1.")) {
    const [antes, depois] = /<pagina>\n([\s\S]*)\n<\/pagina>/.exec(texto)![1].split("Adultos dormem 7 horas");
    return { tipo: "completa", texto: "", uso, demora: 1500, blocos: [{ texto: antes }, { texto: "Adultos dormem de 7 a 9 horas", citacoes: [{ documento: 0, bloco: 1, cited_text: "x" }] }, { texto: depois ?? "." }] };
  }
  if (texto.includes("Título da página: ")) {
    if (texto.includes("FALHE")) return { tipo: "erro", status: 400 };
    if (texto.includes("MUDANÇA PEDIDA")) return { tipo: "completa", texto: "Texto mudado [1].", uso, demora: 500 };
    return { tipo: "completa", texto: "", uso, demora: 2500, blocos: [
      { texto: "O sono consolida a memória", citacoes: [{ documento: 0, bloco: 1, cited_text: "x" }] },
      { texto: ". Veja [Visão geral](visao-geral.md) e [Página inventada](inventada.md).\n\n## Em números\n\nAdultos dormem 7 horas. O efeito em crianças é [sem fonte].\n\n| Fase | O que faz |\n|---|---|\n| Profunda | " },
      { texto: "Fixa o que foi aprendido", citacoes: [{ documento: 0, bloco: 3, cited_text: "x" }] },
      { texto: " |\n" },
    ] };
  }
  if (ferramenta === "web_search" && texto.includes("\nProcure: ")) {
    if (texto.includes("FALHE")) return { tipo: "erro", status: 400 };
    return { tipo: "completa", texto: "", uso: { ...uso, buscas: 2 }, demora: 700, blocos: [
      { busca: true, resultados: PAGINAS.map(({ url, title }) => ({ url, title })) },
      { texto: [...PAGINAS, { url: "https://inventado.example.com", title: "Página inventada", tipo: "artigo", motivo: "x" }].map((p) => `${p.url} | ${p.tipo} | ${p.title} | ${p.motivo}`).join("\n") },
    ] };
  }
  return null;
};
