import type { Metadata } from "next";
import { Cabecalho } from "@/components/cabecalho";
import { exigirUsuario } from "@/lib/sessao";

export const metadata: Metadata = { title: "Vídeos Explicativos" };

// Vídeos prontos em public/videos, gerados fora do app (pasta videos/ do curso).
const VIDEOS = [
  { arquivo: "cerebro", nome: "Segundo Cérebro", sobre: "Como guardar o que você lê e achar a resposta depois, com a fonte." },
  { arquivo: "skill", nome: "Skill", sobre: "Como explicar uma tarefa uma vez só e parar de repetir as instruções." },
  { arquivo: "app", nome: "App", sobre: "Como pedir uma ferramenta por escrito e saber se ela ficou certa." },
];

export default async function Videos() {
  const usuario = await exigirUsuario();
  return (
    <>
      <Cabecalho usuario={usuario} aqui="/videos" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="font-heading text-3xl font-bold text-primary">Vídeos Explicativos</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Três vídeos de cerca de um minuto, um para cada tópico do curso. Não gastam saldo.</p>
        <div className="mt-8 grid gap-10">
          {VIDEOS.map((v) => (
            <section key={v.arquivo} aria-labelledby={v.arquivo}>
              <h2 id={v.arquivo} className="font-heading text-xl font-semibold">{v.nome}</h2>
              <p className="mt-1 text-muted-foreground">{v.sobre}</p>
              <video controls playsInline preload="none" poster={`/videos/${v.arquivo}.jpg`} aria-label={`Vídeo: ${v.nome}`} className="mt-4 aspect-video w-full rounded-lg border bg-card">
                <source src={`/videos/${v.arquivo}.mp4`} type="video/mp4" />
                <track kind="captions" src={`/videos/${v.arquivo}.vtt`} srcLang="pt-BR" label="Português" default />
              </video>
            </section>
          ))}
        </div>
      </main>
    </>
  );
}
