"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Texto } from "@/components/texto";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { App, Criterio, Etapa, Falha } from "@/lib/app";
import { LIMITES, LINHAS_DO_PLANO, MAXIMO_DE_CRITERIOS, MINIMO_DA_CONCLUSAO, MINIMO_DE_CRITERIOS, PERGUNTAS } from "@/lib/app-limites";
import { dolares } from "@/lib/formato";
import { apagarApp, aprovarTestes, concluirApp, guardarCriterios, guardarPlano, guardarSpec, marcarCriterio } from "./acoes";
import { Publicar } from "./publicar";

type Props = { app: App | null; passo: number; tudoPassou: boolean; documento: string | null; empresas: string[]; setor: string | null; custos: Record<Etapa, number>; saldo: number };
type Chamar = (etapa: Etapa, texto?: string, comDados?: boolean) => void;
type Guardar = (acao: () => Promise<string | null>, certo: string) => void;
type Base = { custos: Record<Etapa, number>; saldo: number; parado: boolean; chamar: Chamar; guardar: Guardar };

const grande = "h-11 px-6 text-base";
const cartao = "mt-6 rounded-lg border bg-card p-6";
const titulo = "font-heading text-xl font-semibold";
const vermelho = "bg-error-container text-on-error-container hover:bg-error-container"; // o vermelho do tema perde contraste com o mouse em cima
const CAIU = "A conexão caiu. O Claude pode ainda estar trabalhando: espere um pouco antes de pedir de novo.";
const FEITO: Record<Etapa, string> = {
  ideia: "Ideia recebida.", responder: "Resposta recebida.", spec: "Spec pronto. Leia e corrija o que precisar.", conferir: "Critérios conferidos.", plano: "Plano pronto. Leia antes de aprovar.",
  construir: "App pronto. Agora teste cada critério.", corrigir: "App corrigido. Teste todos os critérios de novo: uma correção pode estragar outra parte.", mudar: "Mudança feita. Teste todos os critérios de novo.",
};
const EXEMPLOS = [
  ["Painel de comparáveis do setor", "Um painel de comparáveis do meu setor, para eu usar em reuniões. A pessoa vê as empresas em uma tabela, ordena por indicador, compara duas delas e muda a dívida líquida de uma para ver o efeito na alavancagem."],
  ["Simulador de reajuste tarifário", "Um simulador de reajuste tarifário, para um analista. A pessoa digita a receita atual, a inflação e o Fator X e vê o reajuste em % e a receita nova em R$ milhões."],
  ["Calendário de obrigações de um contrato", "Um calendário de obrigações de um contrato, para quem o acompanha. A pessoa digita ou cola uma lista com data, obrigação e responsável e vê os itens em ordem, com destaque para os que vencem em 30 dias."],
];

const juntar = (texto: string) => texto.replace(/\s+/g, " ").trim();
const Custo = ({ valor, saldo }: { valor: number; saldo: number }) => <p className="mt-4 text-sm">Esta chamada pode custar, no máximo, <strong>{dolares(valor)}</strong>. Seu saldo: {dolares(saldo)}.</p>;

// Passo já feito fica fechado, mas continua à mão.
function Passo({ n, nome, feito, aberto = false, children }: { n: number; nome: string; feito: boolean; aberto?: boolean; children: React.ReactNode }) {
  if (!feito) return <section className={cartao}><h2 className={titulo}>{n}. {nome}</h2>{children}</section>;
  return <details className={cartao} open={aberto}><summary className="cursor-pointer"><h2 className={`inline ${titulo}`}>{n}. {nome}</h2> <span className="text-sm text-muted-foreground">(feito)</span></summary>{children}</details>;
}

export function Trabalho({ app, passo, tudoPassou, documento, empresas, setor, custos, saldo }: Props) {
  const router = useRouter();
  const [chegando, setChegando] = useState<{ etapa: Etapa; letras: number } | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, salvar] = useTransition();
  const revisao = app?.revisao ?? 0;
  const ocupado = chegando !== null || Boolean(app?.gerando);
  const parado = ocupado || salvando;

  // Trabalho começado em outra aba, ou antes de recarregar: confere até terminar.
  const emOutroLugar = Boolean(app?.gerando) && chegando === null;
  useEffect(() => {
    if (!emOutroLugar) return;
    const relogio = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(relogio);
  }, [emOutroLugar, router]);

  const chamar: Chamar = async (etapa, texto = "", comDados = false) => {
    setErro(""); setAviso("");
    setChegando({ etapa, letras: 0 });
    try {
      const r = await fetch("/meu-app/chamar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ etapa, revisao, texto, comDados }) });
      if (!r.ok || !r.body) throw new Error(r.status === 401 ? "Sua sessão terminou. Entre de novo." : "O app não respondeu. Recarregue a página e tente de novo.");
      const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let resto = "", fim: { ok: boolean; aviso?: string } | null = null;
      for (let p = await leitor.read(); !p.done; p = await leitor.read()) {
        const linhas = (resto + p.value).split("\n");
        resto = linhas.pop()!;
        for (const e of linhas.map((l) => JSON.parse(l))) {
          if ("ok" in e) fim = e;
          else setChegando((c) => ({ etapa, letras: (c?.letras ?? 0) + e.texto.length }));
        }
      }
      if (!fim) throw new Error(CAIU);
      if (fim.ok) setAviso(FEITO[etapa]); else setErro(fim.aviso!);
    } catch (e) {
      setErro(e instanceof TypeError ? CAIU : (e as Error).message);
    }
    router.refresh();
    setChegando(null);
  };

  const guardar: Guardar = (acao, certo) => salvar(async () => {
    setErro(""); setAviso("");
    const problema = await acao().catch(() => "O app não conseguiu salvar. Tente de novo.");
    if (problema) setErro(problema); else setAviso(certo);
  });

  const base: Base = { custos, saldo, parado, chamar, guardar };
  const mensagens = (
    <div>
      {erro && <p role="alert" className="mt-6 rounded-lg bg-error-container p-3 text-sm text-on-error-container">{erro}</p>}
      {aviso && !ocupado && <p role="status" className="mt-6 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">{aviso}</p>}
      {ocupado && (
        <section className={cartao} aria-busy="true">
          <p role="status" className="font-medium">{chegando ? "O Claude está trabalhando..." : "O Claude está trabalhando neste app. O resultado aparece aqui quando terminar."}</p>
          {chegando && chegando.letras > 0 && <p className="mt-1 text-sm tabular-nums">{chegando.letras.toLocaleString("pt-BR")} caracteres escritos.</p>}
          <p className="mt-1 text-sm text-muted-foreground">Construir ou corrigir leva cerca de um minuto. Se você sair desta tela, o trabalho será salvo mesmo assim.</p>
        </section>
      )}
    </div>
  );
  // As mensagens aparecem logo antes do passo em que o aluno está.
  const antesDe = (n: number) => (Math.min(passo, 5) === n || (n === 5 && passo > 5) ? mensagens : null);

  return (
    <>
      {antesDe(1)}
      <Passo n={1} nome="Descreva a ideia" feito={passo > 1}><Ideia key={app?.ideia ?? ""} app={app} setor={setor} {...base} /></Passo>

      {antesDe(2)}
      {(passo >= 2 || app?.spec) && (
        <Passo n={2} nome="Escreva o spec" feito={Boolean(app!.spec)} aberto={passo === 3}>
          {app!.recusa && app!.spec && <Recusa app={app!} />}
          {app!.spec ? <Spec key={app!.spec} app={app!} {...base} /> : (
            <>
              <p className="mt-2 max-w-prose text-muted-foreground">O spec é a descrição do app em seis seções. O Claude escreve com base na sua ideia e nas suas respostas, e você corrige.</p>
              <Custo valor={custos.spec} saldo={saldo} />
              <Button type="button" className={`mt-3 ${grande}`} disabled={parado} onClick={() => chamar("spec")}>Escrever o spec</Button>
            </>
          )}
        </Passo>
      )}

      {antesDe(3)}
      {app?.spec && <Passo n={3} nome="Defina os testes" feito={app.criterios_aprovados}><Criterios key={JSON.stringify(app.criterios.map((c) => [c.teste, c.resultado, c.problema]))} app={app} {...base} /></Passo>}

      {antesDe(4)}
      {app?.criterios_aprovados && <Passo n={4} nome="Aprove o plano" feito={app.versao > 0}><Plano key={app.plano} app={app} {...base} /></Passo>}

      {antesDe(5)}
      {app && documento && (
        <>
          <Visor app={app} documento={documento} />
          <section className={cartao}><h2 className={titulo}>5. Teste</h2><Testes app={app} {...base} /></section>
          <section className={cartao}><h2 className={titulo}>6. Conclua e aprove</h2><Conclusao app={app} tudoPassou={tudoPassou} {...base} /></section>
          {(app.aprovado || app.caminho) && <section className={cartao}><h2 className={titulo}>7. Publique, se quiser</h2><Publicar app={app} empresas={empresas} parado={parado} /></section>}
        </>
      )}

      {app && <Recomecar {...base} />}
    </>
  );
}

function Recusa({ app }: { app: App }) {
  return (
    <div className="mt-3 rounded-lg bg-error-container p-4 text-on-error-container">
      <p className="font-semibold">Isto não dá para construir aqui.</p>
      <p className="mt-1">{app.recusa!.motivo}</p>
      {app.recusa!.sugestao && <p className="mt-2"><strong>Uma versão que cabe:</strong> {app.recusa!.sugestao}</p>}
    </div>
  );
}

function Ideia({ app, setor, custos, saldo, parado, chamar }: Base & { app: App | null; setor: string | null }) {
  const [ideia, setIdeia] = useState(app?.ideia ?? "");
  const [comDados, setComDados] = useState(Boolean(app?.dados));
  const [resposta, setResposta] = useState("");
  const aberta = app?.perguntas.at(-1);
  const respondidas = app?.perguntas.filter((p) => p.resposta !== null) ?? [];

  if (app?.spec) return <><p className="mt-3 whitespace-pre-wrap">{app.ideia}</p><Respondidas perguntas={respondidas} /></>;
  const formulario = (
    <>
      <p className="mt-3 max-w-prose text-muted-foreground">Diga para quem é o app e o que a pessoa faz com ele. Se tiver dados em uma planilha, cole aqui. Nada do seu empregador ou de cliente.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2"><span className="text-sm">Exemplos:</span>{EXEMPLOS.map(([nome, texto]) => <Button key={nome} type="button" variant="outline" disabled={parado} onClick={() => setIdeia(texto)}>{nome}</Button>)}</div>
      <label className="mt-4 block font-medium">
        Sua ideia
        <Textarea value={ideia} onChange={(e) => setIdeia(e.target.value)} maxLength={LIMITES.ideia} disabled={parado} className="mt-1.5 min-h-28 font-normal" />
      </label>
      {setor && <label className="mt-3 flex items-center gap-2"><input type="checkbox" checked={comDados} onChange={(e) => setComDados(e.target.checked)} disabled={parado} className="size-4" /> Levar a tabela &quot;Números&quot; da minha cobertura ({setor})</label>}
      <Custo valor={custos.ideia} saldo={saldo} />
      <Button type="button" className={`mt-3 ${grande}`} disabled={parado || !ideia.trim()} onClick={() => chamar("ideia", ideia, comDados)}>{app?.ideia ? "Enviar a ideia nova" : "Enviar a ideia"}</Button>
    </>
  );
  if (!app?.ideia) return formulario;
  return (
    <>
      {app.recusa ? (
        <>
          <Recusa app={app} />
          {app.recusa.sugestao && <Button type="button" variant="outline" className="mt-3" disabled={parado} onClick={() => setIdeia(app.recusa!.sugestao)}>Usar a versão menor</Button>}
          {formulario}
        </>
      ) : (
        <>
          <p className="mt-3 whitespace-pre-wrap">{app.ideia}</p>
          <Respondidas perguntas={respondidas} />
          {aberta?.resposta === null && (
            <>
              <label className="mt-5 block font-medium">
                <span className="block text-sm font-normal text-muted-foreground">Pergunta {app.perguntas.length} de, no máximo, {PERGUNTAS}</span>
                {aberta.pergunta}
                <Textarea value={resposta} onChange={(e) => setResposta(e.target.value)} maxLength={LIMITES.resposta} disabled={parado} className="mt-1.5 font-normal" />
              </label>
              <Custo valor={custos.responder} saldo={saldo} />
              <div className="mt-3 flex flex-wrap gap-3">
                <Button type="button" className={grande} disabled={parado || !resposta.trim()} onClick={() => { chamar("responder", resposta); setResposta(""); }}>Responder</Button>
                <Button type="button" variant="outline" className="h-auto min-h-11 px-6 text-base whitespace-normal" disabled={parado} onClick={() => chamar("spec")}>Parar as perguntas e escrever o spec (até {dolares(custos.spec)})</Button>
              </div>
            </>
          )}
          <details className="mt-6"><summary className="cursor-pointer text-primary">Mudar a ideia</summary>{formulario}</details>
        </>
      )}
    </>
  );
}

const Respondidas = ({ perguntas }: { perguntas: App["perguntas"] }) => perguntas.length > 0 && (
  <dl className="mt-4 space-y-3 border-l-2 pl-4">{perguntas.map((p, i) => <div key={i}><dt className="text-sm text-muted-foreground">{p.pergunta}</dt><dd className="whitespace-pre-wrap">{p.resposta}</dd></div>)}</dl>
);

function Spec({ app, custos, saldo, parado, chamar, guardar }: Base & { app: App }) {
  const [edicao, setEdicao] = useState<string | null>(null); // null: lendo
  if (edicao !== null) return (
    <>
      <label className="mt-3 block font-medium">
        Texto do spec, seções 1 a 5
        <Textarea value={edicao} onChange={(e) => setEdicao(e.target.value)} maxLength={LIMITES.spec} disabled={parado} className="mt-1.5 max-h-[70vh] min-h-80 font-mono font-normal" />
      </label>
      <p className="mt-2 text-sm text-muted-foreground">{app.versao ? "Mudar o spec não muda o app já construído: peça a mudança no passo 5. Os testes recomeçam." : "Mudar o spec apaga o plano, se já houver um."}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button type="button" className={grande} disabled={parado || !edicao.trim() || edicao.trim() === app.spec} onClick={() => guardar(() => guardarSpec(app.revisao, edicao), "Spec salvo.")}>Salvar spec</Button>
        <Button type="button" variant="outline" className={grande} disabled={parado} onClick={() => setEdicao(null)}>Cancelar</Button>
      </div>
    </>
  );
  return (
    <>
      <div className="mt-4"><Texto texto={app.spec} /></div>
      <p className="mt-4 text-sm text-muted-foreground">A seção 6, critérios de aceite, é o passo 3.</p>
      <Button type="button" variant="outline" className="mt-3" disabled={parado} onClick={() => setEdicao(app.spec)}>Editar spec</Button>
      {!app.versao && !app.recusa && <details className="mt-4"><summary className="cursor-pointer text-sm text-primary">Escrever o spec de novo</summary><p className="mt-2 text-sm">O texto e os critérios atuais serão trocados.</p><Custo valor={custos.spec} saldo={saldo} /><Button type="button" variant="outline" className="mt-3" disabled={parado} onClick={() => chamar("spec")}>Trocar o spec</Button></details>}
    </>
  );
}

function Criterios({ app, custos, saldo, parado, chamar, guardar }: Base & { app: App }) {
  const [linhas, setLinhas] = useState<Pick<Criterio, "teste" | "resultado">[]>(app.criterios);
  const mudou = JSON.stringify(linhas.map((l) => [juntar(l.teste), juntar(l.resultado)])) !== JSON.stringify(app.criterios.map((c) => [c.teste, c.resultado]));
  const comProblema = app.criterios.some((c) => c.problema), aConferir = app.criterios.some((c) => !c.conferido);
  const quantos = linhas.length >= MINIMO_DE_CRITERIOS && linhas.length <= MAXIMO_DE_CRITERIOS;
  const trocar = (i: number, campo: "teste" | "resultado", valor: string) => setLinhas(linhas.map((l, j) => (j === i ? { ...l, [campo]: valor } : l)));
  return (
    <>
      <p className="mt-3 max-w-prose text-muted-foreground">De {MINIMO_DE_CRITERIOS} a {MAXIMO_DE_CRITERIOS} critérios. Cada um diz o que fazer e o que deve aparecer, para que duas pessoas cheguem à mesma resposta.</p>
      <ol className="mt-4 space-y-5">
        {linhas.map((l, i) => {
          const salvo = app.criterios.find((c) => c.teste === juntar(l.teste) && c.resultado === juntar(l.resultado));
          return (
            <li key={i} className="rounded-lg border p-4">
              <div className="flex items-center justify-between gap-3"><p className="font-medium">Critério {i + 1}</p><Button type="button" variant="outline" disabled={parado} aria-label={`Retirar o critério ${i + 1}`} onClick={() => setLinhas(linhas.filter((_, j) => j !== i))}>Retirar</Button></div>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium">Teste<Textarea aria-label={`Teste ${i + 1}`} value={l.teste} onChange={(e) => trocar(i, "teste", e.target.value)} maxLength={LIMITES.criterio} disabled={parado} className="mt-1 font-normal" /></label>
                <label className="text-sm font-medium">Resultado esperado<Textarea aria-label={`Resultado esperado ${i + 1}`} value={l.resultado} onChange={(e) => trocar(i, "resultado", e.target.value)} maxLength={LIMITES.criterio} disabled={parado} className="mt-1 font-normal" /></label>
              </div>
              {salvo?.problema && <p className="mt-3 rounded-lg bg-error-container p-3 text-sm text-on-error-container"><strong>Não dá para testar.</strong> {salvo.problema}</p>}
              {salvo && !salvo.conferido && <p className="mt-3 text-sm text-muted-foreground">Ainda não conferido.</p>}
            </li>
          );
        })}
      </ol>
      <Button type="button" variant="outline" className="mt-4" disabled={parado || linhas.length >= MAXIMO_DE_CRITERIOS} onClick={() => setLinhas([...linhas, { teste: "", resultado: "" }])}>Acrescentar critério</Button>
      {!quantos && <p className="mt-3 text-sm">Você tem {linhas.length}. São de {MINIMO_DE_CRITERIOS} a {MAXIMO_DE_CRITERIOS}.</p>}
      {mudou ? (
        <div className="mt-5"><Button type="button" className={grande} disabled={parado || !quantos} onClick={() => guardar(() => guardarCriterios(app.revisao, linhas), "Critérios salvos.")}>Salvar critérios</Button>{app.versao > 0 && <p className="mt-2 text-sm text-muted-foreground">Os testes recomeçam.</p>}</div>
      ) : comProblema ? <p className="mt-5 font-medium">Reescreva os critérios apontados e salve.</p>
        : aConferir ? <><Custo valor={custos.conferir} saldo={saldo} /><Button type="button" className={`mt-3 ${grande}`} disabled={parado || !quantos} onClick={() => chamar("conferir")}>Conferir com o Claude</Button></>
        : app.criterios_aprovados ? <p className="mt-5 text-sm text-muted-foreground">Critérios aprovados.</p>
        : <Button type="button" className={`mt-5 ${grande}`} disabled={parado || !quantos} onClick={() => guardar(() => aprovarTestes(app.revisao), "Critérios aprovados.")}>Aprovar critérios</Button>}
    </>
  );
}

function Plano({ app, custos, saldo, parado, chamar, guardar }: Base & { app: App }) {
  const [plano, setPlano] = useState(app.plano);
  if (app.versao) return <p className="mt-3 whitespace-pre-wrap">{app.plano}</p>;
  if (app.recusa) return <><Recusa app={app} /><p className="mt-3">Mude o spec, no passo 2, e peça o plano de novo.</p></>;
  if (!app.plano) return (
    <>
      <p className="mt-2 max-w-prose text-muted-foreground">Antes de construir, o Claude mostra o que vai fazer, em até {LINHAS_DO_PLANO} linhas.</p>
      <Custo valor={custos.plano} saldo={saldo} />
      <Button type="button" className={`mt-3 ${grande}`} disabled={parado} onClick={() => chamar("plano")}>Pedir o plano</Button>
    </>
  );
  const mudou = plano.split("\n").map((l) => l.trim()).filter(Boolean).join("\n") !== app.plano;
  return (
    <>
      <label className="mt-3 block font-medium">
        Plano, em até {LINHAS_DO_PLANO} linhas
        <Textarea value={plano} onChange={(e) => setPlano(e.target.value)} maxLength={LIMITES.plano} disabled={parado} className="mt-1.5 font-normal" />
      </label>
      {app.plano_aprovado && !mudou ? (
        <>
          <p className="mt-3 text-sm">Plano aprovado.</p>
          <Custo valor={custos.construir} saldo={saldo} />
          <Button type="button" className={`mt-3 ${grande}`} disabled={parado} onClick={() => chamar("construir")}>Construir o app</Button>
        </>
      ) : (
        <div className="mt-4 flex flex-wrap gap-3">
          <Button type="button" className={grande} disabled={parado || !plano.trim()} onClick={() => guardar(() => guardarPlano(app.revisao, plano, true), "Plano aprovado.")}>Aprovar o plano</Button>
          <Button type="button" variant="outline" className={grande} disabled={parado || !mudou} onClick={() => guardar(() => guardarPlano(app.revisao, plano, false), "Plano salvo.")}>Salvar sem aprovar</Button>
        </div>
      )}
    </>
  );
}

function Visor({ app, documento }: { app: App; documento: string }) {
  const [aba, setAba] = useState<"app" | "codigo">("app");
  return (
    <section className={cartao}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className={titulo}>Seu app, versão {app.versao}</h2>
        <a href="/meu-app/zip" className={buttonVariants({ variant: "outline", className: "ml-auto" })}>Baixar em ZIP</a>
      </div>
      <div className="mt-4 flex gap-2">
        <Button type="button" variant={aba === "app" ? "default" : "outline"} aria-pressed={aba === "app"} onClick={() => setAba("app")}>App</Button>
        <Button type="button" variant={aba === "codigo" ? "default" : "outline"} aria-pressed={aba === "codigo"} onClick={() => setAba("codigo")}>Código</Button>
      </div>
      {/* Sem allow-same-origin: o app não alcança a sessão, os dados nem esta página. Ver src/lib/app-isolado.ts. */}
      <iframe key={app.versao} title="Seu app" sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={documento} hidden={aba !== "app"} className="mt-4 h-[75vh] w-full rounded-lg border bg-white" />
      {aba === "codigo" && <pre tabIndex={0} aria-label="Código do app, só para leitura" className="mt-4 h-[75vh] overflow-auto rounded-lg bg-muted p-4 text-xs">{app.html}</pre>}
      <p className="mt-3 text-sm text-muted-foreground">O app abre em uma área isolada, sem internet. Você não precisa abrir o código.</p>
    </section>
  );
}

function Testes({ app, custos, saldo, parado, chamar, guardar }: Base & { app: App }) {
  const [falhando, setFalhando] = useState<number | null>(null);
  const [mudanca, setMudanca] = useState("");
  const falhas = app.criterios.filter((c) => c.marca === "falhou").length, passaram = app.criterios.filter((c) => c.marca === "passou").length;
  if (!app.criterios_aprovados) return <p className="mt-3">Os critérios mudaram. Aprove-os no passo 3 antes de testar.</p>;
  return (
    <>
      <p className="mt-2 max-w-prose text-muted-foreground">Faça cada teste no app acima e marque o que aconteceu. {passaram} de {app.criterios.length} passaram nesta versão.</p>
      <ol className="mt-4 space-y-4">
        {app.criterios.map((c, i) => (
          <li key={i} data-criterio={i + 1} className="rounded-lg border p-4">
            <p><strong>{i + 1}. Teste:</strong> {c.teste}</p>
            <p className="mt-1"><strong>Resultado esperado:</strong> {c.resultado}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button type="button" variant={c.marca === "passou" ? "default" : "outline"} aria-pressed={c.marca === "passou"} aria-label={`Critério ${i + 1}: passou`} disabled={parado} onClick={() => { setFalhando(null); guardar(() => marcarCriterio(app.revisao, i, true, null), `Critério ${i + 1}: passou.`); }}>Passou</Button>
              <Button type="button" variant={c.marca === "falhou" ? "destructive" : "outline"} className={c.marca === "falhou" ? vermelho : ""} aria-pressed={c.marca === "falhou"} aria-label={`Critério ${i + 1}: falhou`} disabled={parado} onClick={() => setFalhando(i)}>Falhou</Button>
              <span className="text-sm font-medium">{c.marca === "passou" ? "Passou" : c.marca === "falhou" ? "Falhou" : "Não testado"}</span>
            </div>
            {falhando === i ? <DescreverFalha n={i + 1} criterio={c} parado={parado} cancelar={() => setFalhando(null)} salvar={(f) => { setFalhando(null); guardar(() => marcarCriterio(app.revisao, i, false, f), `Critério ${i + 1}: falhou. A descrição foi salva.`); }} />
              : c.falha && <p className="mt-3 text-sm"><strong>Fiz:</strong> {c.falha.fez} <strong>Esperava:</strong> {c.falha.esperava} <strong>Vi:</strong> {c.falha.viu}</p>}
          </li>
        ))}
      </ol>
      {falhas > 0 && (
        <div className="mt-6 border-t pt-5">
          <h3 className="font-heading text-lg font-semibold">Peça a correção</h3>
          <p className="mt-1 text-sm text-muted-foreground">{falhas === 1 ? "Uma falha vai" : `${falhas} falhas vão`} junto. Depois da correção, todos os critérios voltam a &quot;não testado&quot;.</p>
          <Custo valor={custos.corrigir} saldo={saldo} />
          <Button type="button" className={`mt-3 ${grande}`} disabled={parado || falhando !== null} onClick={() => chamar("corrigir")}>Corrigir com o Claude</Button>
        </div>
      )}
      <details className="mt-6 border-t pt-5">
        <summary className="cursor-pointer font-heading text-lg font-semibold">Pedir uma mudança</summary>
        <label className="mt-3 block font-medium">
          O que mudar no app
          <Textarea value={mudanca} onChange={(e) => setMudanca(e.target.value)} maxLength={LIMITES.mudanca} disabled={parado} placeholder="Ex.: deixe o título maior" className="mt-1.5 font-normal" />
        </label>
        <p className="mt-2 text-sm text-muted-foreground">Uma mudança pequena por vez. Todos os critérios voltam a &quot;não testado&quot;. Se ela muda o que o app faz, mude também o spec.</p>
        <Custo valor={custos.mudar} saldo={saldo} />
        <Button type="button" variant="outline" className={`mt-3 ${grande}`} disabled={parado || !mudanca.trim()} onClick={() => chamar("mudar", mudanca)}>Mudar o app</Button>
      </details>
    </>
  );
}

function DescreverFalha({ n, criterio, parado, cancelar, salvar }: { n: number; criterio: Criterio; parado: boolean; cancelar: () => void; salvar: (f: Falha) => void }) {
  const [falha, setFalha] = useState<Falha>(criterio.falha ?? { fez: "", esperava: criterio.resultado, viu: "" });
  const campo = (nome: keyof Falha, rotulo: string) => (
    <label className="block text-sm font-medium">{rotulo}<Textarea value={falha[nome]} onChange={(e) => setFalha({ ...falha, [nome]: e.target.value })} maxLength={LIMITES.falha} disabled={parado} className="mt-1 font-normal" /></label>
  );
  return (
    <fieldset className="mt-4 space-y-3 rounded-lg bg-muted p-4">
      <legend className="sr-only">Falha no critério {n}</legend>
      {campo("fez", "O que você fez")}{campo("esperava", "O que esperava")}{campo("viu", "O que viu")}
      <div className="flex flex-wrap gap-3"><Button type="button" disabled={parado || Object.values(falha).some((t) => !t.trim())} onClick={() => salvar(falha)}>Salvar a falha</Button><Button type="button" variant="outline" disabled={parado} onClick={cancelar}>Cancelar</Button></div>
    </fieldset>
  );
}

function Conclusao({ app, tudoPassou, parado, guardar }: Base & { app: App; tudoPassou: boolean }) {
  const [conclusao, setConclusao] = useState(app.conclusao);
  const letras = juntar(conclusao).length;
  const salva = app.aprovado && juntar(conclusao) === app.conclusao;
  return (
    <>
      <label className="mt-3 block font-medium">
        O que faltou no meu spec?
        <Textarea value={conclusao} onChange={(e) => setConclusao(e.target.value)} maxLength={LIMITES.conclusao} disabled={parado} aria-describedby="regra-da-conclusao" className="mt-1.5 font-normal" />
      </label>
      <p id="regra-da-conclusao" className="mt-2 text-sm text-muted-foreground">Escreva com as suas palavras; o Claude não vê nem avalia esta resposta. {letras < MINIMO_DA_CONCLUSAO ? `Faltam ${MINIMO_DA_CONCLUSAO - letras} caracteres.` : "Tamanho suficiente."} {!tudoPassou && "Para aprovar, todos os critérios precisam passar nesta versão."}</p>
      <Button type="button" className={`mt-4 ${grande}`} disabled={parado || !tudoPassou || letras < MINIMO_DA_CONCLUSAO || salva} onClick={() => guardar(() => concluirApp(app.revisao, conclusao), "App aprovado.")}>Aprovar o app</Button>
      {app.aprovado && <p className="mt-3 text-sm">App aprovado, na versão {app.versao}. A trilha está completa.</p>}
    </>
  );
}

function Recomecar({ parado, guardar }: Base) {
  const [confirmando, setConfirmando] = useState(false);
  return (
    <section className="mt-10 border-t pt-6">
      {confirmando ? (
        <div role="group" aria-label="Confirmar">
          <p className="font-medium">Apagar o app, o spec, os testes e a conclusão? Não dá para desfazer, e o que você gastou não volta ao saldo.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button type="button" variant="destructive" className={vermelho} disabled={parado} onClick={() => { setConfirmando(false); guardar(apagarApp, "App apagado. Você pode começar outro."); }}>Sim, apagar tudo</Button>
            <Button type="button" variant="outline" onClick={() => setConfirmando(false)}>Não apagar</Button>
          </div>
        </div>
      ) : <Button type="button" variant="outline" disabled={parado} onClick={() => setConfirmando(true)}>Apagar e recomeçar</Button>}
    </section>
  );
}
