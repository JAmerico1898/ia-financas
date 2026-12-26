"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { Resultado } from "@/components/skill-resultado";
import { Texto } from "@/components/texto";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { dolares } from "@/lib/formato";
import type { Acao, Comparacao, Lado, Marca, Skill, Teste, Versao } from "@/lib/skill";
import { apagarSkill, avaliarTeste, marcarItem, salvarArquivo, salvarConclusao, voltarVersao } from "./acoes";
import { Tarefa } from "./tarefa";

type Props = {
  skill: Omit<Skill, "versoes"> & { versoes: { numero: number; origem: Versao["origem"]; quando: string }[] };
  final: string; custos: Record<Acao | "completar", number>; saldo: number; promptDaAula: string; regras: { tarefa: string; skill: string };
};
type Chegando = { acao: Acao; buscando: boolean; texto: string; com: string; sem: string };
const ORIGEM = { escrever: "escrita pelo Claude", mudar: "mudança pedida ao Claude", editar: "editada por você" };
const FAZENDO: Record<Acao, string> = { fazer: "Fazendo a tarefa", corrigir: "Corrigindo", pesquisar: "Pesquisando e corrigindo", escrever: "Escrevendo o SKILL.md", mudar: "Mudando o SKILL.md", testar: "Testando com a skill e sem ela" };
const PRONTO: Record<Acao, string> = { fazer: "Tarefa feita. Agora revise.", corrigir: "Correção feita e guardada.", pesquisar: "Correção feita e guardada.", escrever: "SKILL.md escrito. Leia antes de testar.", mudar: "SKILL.md mudado. Teste de novo.", testar: "Teste pronto. Compare e marque a lista." };
const COMPARAR: [Comparacao, string][] = [["melhor", "Com a skill ficou melhor"], ["igual", "Ficaram iguais"], ["pior", "Sem a skill ficou melhor"]];
const LADO: Record<Lado, string> = { com: "Com a skill", sem: "Sem a skill" };
const MINIMO = 40, MAXIMO = 4000;
const grande = "h-11 px-6 text-base";
const cartao = "mt-8 rounded-lg border bg-card p-6";
const titulo = "font-heading text-xl font-semibold";
const arquivo = "mt-3 max-h-[70vh] overflow-auto rounded-lg bg-muted p-4 font-mono text-sm whitespace-pre-wrap break-words";

export function Trabalho({ skill, final, custos, saldo, promptDaAula, regras }: Props) {
  const router = useRouter();
  const [mudandoTarefa, setMudandoTarefa] = useState(false);
  const [caso, setCaso] = useState("");
  const [correcao, setCorrecao] = useState("");
  const [prompt, setPrompt] = useState(skill.prompt ?? promptDaAula);
  const [edicao, setEdicao] = useState<string | null>(null); // null: lendo
  const [casoDoTeste, setCasoDoTeste] = useState(skill.testes[0]?.caso ?? "");
  const [mudanca, setMudanca] = useState("");
  const [conclusao, setConclusao] = useState(skill.conclusao);
  const [apagando, setApagando] = useState(false);
  const [chegando, setChegando] = useState<Chegando | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, salvar] = useTransition();

  const { versao } = skill;
  const feito = skill.resultados.at(-1);
  const correcoes = skill.resultados.flatMap((r) => r.correcao ?? []);
  const ocupado = chegando !== null || skill.fazendo !== null;
  const parado = ocupado || salvando;
  const teste = skill.testes.find((t) => t.versao === versao);
  const conferida = skill.testes.some((t) => t.versao === versao && t.com && t.sem && t.marcas.every(Boolean));
  const limpa = conclusao.replace(/\s+/g, " ").trim();

  // Chamada começada em outra aba, ou antes de recarregar: confere até terminar.
  const emOutroLugar = skill.fazendo !== null && chegando === null;
  useEffect(() => {
    if (!emOutroLugar) return;
    const relogio = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(relogio);
  }, [emOutroLugar, router]);

  async function chamarClaude(acao: Acao, texto: string) {
    setErro(""); setAviso("");
    setChegando({ acao, buscando: ["fazer", "pesquisar", "testar"].includes(acao), texto: "", com: "", sem: "" });
    const caiu = "A conexão caiu. O Claude pode ainda estar trabalhando: espere um pouco antes de pedir de novo.";
    try {
      const r = await fetch("/skill/gerar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ acao, texto }) });
      if (!r.ok || !r.body) throw new Error(r.status === 401 ? "Sua sessão terminou. Entre de novo." : "O app não respondeu. Recarregue a página e tente de novo.");
      const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let resto = "", fim: { ok: boolean; aviso?: string } | null = null;
      for (let p = await leitor.read(); !p.done; p = await leitor.read()) {
        const linhas = (resto + p.value).split("\n");
        resto = linhas.pop()!;
        for (const e of linhas.map((l) => JSON.parse(l))) {
          if ("ok" in e) { fim = e; continue; }
          const onde: "texto" | Lado = e.lado ?? "texto";
          setChegando((c) => c && { ...c, buscando: Boolean(e.busca), [onde]: e.busca ? "" : c[onde] + e.texto });
        }
      }
      if (!fim) throw new Error(caiu);
      if (!fim.ok) setErro(fim.aviso!);
      else {
        setAviso(fim.aviso ?? PRONTO[acao]);
        setCorrecao(""); setMudanca("");
      }
    } catch (e) {
      setErro(e instanceof TypeError ? caiu : (e as Error).message);
    }
    router.refresh();
    setChegando(null);
  }

  const guardar = (acao: () => Promise<string | null>, certo: string, depois?: () => void) => salvar(async () => {
    setErro(""); setAviso("");
    const problema = await acao().catch(() => "O app não conseguiu salvar. Tente de novo.");
    if (problema) setErro(problema);
    else { setAviso(certo); depois?.(); }
  });

  const preco = (valor: number, texto = "") => <p className="mt-2 text-sm">Até <strong>{dolares(valor)}</strong>. {texto}</p>;
  const seuSaldo = <p className="mt-3 text-sm text-muted-foreground">Seu saldo: {dolares(saldo)}.</p>;
  const asRegras = (texto: string) => (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-primary">Ver as regras que vão sempre junto</summary>
      <pre tabIndex={0} aria-label="Regras que vão sempre junto" className="mt-2 max-h-72 overflow-auto rounded-lg bg-muted p-4 font-sans text-xs whitespace-pre-wrap">{texto}</pre>
    </details>
  );

  const formularioDoCaso = (
    <>
      <label className="mt-3 block font-medium">
        Caso real
        <Textarea value={caso} onChange={(e) => setCaso(e.target.value)} maxLength={MAXIMO} disabled={parado} placeholder="Ex.: Alpargatas, exercício de 2025. Se a tarefa parte de um texto público, cole-o aqui." className="mt-1.5 font-normal" />
      </label>
      {asRegras(regras.tarefa)}
      <Button type="button" className={`mt-4 ${grande}`} disabled={parado || !caso.trim()} onClick={() => chamarClaude("fazer", caso)}>Fazer a tarefa</Button>
      {preco(custos.fazer, "Pesquisa na web e leva cerca de um minuto.")}
      {seuSaldo}
    </>
  );
  const formularioDoPrompt = (
    <>
      <label className="mt-3 block font-medium">
        Pedido
        <Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={MAXIMO} disabled={parado} className="mt-1.5 font-normal" />
      </label>
      {prompt !== promptDaAula && <Button type="button" variant="link" className="px-0" disabled={parado} onClick={() => setPrompt(promptDaAula)}>Voltar ao prompt da aula</Button>}
      {asRegras(regras.skill)}
      <Button type="button" className={`mt-4 ${grande}`} disabled={parado || !prompt.trim()} onClick={() => chamarClaude("escrever", prompt)}>{versao ? "Escrever de novo" : "Escrever a skill"}</Button>
      {preco(custos.escrever, "Usa a tarefa, o último resultado e as suas correções.")}
      {seuSaldo}
    </>
  );
  const formularioDoTeste = (
    <>
      <label className="mt-3 block font-medium">
        Outro caso
        <Textarea value={casoDoTeste} onChange={(e) => setCasoDoTeste(e.target.value)} maxLength={MAXIMO} disabled={parado} aria-describedby="regra-do-caso" placeholder="Ex.: Equatorial, exercício de 2025" className="mt-1.5 font-normal" />
      </label>
      <p id="regra-do-caso" className="mt-2 text-sm text-muted-foreground">Use um caso diferente do passo 2. Já usado lá: {[...new Set(skill.resultados.map((r) => (r.caso.length > 80 ? `${r.caso.slice(0, 80)}...` : r.caso)))].join("; ")}.</p>
      <Button type="button" className={`mt-4 ${grande}`} disabled={parado || edicao !== null || !casoDoTeste.trim() || skill.problemas.length > 0} onClick={() => chamarClaude("testar", casoDoTeste)}>Testar com e sem a skill</Button>
      {preco(custos.testar, "São duas chamadas, com pesquisa na web.")}
      {seuSaldo}
    </>
  );
  const listaDeCorrecoes = correcoes.length > 0 && (
    <div className="mt-5">
      <h3 className="font-heading font-semibold">Suas correções</h3>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{correcoes.map((c, i) => <li key={i}>{c}</li>)}</ol>
    </div>
  );
  const respostas = <dl className="mt-3 space-y-2 text-sm">{([["Tarefa", skill.tarefa], ["O que entra", skill.entra], ["O que sai", skill.sai], ["Como se confere", skill.confere]]).map(([t, d]) => <div key={t}><dt className="font-medium">{t}</dt><dd className="whitespace-pre-wrap">{d}</dd></div>)}</dl>;

  return (
    <>
      {erro && <p role="alert" className="mt-6 rounded-lg bg-error-container p-3 text-sm text-on-error-container">{erro}</p>}
      {aviso && <p role="status" className="mt-6 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">{aviso}</p>}
      {ocupado && (
        <section className={cartao} aria-busy="true">
          <p role="status" className="font-medium">{FAZENDO[chegando?.acao ?? skill.fazendo!]}...{chegando?.buscando && " Pesquisando na web."}</p>
          <p className="mt-1 text-sm text-muted-foreground">Se você sair desta tela, o trabalho será salvo mesmo assim.</p>
          {chegando?.texto && (["escrever", "mudar"].includes(chegando.acao) ? <pre tabIndex={0} aria-label="SKILL.md chegando" className={arquivo}>{chegando.texto}</pre> : <div className="mt-4 opacity-80"><Texto texto={chegando.texto} /></div>)}
          {chegando?.acao === "testar" && <Colunas>{(l) => <Texto texto={chegando[l] || "Trabalhando..."} />}</Colunas>}
        </section>
      )}

      {versao
        ? <details className={cartao}><summary className={`cursor-pointer ${titulo}`}>1. A tarefa</summary>{respostas}</details>
        : (
          <section className={cartao}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className={titulo}>1. A tarefa</h2>
              {!mudandoTarefa && <Button type="button" variant="outline" disabled={parado} onClick={() => setMudandoTarefa(true)}>Mudar a tarefa</Button>}
            </div>
            {mudandoTarefa ? <Tarefa inicial={skill} aoFechar={() => setMudandoTarefa(false)} /> : respostas}
          </section>
        )}

      {versao && feito ? (
        <details className={cartao}>
          <summary className={`cursor-pointer ${titulo}`}>2. Feita uma vez</summary>
          <p className="mt-3 text-sm whitespace-pre-wrap"><span className="font-medium">Caso:</span> {feito.caso}</p>
          {listaDeCorrecoes}
          <div className="mt-5"><Resultado escrito={feito} caso={feito.caso} /></div>
        </details>
      ) : !feito ? !ocupado && (
        <section className={cartao}>
          <h2 className={titulo}>2. Faça uma vez</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">Escolha um caso que você conheça bem, para ver onde o Claude erra. Só documentos públicos.</p>
          {formularioDoCaso}
        </section>
      ) : !ocupado && (
        <>
          <section className={cartao}>
            <h2 className={titulo}>2. Corrija até ficar bom</h2>
            <p className="mt-2 text-sm whitespace-pre-wrap"><span className="font-medium">Caso:</span> {feito.caso}</p>
            <div className="mt-5"><Resultado escrito={feito} caso={feito.caso} /></div>
            {listaDeCorrecoes}
            <label className="mt-6 block font-medium">
              O que corrigir
              <Textarea value={correcao} onChange={(e) => setCorrecao(e.target.value)} maxLength={MAXIMO} disabled={parado} placeholder="Ex.: se o EBITDA for ajustado, mostre também o contábil e a diferença" className="mt-1.5 font-normal" />
            </label>
            <p className="mt-2 text-sm text-muted-foreground">Escreva como regra, e não só para este caso. O app guarda cada correção e a leva para a skill.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <Button type="button" className={grande} disabled={parado || !correcao.trim()} onClick={() => chamarClaude("corrigir", correcao)}>Corrigir</Button>
                {preco(custos.corrigir, "Usa só as fontes que já tem.")}
              </div>
              <div>
                <Button type="button" variant="outline" className={grande} disabled={parado || !correcao.trim()} onClick={() => chamarClaude("pesquisar", correcao)}>Corrigir e pesquisar de novo</Button>
                {preco(custos.pesquisar, "Busca fontes novas na web.")}
              </div>
            </div>
            {seuSaldo}
            <details className="mt-5">
              <summary className="cursor-pointer font-medium text-primary">Fazer de novo, do zero</summary>
              <p className="mt-2 text-sm text-muted-foreground">As correções feitas até aqui continuam guardadas.</p>
              {formularioDoCaso}
            </details>
          </section>
          <section className={cartao}>
            <h2 className={titulo}>3. Transforme em skill</h2>
            <p className="mt-2 max-w-prose text-muted-foreground">Quando o resultado estiver bom, peça a skill. Este é o prompt da aula, e você pode mudá-lo.</p>
            {formularioDoPrompt}
          </section>
        </>
      )}

      {versao && !ocupado && (
        <>
          <section className={cartao}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className={titulo}>3. O SKILL.md</h2>
              {edicao === null && <Button type="button" variant="outline" disabled={parado} onClick={() => { setErro(""); setAviso(""); setEdicao(skill.texto); }}>Editar o SKILL.md</Button>}
            </div>
            {skill.problemas.length > 0 && (
              <div className="mt-4 rounded-lg bg-error-container p-3 text-sm text-on-error-container">
                <p className="font-medium">O arquivo está fora do formato. Edite ou peça a mudança antes de testar:</p>
                <ul className="mt-1 list-disc pl-5">{skill.problemas.map((p) => <li key={p}>{p}</li>)}</ul>
              </div>
            )}
            {edicao === null ? (
              <>
                {correcoes.length > 0 && <div className="mt-2 text-sm text-muted-foreground"><p>Confira se cada correção sua virou regra:</p><ol className="mt-1 list-decimal pl-5">{correcoes.map((c, i) => <li key={i}>{c}</li>)}</ol></div>}
                <pre tabIndex={0} aria-label="Conteúdo do SKILL.md" className={arquivo}>{skill.texto}</pre>
              </>
            ) : (
              <>
                <label className="mt-3 block font-medium">
                  Conteúdo do SKILL.md
                  <Textarea value={edicao} onChange={(e) => setEdicao(e.target.value)} maxLength={20_000} disabled={salvando} className="mt-1.5 max-h-[70vh] min-h-80 font-mono font-normal" />
                </label>
                <p className="mt-2 text-sm text-muted-foreground">Mantenha o cabeçalho, com name e description, e a seção “Conferência obrigatória”, com uma lista. Mudar o arquivo exige testar de novo.</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button type="button" className={grande} disabled={salvando} onClick={() => guardar(() => salvarArquivo(versao, edicao), "SKILL.md salvo.", () => setEdicao(null))}>Salvar o SKILL.md</Button>
                  <Button type="button" variant="outline" className={grande} disabled={salvando} onClick={() => { setEdicao(null); setErro(""); }}>Cancelar</Button>
                </div>
              </>
            )}
            <details className="mt-5">
              <summary className="cursor-pointer font-medium text-primary">Versões anteriores ({skill.versoes.length - 1})</summary>
              <ul className="mt-2 divide-y">
                {skill.versoes.map((v) => (
                  <li key={v.numero} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                    <span>Versão {v.numero}, {ORIGEM[v.origem]}, {v.quando}</span>
                    {v.numero === versao ? <span className="font-medium">Em uso</span> : <Button type="button" variant="outline" disabled={parado || edicao !== null} aria-label={`Voltar à versão ${v.numero}`} onClick={() => guardar(() => voltarVersao(v.numero), `A skill voltou à versão ${v.numero}.`)}>Voltar a esta</Button>}
                  </li>
                ))}
              </ul>
            </details>
            <details className="mt-3">
              <summary className="cursor-pointer font-medium text-primary">Pedir a skill de novo, do zero</summary>
              {formularioDoPrompt}
            </details>
          </section>

          <section className={cartao}>
            <h2 className={titulo}>4. Teste em outro caso</h2>
            {teste ? (
              <>
                <VerTeste key={teste.numero} teste={teste} aoErrar={setErro} />
                {!(teste.com && teste.sem) && (
                  <div className="mt-4">
                    <Button type="button" className={grande} disabled={parado} onClick={() => chamarClaude("testar", teste.caso)}>Fazer o que faltou</Button>
                    {preco(custos.completar)}
                  </div>
                )}
                <details className="mt-6">
                  <summary className="cursor-pointer font-medium text-primary">Testar em mais um caso</summary>
                  {formularioDoTeste}
                </details>
              </>
            ) : (
              <>
                <p className="mt-2 max-w-prose text-muted-foreground">{skill.testes.length ? "O SKILL.md mudou depois do último teste. Teste de novo." : "O Claude faz a mesma tarefa duas vezes: com a skill e sem ela. Você compara."}</p>
                {formularioDoTeste}
              </>
            )}
            {skill.testes.some((t) => t !== teste) && (
              <details className="mt-3">
                <summary className="cursor-pointer font-medium text-primary">Testes anteriores ({skill.testes.filter((t) => t !== teste).length})</summary>
                {skill.testes.filter((t) => t !== teste).map((t) => <div key={t.numero} className="mt-4 border-t pt-2"><VerTeste teste={t} aoErrar={setErro} /></div>)}
              </details>
            )}
          </section>

          <section className={cartao}>
            <h2 className={titulo}>5. Corrija, se precisar</h2>
            <label className="mt-3 block font-medium">
              O que mudar na skill
              <Textarea value={mudanca} onChange={(e) => setMudanca(e.target.value)} maxLength={MAXIMO} disabled={parado || edicao !== null} placeholder="Ex.: acrescente o passo de recalcular a dívida líquida sobre EBITDA" className="mt-1.5 font-normal" />
            </label>
            <Button type="button" className={`mt-4 ${grande}`} disabled={parado || edicao !== null || !mudanca.trim()} onClick={() => chamarClaude("mudar", mudanca)}>Mudar a skill</Button>
            {preco(custos.mudar, "Depois, teste de novo. Editar o SKILL.md você mesmo, no passo 3, não gasta saldo.")}
            {seuSaldo}
          </section>

          <section className={cartao}>
            <h2 className={titulo}>6. Conclua e aprove</h2>
            <label className="mt-3 block font-medium">
              Quando eu não confiaria nesta skill?
              <Textarea value={conclusao} onChange={(e) => setConclusao(e.target.value)} maxLength={2000} disabled={parado} aria-describedby="regra-da-conclusao" className="mt-1.5 font-normal" />
            </label>
            <p id="regra-da-conclusao" className="mt-2 text-sm text-muted-foreground">Escreva com as suas palavras. O texto entra na skill, na seção “O que esta skill não faz”. {limpa.length < MINIMO ? `Para aprovar, faltam ${MINIMO - limpa.length} caracteres.` : "Tamanho suficiente para aprovar."}{!conferida && " Falta também um teste desta versão, com todos os itens marcados."}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button type="button" className={grande} disabled={parado || edicao !== null || !conferida || limpa.length < MINIMO || (skill.aprovada && limpa === skill.conclusao)} onClick={() => guardar(() => salvarConclusao(versao, conclusao, true), "Skill aprovada.")}>Aprovar a skill</Button>
              <Button type="button" variant="outline" className={grande} disabled={parado || edicao !== null || limpa === skill.conclusao} onClick={() => guardar(() => salvarConclusao(versao, conclusao, false), "Conclusão salva. A skill ainda não está aprovada.")}>Salvar sem aprovar</Button>
            </div>
            {skill.aprovada && (
              <div className="mt-6 border-t pt-5">
                <h3 className="font-heading text-lg font-semibold">Leve a skill para o seu Claude</h3>
                <a href="/skill/zip" className={buttonVariants({ variant: "secondary", className: `mt-3 ${grande}` })}>Baixar a skill em ZIP</a>
                <ol className="mt-4 list-decimal space-y-1.5 pl-5">
                  <li>No Claude, clique em “Plugins”, na barra lateral.</li>
                  <li>Clique em “Add” e em “Upload plugin”.</li>
                  <li>Envie o arquivo ZIP, sem abrir nem mudar o nome.</li>
                  <li>Em uma conversa nova, peça a tarefa sem citar a skill e veja se o Claude a usa na hora certa.</li>
                </ol>
                <p className="mt-3 text-sm text-muted-foreground">Se a barra lateral mostrar “Customize”, abra Customize &gt; Skills, clique em “+”, em “Create skill” e em “Upload a skill”. Se a opção de skills não aparecer, ative a execução de código em Settings &gt; Capabilities.</p>
                <details className="mt-4">
                  <summary className="cursor-pointer font-medium text-primary">Ver o arquivo final, com a sua conclusão</summary>
                  <pre tabIndex={0} aria-label="SKILL.md final" className={arquivo}>{final}</pre>
                </details>
              </div>
            )}
          </section>
        </>
      )}

      <section className="mt-8">
        {apagando ? (
          <div role="group" aria-labelledby="apagar" className="rounded-lg border border-error p-6">
            <p id="apagar" className="font-medium">Apagar a tarefa, os resultados, o SKILL.md e os testes?</p>
            <p className="mt-1 text-sm">Não dá para desfazer, e o gasto não volta ao saldo.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button type="button" variant="destructive" className={`${grande} bg-error text-on-error hover:bg-error/90`} disabled={parado} onClick={() => guardar(apagarSkill, "")}>Apagar tudo</Button>
              <Button type="button" variant="outline" className={grande} disabled={salvando} onClick={() => setApagando(false)}>Cancelar</Button>
            </div>
          </div>
        ) : <Button type="button" variant="outline" disabled={parado} onClick={() => setApagando(true)}>Apagar e recomeçar</Button>}
      </section>
    </>
  );
}

const Colunas = ({ children }: { children: (l: Lado) => ReactNode }) => (
  <div className="mt-4 grid gap-4 lg:grid-cols-2">
    {(["com", "sem"] as const).map((l) => <section key={l} aria-label={LADO[l]} className="min-w-0 rounded-lg border p-4"><h3 className="mb-3 font-heading text-lg font-semibold">{LADO[l]}</h3>{children(l)}</section>)}
  </div>
);

function VerTeste({ teste, aoErrar }: { teste: Teste; aoErrar: (erro: string) => void }) {
  // Mostra a marca na hora e a desfaz se o app não conseguir salvar.
  const [marcas, setMarcas] = useState(teste.marcas);
  const [comparacao, setComparacao] = useState(teste.comparacao);
  const [, salvar] = useTransition();
  const guardar = (acao: () => Promise<string | null>, desfazer: () => void) => salvar(async () => {
    const problema = await acao().catch(() => "O app não conseguiu salvar. Tente de novo.");
    aoErrar(problema ?? "");
    if (problema) desfazer();
  });
  const marcar = (i: number, marca: Marca) => {
    const trocar = (m: Marca | null) => setMarcas((antes) => antes.map((a, j) => (j === i ? m : a)));
    trocar(marca);
    guardar(() => marcarItem(teste.numero, i, marca), () => trocar(teste.marcas[i]));
  };
  const nome = `teste-${teste.numero}`;
  const falhas = marcas.filter((m) => m === "falhou").length;
  return (
    <>
      <p className="mt-2 text-sm whitespace-pre-wrap"><span className="font-medium">Caso:</span> {teste.caso} <span className="text-muted-foreground">(versão {teste.versao} do SKILL.md)</span></p>
      <Colunas>{(l) => (teste[l] ? <Resultado escrito={teste[l]} caso={teste.caso} /> : <p className="text-muted-foreground">Este lado não ficou pronto.</p>)}</Colunas>
      {teste.com && teste.sem && (
        <>
          <h3 className="mt-6 font-heading text-lg font-semibold">Confira o resultado com a skill</h3>
          <p className="mt-1 text-sm text-muted-foreground">Esta é a lista de conferência da sua skill. {marcas.filter(Boolean).length} de {marcas.length} itens marcados.</p>
          <ul className="mt-3 divide-y">
            {teste.itens.map((item, i) => (
              <li key={i} className="py-2.5">
                <fieldset className="flex flex-wrap items-center gap-x-6 gap-y-1">
                  <legend className="float-left min-w-60 flex-1">{item}</legend>
                  {(["passou", "falhou"] as const).map((m) => (
                    <label key={m} className="flex cursor-pointer items-center gap-2"><input type="radio" name={`${nome}-${i}`} checked={marcas[i] === m} onChange={() => marcar(i, m)} className="size-4 accent-primary" />{m === "passou" ? "Passou" : "Falhou"}</label>
                  ))}
                </fieldset>
              </li>
            ))}
          </ul>
          {falhas > 0 && <p className="mt-2 text-sm">{falhas === 1 ? "1 item falhou." : `${falhas} itens falharam.`} Corrija a skill no passo 5 e teste de novo, ou diga na conclusão que ela não garante isso.</p>}
          <fieldset className="mt-5">
            <legend className="font-medium">Compare os dois resultados</legend>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
              {COMPARAR.map(([valor, rotulo]) => (
                <label key={valor} className="flex cursor-pointer items-center gap-2"><input type="radio" name={`${nome}-comparacao`} checked={comparacao === valor} onChange={() => { setComparacao(valor); guardar(() => avaliarTeste(teste.numero, valor), () => setComparacao(teste.comparacao)); }} className="size-4 accent-primary" />{rotulo}</label>
              ))}
            </div>
          </fieldset>
          {(comparacao === "igual" || comparacao === "pior") && <p role="status" className="mt-3 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">Talvez esta skill não seja necessária: o Claude faz a tarefa tão bem ou melhor sem ela. É uma conclusão válida. Você pode melhorar a skill, aprová-la assim mesmo ou começar outra.</p>}
        </>
      )}
    </>
  );
}
