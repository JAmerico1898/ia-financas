export function Estado({ temTexto, estado }: { temTexto: boolean; estado: "revisao" | "aceita" }) {
  const [texto, cor] = !temTexto ? ["Não escrita", "bg-muted text-muted-foreground"] : estado === "aceita" ? ["Aceita", "bg-secondary text-on-secondary"] : ["Não revisada", "bg-primary-fixed text-on-primary-fixed"];
  return <span className={`inline-block rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap ${cor}`}>{texto}</span>;
}
