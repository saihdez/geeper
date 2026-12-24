"use client";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { FormInvitacion } from "./form-invitacion";
import { PedirAlCliente } from "./invitacion-formularios";

/** «Nueva invitación»: la llena la persona aquí o se le manda un formulario de Google a su cliente. */
export function NuevaInvitacion() {
  const t = useTranslations("invitaciones.nueva");
  const [cliente, setCliente] = useState(useSearchParams().get("como") === "cliente");
  return (
    <div className="space-y-3 lg:space-y-5">
      <div className="segmentado" role="group" aria-label={t("quien")}>
        <button type="button" className="segmento" aria-pressed={!cliente} onClick={() => setCliente(false)}>{t("yo")}</button>
        <button type="button" className="segmento" aria-pressed={cliente} onClick={() => setCliente(true)}>{t("cliente")}</button>
      </div>
      {cliente && <PedirAlCliente />}
      {/* Se queda montado: lo escrito no se pierde al mirar la otra opción. */}
      <div className={cliente ? "hidden" : ""}><FormInvitacion /></div>
    </div>
  );
}
