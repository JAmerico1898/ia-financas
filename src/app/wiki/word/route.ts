import { redirect } from "next/navigation";

// O Word da wiki agora sai do passo Levar.
export function GET() {
  redirect("/cerebro/levar");
}
