import { redirect } from "next/navigation";
import { banco } from "@/lib/banco";
import { cerebroDe } from "@/lib/cerebro";
import { mudancaAberta } from "@/lib/nova-fonte";
import { exigirUsuario } from "@/lib/sessao";
import { pendente, trilhaDoCerebro } from "@/lib/trilhas";

// Leva à mudança que espera o aluno ou, sem ela, ao primeiro passo que falta.
export default async function Cerebro() {
  const usuario = await exigirUsuario();
  const db = await banco();
  const cerebro = await cerebroDe(db, usuario.id);
  const aberta = cerebro && (await mudancaAberta(db, cerebro.id));
  if (aberta) redirect(aberta.tipo === "revisao" ? "/cerebro/revisar" : "/cerebro/nova-fonte");
  const trilha = await trilhaDoCerebro(db, usuario.id);
  redirect((pendente(trilha) ?? trilha.telas.at(-1)!).endereco);
}
