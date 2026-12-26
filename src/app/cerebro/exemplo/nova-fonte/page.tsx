import { notFound } from "next/navigation";
import { fontesDe, NOME_DO_TIPO } from "@/lib/fontes";
import { mudancaDoExemploId } from "@/lib/exemplo";
import { mudancaDoCerebro } from "@/lib/nova-fonte";
import { Mudancas } from "../../mudancas/[id]/mudancas";
import { itensNaTela } from "../../mudancas/[id]/na-tela";
import { abrirExemplo, Moldura } from "../moldura";

export default async function NovaFonteDoExemplo() {
  const { usuario, db, cerebro } = await abrirExemplo();
  const id = await mudancaDoExemploId(db, cerebro);
  const [m, fontes] = await Promise.all([id ? mudancaDoCerebro(db, cerebro, id) : null, fontesDe(db, cerebro.id)]);
  if (!m?.fonte) notFound();
  return (
    <Moldura usuario={usuario} aqui="/cerebro/exemplo/nova-fonte">
      <h1 className="mt-8 font-heading text-3xl font-bold text-primary [overflow-wrap:anywhere]">{m.fonte.titulo}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{NOME_DO_TIPO[m.fonte.tipo]} · guardada em {m.fonte.acesso.split("-").reverse().join("/")}</p>
      <p className="mt-2 max-w-prose text-muted-foreground">O que uma fonte nova mudou no cérebro: o antes e o agora de cada página, e onde ela contradiz o que estava escrito.</p>
      <Mudancas id={m.id} aberta={false} gerando={false} fonte={m.fonte.titulo} comentario={m.comentario} fora={[]} contradicoes={m.contradicoes} saldo={0} maximoDoComentario={0} itens={itensNaTela(m, fontes)} exemplo />
    </Moldura>
  );
}
