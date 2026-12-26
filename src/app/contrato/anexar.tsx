"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { custoMaximo, lerAnexo, type Anexo } from "@/lib/contrato-pedido";
import { dolares } from "@/lib/formato";
import { lerPdf } from "@/lib/pdf";

const CAIU = "A conexão caiu. O Claude pode ainda estar lendo: espere um pouco antes de pedir de novo.";

export function Anexar({ gerando, atual, saldo }: { gerando: boolean; atual: string | null; saldo: number }) {
  const router = useRouter();
  const [anexo, setAnexo] = useState<Anexo | null>(null);
  const [publico, setPublico] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [obrigacoes, setObrigacoes] = useState<number | null>(null); // null: nenhuma chamada nesta aba
  const [prontos, setProntos] = useState(0); // a cada quadro pronto, o formulário recomeça vazio
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const ocupado = obrigacoes !== null || gerando;

  // Leitura começada em outra aba, ou antes de recarregar: confere até terminar.
  const emOutroLugar = gerando && obrigacoes === null;
  useEffect(() => {
    if (!emOutroLugar) return;
    const relogio = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(relogio);
  }, [emOutroLugar, router]);

  async function escolher(arquivo: File | undefined) {
    setErro(""); setAviso(""); setAnexo(null); setPublico(false);
    if (!arquivo) return;
    setLendo(true);
    const lido = await lerPdf(new Uint8Array(await arquivo.arrayBuffer())).catch(() => ({ ok: false as const, aviso: "Não foi possível ler este arquivo." }));
    // As mesmas regras do servidor, para avisar antes de enviar.
    const conferido = lido.ok ? lerAnexo({ nome: arquivo.name, publico: true, paginas: lido.paginas }) : lido;
    if (conferido.ok) setAnexo(conferido.anexo);
    else setErro(conferido.aviso);
    setLendo(false);
  }

  async function montar() {
    setErro(""); setAviso(""); setObrigacoes(0);
    try {
      const r = await fetch("/contrato/gerar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...anexo, publico }) });
      if (r.status === 400) throw new Error((await r.json()).aviso);
      if (!r.ok || !r.body) throw new Error(r.status === 401 ? "Sua sessão terminou. Entre de novo." : "O app não respondeu. Recarregue a página e tente de novo.");
      const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let resto = "", fim: { ok: boolean; aviso?: string } | null = null;
      for (let p = await leitor.read(); !p.done; p = await leitor.read()) {
        const linhas = (resto + p.value).split("\n");
        resto = linhas.pop()!;
        for (const e of linhas.map((l) => JSON.parse(l))) {
          if ("ok" in e) fim = e;
          else setObrigacoes(e.obrigacoes);
        }
      }
      if (!fim) throw new Error(CAIU);
      if (!fim.ok) setErro(fim.aviso!);
      else { setAviso("Quadro pronto. Agora confira as linhas sorteadas."); setAnexo(null); setPublico(false); setProntos((n) => n + 1); }
    } catch (e) {
      setErro(e instanceof TypeError ? CAIU : (e as Error).message);
    }
    router.refresh();
    setObrigacoes(null);
  }

  const semTexto = anexo?.paginas.filter((p) => !p.texto.trim()).map((p) => p.numero) ?? [];
  const formulario = (
    <>
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">PDF com texto, de até 100 páginas. Nada de empregador ou de cliente. O arquivo não sai do seu computador: só o texto é enviado ao Claude, e o app guarda só as páginas citadas e as do título de cada cláusula.</p>
      <label className="mt-4 block font-medium">
        Contrato em PDF
        <Input type="file" accept="application/pdf,.pdf" disabled={ocupado || lendo} onChange={(e) => escolher(e.target.files?.[0])} className="mt-1.5 block h-11 max-w-xl bg-card py-2 font-normal" />
      </label>
      {lendo && <p role="status" className="mt-3 text-sm">Lendo o PDF...</p>}
      {anexo && (
        <>
          <p className="mt-3 text-sm">{anexo.nome}: {anexo.paginas.length === 1 ? "1 página" : `${anexo.paginas.length} páginas`}.{semTexto.length > 0 && ` Sem texto, o Claude não vai ler: página ${semTexto.join(", ")}.`}</p>
          <label className="mt-4 flex items-start gap-2 font-medium">
            <input type="checkbox" checked={publico} disabled={ocupado} onChange={(e) => setPublico(e.target.checked)} className="mt-1 size-4 accent-primary focus-visible:ring-3 focus-visible:ring-ring/50" />
            Confirmo que este documento é público
          </label>
          <p className="mt-4 text-sm">Esta chamada pode custar, no máximo, <strong>{dolares(custoMaximo(anexo))}</strong>. Seu saldo: {dolares(saldo)}. Pode levar alguns minutos.</p>
          {atual && <p className="mt-2 text-sm">O quadro novo substitui o atual, com as suas correções. Se precisar dele, baixe antes em Word.</p>}
          <Button type="button" className="mt-3 h-11 px-6 text-base" disabled={ocupado || !publico} onClick={montar}>Montar o quadro</Button>
        </>
      )}
    </>
  );

  return (
    <>
      {/* Escondido, e não retirado: se a chamada falhar, o arquivo escolhido continua no campo. */}
      <div key={prontos} hidden={ocupado}>
        {atual
          ? <details className="mt-8 rounded-lg border bg-card p-6"><summary className="cursor-pointer font-heading text-lg font-semibold">Anexar outro contrato</summary>{formulario}</details>
          : <section className="mt-8 rounded-lg border bg-card p-6"><h2 className="font-heading text-xl font-semibold">Anexe o contrato</h2>{formulario}</section>}
      </div>
      {ocupado && (
        <section className="mt-8 rounded-lg border bg-card p-6" aria-busy="true">
          <p role="status" className="font-medium">{obrigacoes ? `Montando o quadro: ${obrigacoes === 1 ? "1 obrigação" : `${obrigacoes} obrigações`} até agora.` : "O Claude está lendo o contrato..."}</p>
          <p className="mt-1 text-sm text-muted-foreground">Se você sair desta tela, o quadro será salvo mesmo assim.</p>
        </section>
      )}
      {erro && <p role="alert" className="mt-6 rounded-lg bg-error-container p-3 text-sm text-on-error-container">{erro}</p>}
      {aviso && <p role="status" className="mt-6 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">{aviso}</p>}
    </>
  );
}
