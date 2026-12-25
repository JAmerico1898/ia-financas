import { redirect } from "next/navigation";
import { banco } from "@/lib/banco";
import { exigirUsuario } from "@/lib/sessao";
import { pendente, trilhaDoCerebro } from "@/lib/trilhas";

// Leva ao primeiro passo que falta.
export default async function Cerebro() {
  const usuario = await exigirUsuario();
  const trilha = await trilhaDoCerebro(await banco(), usuario.id);
  redirect((pendente(trilha) ?? trilha.telas.at(-1)!).endereco);
}
