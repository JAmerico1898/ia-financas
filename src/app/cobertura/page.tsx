import { Cabecalho } from "@/components/cabecalho";
import { banco } from "@/lib/banco";
import { coberturaDe, CUSTO_POR_EMPRESA, MAXIMO, MINIMO } from "@/lib/cobertura";
import { avisos } from "@/lib/cvm";
import { COM_RECEITA, textoDeBusca } from "@/lib/empresas";
import { exigirUsuario } from "@/lib/sessao";
import { trilhaDe } from "@/lib/trilhas";
import { SETORES } from "@/lib/setores";
import { Escolha } from "./escolha";

export default async function Cobertura() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const [atual, trilha] = await Promise.all([coberturaDe(db, usuario.id), trilhaDe(db, usuario.id, "cobertura")]);
  return (
    <>
      <Cabecalho usuario={usuario} trilha={trilha} aqui="/cobertura" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="font-heading text-3xl font-bold text-primary">Setor e empresas</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Escolha o setor e as empresas que você vai estudar.</p>
        <Escolha
          setores={SETORES.map((s) => ({ id: s.id, nome: s.nome, sugeridas: Object.keys(s.sugeridas) }))}
          empresas={COM_RECEITA.map((e) => ({ codigo: e.codigo, nome: e.nome, setor: e.setor, receita: e.receita, busca: textoDeBusca(e), avisos: avisos(e) }))}
          inicial={atual && { setor: atual.setor.id, empresas: atual.empresas.map((e) => e.codigo) }}
          minimo={MINIMO}
          maximo={MAXIMO}
          custo={CUSTO_POR_EMPRESA}
        />
      </main>
    </>
  );
}
