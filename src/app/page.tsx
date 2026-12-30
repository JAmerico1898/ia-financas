import Link from "next/link";
import { Cabecalho } from "@/components/cabecalho";
import { CartaoDeSaldo } from "@/components/saldo";
import { buttonVariants } from "@/components/ui/button";
import { banco } from "@/lib/banco";
import { exemploVisivel } from "@/lib/exemplo";
import { saldoDe } from "@/lib/gasto";
import { concluida, guardarSaldo } from "@/lib/progresso";
import { exigirUsuario } from "@/lib/sessao";
import { pendente, TRILHAS, trilhaDe } from "@/lib/trilhas";

const SOBRE = {
  cobertura: "Reúna fontes sobre um assunto: o Claude escreve as páginas, cada fonte nova atualiza o que já existe, e você leva a pasta com você.",
  skill: "Transforme uma tarefa que você repete em instruções que o Claude segue, e teste em outro caso.",
  app: "Descreva um app simples, aprove o plano, teste o que o Claude construiu e, se quiser, publique.",
};

const MATERIAIS = [
  { nome: "Aula Interativa", endereco: "/aulas", sobre: "Aulas curtas, uma para cada trilha, com casos reais e perguntas no caminho. Não gastam saldo.", tamanho: "3 aulas de cerca de 20 telas", acao: "Ver as aulas" },
  { nome: "Vídeos Explicativos", endereco: "/videos", sobre: "Vídeos narrados e com legenda, um para cada trilha, com as ideias principais. Não gastam saldo.", tamanho: "3 vídeos de cerca de um minuto", acao: "Ver os vídeos" },
];

export default async function Inicio() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const [saldo, exemplo, ...trilhas] = await Promise.all([saldoDe(db, usuario.id), exemploVisivel(db, usuario), ...TRILHAS.map((t) => trilhaDe(db, usuario.id, t.id))]);
  return (
    <>
      <Cabecalho usuario={usuario} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <h1 className="font-heading text-3xl font-bold text-primary">Bem-vindo à Oficina</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">São três trilhas independentes. Escolha uma e siga até o fim; você pode trocar quando quiser, sem perder nada.</p>
        <div className="mt-8 grid gap-6 md:auto-rows-fr md:grid-cols-3">
          {trilhas.map((t) => {
            const falta = pendente(t), pronta = concluida(t), acao = pronta ? "Rever" : t.feitos ? "Continuar" : "Começar";
            return (
              <section key={t.id} className="flex flex-col rounded-lg border bg-card p-6">
                <h2 className="font-heading text-xl font-semibold">{t.nome}</h2>
                <p className="mt-2 text-muted-foreground">{SOBRE[t.id]}</p>
                <div className="mt-auto pt-5">
                  <p className="text-sm font-medium tabular-nums">{pronta ? "Concluída" : t.feitos ? `${t.feitos} de ${t.total} passos feitos` : "Não começada"}</p>
                  {t.feitos > 0 && falta && t.telas.length > 1 && <p className="mt-1 text-sm text-muted-foreground">A seguir: {falta.nome}</p>}
                  <Link href={(falta ?? t.telas[0]).endereco} aria-label={`${acao}: ${t.nome}`} className={buttonVariants({ className: "mt-4 h-11 w-full px-6 text-base" })}>{acao}</Link>
                  {t.id === "cobertura" && <Link href="/dossie" className="mt-3 block text-center text-sm text-primary underline underline-offset-4">Tenho entrevista ou reunião amanhã</Link>}
                  {t.id === "cobertura" && exemplo && <Link href="/cerebro/exemplo" className="mt-3 block text-center text-sm text-primary underline underline-offset-4">Ver o exemplo do setor elétrico</Link>}
                </div>
              </section>
            );
          })}
          {MATERIAIS.map((m) => (
            <section key={m.endereco} className="flex flex-col rounded-lg border bg-card p-6">
              <h2 className="font-heading text-xl font-semibold">{m.nome}</h2>
              <p className="mt-2 text-muted-foreground">{m.sobre}</p>
              <div className="mt-auto pt-5">
                <p className="text-sm font-medium">{m.tamanho}</p>
                <Link href={m.endereco} className={buttonVariants({ className: "mt-4 h-11 w-full px-6 text-base" })}>{m.acao}</Link>
              </div>
            </section>
          ))}
        </div>
        <CartaoDeSaldo saldo={saldo} guardar={guardarSaldo(saldo.disponivel, trilhas.map((t) => ({ trilha: t.id, feitos: t.feitos, total: t.total })))} />
      </main>
    </>
  );
}
