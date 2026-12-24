"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { acessar, type Estado } from "./acoes";

export function Formulario({ provisorio }: { provisorio: boolean }) {
  const [estado, acao, enviando] = useActionState<Estado, FormData>(acessar, { etapa: "email", email: "" });
  const campo = "mt-1.5 h-11 bg-card text-base";
  return (
    <form action={acao} className="mt-6 space-y-4">
      {estado.erro && <p role="alert" className="rounded-lg bg-error-container p-3 text-sm text-on-error-container">{estado.erro}</p>}
      {estado.aviso && <p role="status" className="rounded-lg bg-primary-fixed p-3 text-sm text-on-primary-fixed">{estado.aviso}</p>}
      {estado.etapa === "email" ? (
        <>
          <label className="block text-sm font-medium">
            Seu e-mail
            <Input key="email" name="email" type="email" autoComplete="email" required defaultValue={estado.email} className={campo} />
          </label>
          {provisorio ? (
            <>
              <label className="block text-sm font-medium">
                Chave provisória
                <Input name="chave" type="password" autoComplete="current-password" required className={campo} />
              </label>
              <Button type="submit" name="intencao" value="chave" disabled={enviando} className="h-11 w-full text-base">
                {enviando ? "Conferindo..." : "Entrar"}
              </Button>
            </>
          ) : (
            <Button type="submit" name="intencao" value="pedir" disabled={enviando} className="h-11 w-full text-base">
              {enviando ? "Enviando..." : "Receber código"}
            </Button>
          )}
          <Button type="submit" name="intencao" value="tenho" formNoValidate={provisorio} variant="link" disabled={enviando} className="w-full">Já tenho um código</Button>
        </>
      ) : (
        <>
          <input type="hidden" name="email" value={estado.email} />
          <label className="block text-sm font-medium">
            Código de 6 dígitos
            <Input key="codigo" name="codigo" inputMode="numeric" autoComplete="one-time-code" pattern="\s*[0-9]{6}\s*" title="6 números" required autoFocus className={`${campo} tracking-[0.4em]`} />
          </label>
          <Button type="submit" name="intencao" value="entrar" disabled={enviando} className="h-11 w-full text-base">
            {enviando ? "Conferindo..." : "Entrar"}
          </Button>
          <div className="flex justify-between">
            {!provisorio && <Button type="submit" name="intencao" value="pedir" formNoValidate variant="link" disabled={enviando} className="px-0">Enviar outro código</Button>}
            <Button type="submit" name="intencao" value="trocar" formNoValidate variant="link" disabled={enviando} className="px-0">Trocar e-mail</Button>
          </div>
        </>
      )}
    </form>
  );
}
