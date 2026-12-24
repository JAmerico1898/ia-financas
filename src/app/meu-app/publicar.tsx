"use client";

import { useState, useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { App } from "@/lib/app";
import type { Verificacao } from "@/lib/app-publicar";
import { irParaTela, verificarPublicacao } from "./acoes";

type Tela = { titulo: string; onde: string; corpo: React.ReactNode; licao?: string };

const Link = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">{children}</a>;
const Lista = ({ children }: { children: React.ReactNode }) => <ol className="mt-3 list-decimal space-y-2 pl-5">{children}</ol>;
const Comando = ({ children }: { children: string }) => <pre tabIndex={0} aria-label="Comando" className="mt-1 overflow-x-auto rounded-lg bg-muted p-3 text-sm">{children}</pre>;

export function Publicar({ app, empresas, parado }: { app: App; empresas: string[]; parado: boolean }) {
  const [caminho, setCaminho] = useState(app.caminho);
  const [tela, setTela] = useState(app.tela);
  const [conferidos, setConferidos] = useState([false, false, false]);
  const [copiado, setCopiado] = useState("");
  const [, guardar] = useTransition();
  const ir = (c: "A" | "B", n: number) => { setCaminho(c); setTela(n); guardar(async () => { await irParaTela(c, n).catch(() => null); }); };

  if (!caminho) return (
    <>
      <p className="mt-2 max-w-prose text-muted-foreground">Publicar é opcional. O app vai para contas gratuitas suas, no GitHub e na Vercel, e qualquer pessoa com o endereço poderá abri-lo. Sua cobertura continua privada.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border p-4">
          <h3 className="font-semibold">A. VS Code no navegador</h3>
          <p className="mt-1 text-sm">Para publicar e fazer pequenas mudanças. Precisa só de uma conta no GitHub. Nada para instalar, sem terminal.</p>
          <Button type="button" className="mt-3" onClick={() => ir("A", 1)}>Seguir o caminho A</Button>
        </div>
        <div className="rounded-lg border p-4">
          <h3 className="font-semibold">B. VS Code instalado</h3>
          <p className="mt-1 text-sm">Para continuar desenvolvendo depois do curso. Precisa do VS Code, do Git e do Claude Pro, na sua conta. O terminal só aparece para dois comandos prontos.</p>
          <Button type="button" variant="outline" className="mt-3" onClick={() => ir("B", 1)}>Seguir o caminho B</Button>
        </div>
      </div>
    </>
  );

  const baixar = <a href="/meu-app/zip" className={buttonVariants({ className: "mt-3" })}>Baixar o ZIP</a>;
  const itens = ["Não há nada confidencial: nem do meu empregador, nem de cliente.", "Não há nenhuma chave de API nem senha.", "O app avisa que não é recomendação de investimento."];
  const lista = (
    <>
      <p className="mt-3">Vão a público, na sua conta, o app, o spec e os testes{empresas.length ? `, com os números da CVM de: ${empresas.join(", ")}` : ". Nenhuma empresa da sua cobertura aparece neles"}. Sua wiki, suas conclusões e o resto da cobertura não vão.</p>
      {app.ideia && <p className="mt-2">Se você digitou ou colou dados na ideia, eles podem estar no app. Abra o SPEC.md e confira.</p>}
      <fieldset className="mt-3 space-y-2">
        <legend className="font-medium">Confira e marque</legend>
        {itens.map((item, i) => <label key={item} className="flex items-start gap-2"><input type="checkbox" className="mt-1 size-4" checked={conferidos[i]} onChange={(e) => setConferidos(conferidos.map((c, j) => (j === i ? e.target.checked : c)))} />{item}</label>)}
      </fieldset>
    </>
  );
  const vercel = (
    <Lista>
      <li>Abra <Link href="https://vercel.com/signup">vercel.com/signup</Link>, escolha o plano Hobby, gratuito, e entre com a conta do GitHub.</li>
      <li>Em <Link href="https://vercel.com/new">vercel.com/new</Link>, autorize o acesso ao seu repositório e clique em &quot;Import&quot; ao lado dele.</li>
      <li>Em &quot;Framework Preset&quot;, deixe &quot;Other&quot;. Não mude mais nada.</li>
      <li>Clique em &quot;Deploy&quot; e espere. No fim, copie o endereço que termina em vercel.app.</li>
    </Lista>
  );
  const verificacao = <Verificar app={app} />;

  const telas: Record<"A" | "B", Tela[]> = {
    A: [
      { titulo: "Baixe os arquivos", onde: "Neste app", licao: "O spec anda junto com o código.", corpo: <><p className="mt-3">O ZIP traz três arquivos: index.html, SPEC.md e README.md. No Windows, clique nele com o botão direito e em &quot;Extrair tudo&quot;. No Mac, clique duas vezes.</p>{baixar}</> },
      { titulo: "Confira o que vai a público", onde: "Neste app", licao: "Um repositório público é visto por qualquer um.", corpo: lista },
      { titulo: "Ponha os arquivos no GitHub", onde: "GitHub", licao: "O GitHub guarda o código e o histórico.", corpo: (
        <Lista>
          <li>Crie uma conta gratuita em <Link href="https://github.com/signup">github.com/signup</Link>, ou entre na sua.</li>
          <li>Abra <Link href="https://github.com/new">github.com/new</Link>. Dê um nome, sem espaços nem acentos, escolha &quot;Public&quot; e marque &quot;Add a README file&quot;. Clique em &quot;Create repository&quot;.</li>
          <li>No repositório, clique em &quot;Add file&quot; e em &quot;Upload files&quot;. Arraste os três arquivos extraídos, e não o ZIP nem a pasta.</li>
          <li>Clique em &quot;Commit changes&quot;. O seu README.md entra no lugar do que o GitHub criou.</li>
        </Lista>
      ) },
      { titulo: "Ligue a Vercel ao repositório", onde: "Vercel", licao: "A Vercel transforma o repositório em endereço.", corpo: vercel },
      { titulo: "Verifique os dois endereços", onde: "Neste app", licao: "Publicar também se testa.", corpo: verificacao },
      { titulo: "Peça uma mudança pequena", onde: "Neste app", licao: "Mudança também passa pelos testes.", corpo: (
        <>
          <Lista><li>No passo 5, em &quot;Pedir uma mudança&quot;, peça algo pequeno, como um título maior.</li><li>Teste todos os critérios de novo e aprove o app no passo 6.</li><li>Copie o código da versão nova.</li></Lista>
          <Button type="button" className="mt-3" disabled={parado || !app.aprovado} onClick={() => navigator.clipboard.writeText(app.html).then(() => setCopiado("Código copiado."), () => setCopiado("O navegador não deixou copiar. Abra a aba \"Código\", selecione tudo e copie."))}>Copiar código</Button>
          {!app.aprovado && <p className="mt-2 text-sm">O botão funciona quando a versão atual estiver aprovada.</p>}
          {copiado && <p role="status" className="mt-2 text-sm">{copiado}</p>}
        </>
      ) },
      { titulo: "Envie a mudança", onde: "VS Code no navegador", licao: "Cada mudança fica registrada, com autor e motivo.", corpo: (
        <>
          <Lista>
            <li>{app.repositorio ? <Link href={app.repositorio}>Abra o seu repositório</Link> : "Abra o seu repositório"} e aperte a tecla do ponto ( . ). O VS Code abre no navegador.</li>
            <li>Clique em index.html. Selecione tudo (Ctrl+A), apague e cole o código (Ctrl+V). No Mac, use Cmd no lugar de Ctrl.</li>
            <li>Na barra à esquerda, clique no ícone de ramificação, &quot;Source Control&quot;. Escreva em uma frase o que mudou.</li>
            <li>Clique em &quot;Commit &amp; Push&quot;.</li>
          </Lista>
          <p className="mt-3 text-sm text-muted-foreground">O VS Code no navegador edita e envia arquivos, mas não executa o app: o teste continua aqui.</p>
        </>
      ) },
      { titulo: "Veja a mudança no ar", onde: "Seu site", licao: "A Vercel republica sozinha.", corpo: <><p className="mt-3">Espere um minuto, {app.site ? <Link href={app.site}>abra o seu site</Link> : "abra o seu site"} e recarregue a página. Abra também no celular. Se quiser, volte à tela 5 e verifique de novo.</p></> },
    ],
    B: [
      { titulo: "Instale o VS Code e o Git", onde: "Seu computador", corpo: (
        <>
          <Lista>
            <li>Instale o <Link href="https://code.visualstudio.com/download">VS Code</Link>, com as opções que vierem marcadas.</li>
            <li>Instale o <Link href="https://git-scm.com/downloads">Git</Link>, também com as opções que vierem marcadas. Feche e abra o VS Code.</li>
            <li>Crie uma conta gratuita em <Link href="https://github.com/signup">github.com/signup</Link>, se ainda não tiver.</li>
            <li>No VS Code, abra o menu &quot;Terminal&quot; e &quot;New Terminal&quot;. Rode os dois comandos, um por vez, com o seu nome e o seu e-mail entre as aspas:</li>
          </Lista>
          <Comando>{'git config --global user.name "Seu Nome"'}</Comando>
          <Comando>{'git config --global user.email "seu-email@exemplo.com"'}</Comando>
          <p className="mt-3 text-sm">O nome e o e-mail ficam visíveis no histórico público. Para não mostrar o seu e-mail, use o endereço &quot;noreply&quot; que o GitHub dá em <Link href="https://github.com/settings/emails">Settings &gt; Emails</Link>.</p>
        </>
      ) },
      { titulo: "Abra a pasta no VS Code", onde: "Neste app e no VS Code", corpo: <><Lista><li>Baixe o ZIP e extraia os três arquivos.</li><li>No VS Code, clique em &quot;File&quot; e &quot;Open Folder&quot; e escolha a pasta em que estão os três arquivos.</li><li>Para ver o app, clique duas vezes no index.html, na pasta: ele abre no navegador.</li></Lista>{baixar}{lista}</> },
      { titulo: "Envie ao GitHub", onde: "VS Code", corpo: (
        <Lista>
          <li>Na barra à esquerda, clique no ícone de ramificação, &quot;Source Control&quot;, e em &quot;Initialize Repository&quot;.</li>
          <li>Escreva &quot;Primeira versão&quot; no campo de mensagem e clique em &quot;Commit&quot;. Se o VS Code perguntar se deve incluir todos os arquivos, clique em &quot;Yes&quot;.</li>
          <li>Clique em &quot;Publish Branch&quot;, ou aperte Ctrl+Shift+P e escolha &quot;Publish to GitHub&quot;. Entre na sua conta pelo navegador, quando ele abrir.</li>
          <li>Escolha a opção &quot;Publish to GitHub public repository&quot;.</li>
        </Lista>
      ) },
      { titulo: "Ligue a Vercel ao repositório e verifique", onde: "Vercel e neste app", corpo: <>{vercel}{verificacao}</> },
      { titulo: "Mude o app com o Claude Code", onde: "VS Code", corpo: (
        <>
          <Lista>
            <li>No VS Code, clique em &quot;Extensions&quot;, procure &quot;Claude Code&quot;, da Anthropic, e instale. Entre com a sua conta do Claude Pro.</li>
            <li>Antes do primeiro pedido, escolha o modo de plano, &quot;Plan&quot;, no seletor abaixo do campo de mensagem. A extensão pode começar em modo automático, que altera arquivos sem perguntar.</li>
            <li>Comece sempre com este pedido:</li>
          </Lista>
          <Comando>Leia o SPEC.md e proponha um plano antes de mudar o código.</Comando>
          <p className="mt-3 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">Fora deste app, a responsabilidade por custo, chaves e segurança é sua. O uso vai para o seu Claude Pro, e não para o saldo do curso.</p>
        </>
      ) },
      { titulo: "Teste, registre e envie", onde: "VS Code", corpo: <Lista><li>Abra o index.html no navegador e refaça todos os testes do SPEC.md.</li><li>Em &quot;Source Control&quot;, escreva o que mudou e clique em &quot;Commit&quot;.</li><li>Clique em &quot;Sync Changes&quot;. Em um minuto, {app.site ? <Link href={app.site}>o seu site</Link> : "o seu site"} mostra a mudança.</li></Lista> },
    ],
  };
  const todas = telas[caminho], n = Math.min(tela, todas.length), atual = todas[n - 1];
  const temLista = (caminho === "A" && n === 2) || (caminho === "B" && n === 2);

  return (
    <>
      <p className="mt-2 text-sm text-muted-foreground">Caminho {caminho}, tela {n} de {todas.length} · <button type="button" className="text-primary underline underline-offset-4" onClick={() => ir(caminho === "A" ? "B" : "A", 1)}>Trocar para o caminho {caminho === "A" ? "B" : "A"}</button></p>
      <h3 className="mt-3 font-heading text-lg font-semibold">{atual.titulo}</h3>
      <p className="text-sm text-muted-foreground">Onde: {atual.onde}</p>
      {atual.corpo}
      {atual.licao && <p className="mt-4 border-l-2 pl-3 text-sm">{atual.licao}</p>}
      <div className="mt-5 flex gap-3">
        <Button type="button" variant="outline" disabled={n === 1} onClick={() => ir(caminho, n - 1)}>Voltar</Button>
        <Button type="button" disabled={n === todas.length || (temLista && conferidos.includes(false))} onClick={() => ir(caminho, n + 1)}>Continuar</Button>
      </div>
    </>
  );
}

function Verificar({ app }: { app: App }) {
  const [repositorio, setRepositorio] = useState(app.repositorio);
  const [site, setSite] = useState(app.site);
  const [resultado, setResultado] = useState<Verificacao | null>(null);
  const [verificando, verificar] = useTransition();
  return (
    <div className="mt-4 space-y-3">
      <label className="block font-medium">Endereço do repositório<Input value={repositorio} onChange={(e) => setRepositorio(e.target.value)} placeholder="https://github.com/sua-conta/seu-repositorio" maxLength={500} disabled={verificando} className="mt-1 font-normal" /></label>
      <label className="block font-medium">Endereço do site<Input value={site} onChange={(e) => setSite(e.target.value)} placeholder="https://seu-app.vercel.app" maxLength={500} disabled={verificando} className="mt-1 font-normal" /></label>
      <Button type="button" disabled={verificando || !repositorio.trim() || !site.trim()} onClick={() => verificar(async () => setResultado(await verificarPublicacao(repositorio, site).catch(() => ({ erro: "O app não conseguiu verificar. Tente de novo." }))))}>{verificando ? "Verificando..." : "Verificar"}</Button>
      <div role="status">
        {resultado && ("erro" in resultado ? <p className="rounded-lg bg-error-container p-3 text-sm text-on-error-container">{resultado.erro}</p> : (
          <>
            <ul className="space-y-2">{resultado.itens.map((i) => <li key={i.texto} className={i.ok ? "" : "rounded-lg bg-error-container p-3 text-on-error-container"}><strong>{i.ok ? "Certo:" : "Falta corrigir:"}</strong> {i.texto}</li>)}</ul>
            {resultado.aviso && <p className="mt-3 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">{resultado.aviso}</p>}
            {resultado.publicado && <p className="mt-3 font-medium">Seu app está no ar.</p>}
          </>
        ))}
      </div>
    </div>
  );
}
