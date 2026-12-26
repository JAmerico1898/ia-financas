import { listaDeFontes, NOME_DO_TIPO } from "@/lib/fontes";
import { abrirExemplo, Moldura } from "../moldura";

export default async function FontesDoExemplo() {
  const { usuario, db, cerebro } = await abrirExemplo();
  const fontes = await listaDeFontes(db, cerebro.id);
  return (
    <Moldura usuario={usuario} aqui="/cerebro/exemplo/fontes">
      <h1 className="mt-8 font-heading text-3xl font-bold text-primary">Fontes do exemplo</h1>
      <p className="mt-2 max-w-prose text-muted-foreground">As citações das páginas apontam para estas {fontes.length} fontes. O que depende de um documento que não está aqui aparece como “[sem fonte]”. De notícia, só entram o título, o endereço e o trecho citado.</p>
      <ul className="mt-6 space-y-4">
        {fontes.map((f) => (
          <li key={f.id} className="rounded-lg border bg-card p-5 [overflow-wrap:anywhere]">
            <h2 className="font-heading text-lg font-semibold">{f.titulo}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{NOME_DO_TIPO[f.tipo]} · guardada em {f.acesso.split("-").reverse().join("/")}{f.cortada && " · só uma parte do texto"}</p>
            {f.url && <a href={f.url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm text-primary underline underline-offset-4">{new URL(f.url).hostname}<span className="sr-only"> (abre em outra aba)</span></a>}
            {f.resumo && <p className="mt-3">{f.resumo}</p>}
          </li>
        ))}
      </ul>
    </Moldura>
  );
}
