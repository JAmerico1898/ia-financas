import { trechosCitados } from "@/lib/cerebro-texto";
import { comparar } from "@/lib/comparar";
import type { FonteBruta } from "@/lib/fontes";
import type { Mudanca } from "@/lib/nova-fonte";

// As propostas com o antes e agora e os trechos citados, prontas para a tela.
export const itensNaTela = (m: Mudanca, fontes: FonteBruta[]) => m.itens.map(({ proposta: p, ...item }) => ({
  ...item,
  proposta: p && {
    id: p.id, situacao: p.situacao, texto: p.texto, diferencas: comparar(p.antes, p.texto).filter((d) => d.tipo !== "igual" && (d.antes.trim() || d.depois.trim())),
    trechosAntes: trechosCitados(fontes, p.citacoesAntes), trechos: trechosCitados(fontes, p.citacoes),
  },
}));
