import { redirect } from "next/navigation";

// A wiki da versão 1 agora é o segundo cérebro. Aqui só restam os dossiês, em /wiki/dossie-<código>.
export default function Wiki() {
  redirect("/cerebro");
}
