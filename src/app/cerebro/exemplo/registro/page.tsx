import { Texto } from "@/components/texto";
import { registroDe } from "@/lib/cerebro";
import { abrirExemplo, Moldura } from "../moldura";

export default async function RegistroDoExemplo() {
  const { usuario, db, cerebro } = await abrirExemplo();
  const registro = await registroDe(db, cerebro.id);
  return (
    <Moldura usuario={usuario} aqui="/cerebro/exemplo/registro">
      <h1 className="mt-8 font-heading text-3xl font-bold text-primary">Regras e registro</h1>
      <section className="mt-6 rounded-lg border bg-card p-6"><h2 className="font-heading text-2xl font-semibold">Regras</h2><Texto texto={cerebro.regras} /></section>
      <section className="mt-10">
        <h2 className="font-heading text-2xl font-semibold">Registro</h2>
        <p className="mt-1 text-sm text-muted-foreground">O que mudou, quando e por causa de qual fonte.</p>
        <ul className="mt-4 divide-y rounded-lg border bg-card [overflow-wrap:anywhere]">
          {registro.map((e, i) => (
            <li key={i} className="px-5 py-4">
              <p className="font-medium">{new Date(e.criadaEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} · {e.titulo}</p>
              {e.linhas.map((l, j) => <p key={j} className="mt-1 text-sm">{l}</p>)}
              {e.comentario && <p className="mt-2 text-sm"><span className="font-medium">Comentário do professor:</span> {e.comentario}</p>}
            </li>
          ))}
        </ul>
      </section>
    </Moldura>
  );
}
