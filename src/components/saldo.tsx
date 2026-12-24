import { dolares } from "@/lib/formato";
import { situacao, type Saldo } from "@/lib/gasto";

export const percentual = (s: Pick<Saldo, "gasto" | "limite">) => (s.limite ? Math.floor((s.gasto / s.limite) * 100) : s.gasto ? 100 : 0);

export function CartaoDeSaldo({ saldo, guardar = false }: { saldo: Saldo; guardar?: boolean }) {
  const estado = situacao(saldo);
  const usado = percentual(saldo);
  return (
    <section className="mt-8 max-w-2xl rounded-lg border bg-card p-6">
      <h2 className="font-heading text-xl font-semibold">Saldo para usar o Claude</h2>
      <p className="mt-2">{dolares(saldo.disponivel)} de {dolares(saldo.limite)}</p>
      <div role="meter" aria-label="Parte do limite já usada" aria-valuenow={Math.min(usado, 100)} aria-valuemin={0} aria-valuemax={100} className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
        <div className={`h-full ${estado === "normal" ? "bg-secondary" : "bg-error"}`} style={{ width: `${Math.min(usado, 100)}%` }} />
      </div>
      {saldo.reservado > 0 && <p className="mt-3 text-sm text-muted-foreground">{dolares(saldo.reservado)} reservados para uma chamada em andamento.</p>}
      {guardar && <p role="status" className="mt-4 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">Restam menos de US$ 3,00. Guarde esse saldo para as trilhas Minha Skill e Meu App.</p>}
      {estado === "aviso" && !guardar && <p role="status" className="mt-4 rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">Você já usou {usado}% do limite. Guarde saldo para o que ainda falta fazer.</p>}
      {estado === "esgotado" && <p role="status" className="mt-4 rounded-lg bg-error-container p-3 text-sm text-on-error-container"><strong>O saldo acabou, e o Claude parou.</strong> Ler, editar, aprovar e exportar continuam funcionando.</p>}
    </section>
  );
}
