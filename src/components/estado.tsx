import type { Estado } from "@/lib/wiki";

export function EtiquetaDeEstado({ estado }: { estado?: Estado }) {
  const [texto, cor] = estado === "aprovada" ? ["Aprovada", "bg-secondary text-on-secondary"] : estado === "revisao" ? ["Em revisão", "bg-primary-fixed text-on-primary-fixed"] : ["Não começada", "bg-muted text-muted-foreground"];
  return <span className={`inline-block rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap ${cor}`}>{texto}</span>;
}
