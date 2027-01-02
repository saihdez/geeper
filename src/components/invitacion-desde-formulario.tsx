"use client";
import { useTranslations } from "next-intl";
import type { Pedido } from "@/servicios/invitaciones/formularios";
import { Aviso, useSondeo } from "./comun";
import { FormInvitacion, type BorradorFormulario } from "./form-invitacion";

/** El formulario de siempre, ya lleno con lo que respondió el cliente, para corregir lo que no se pudo usar. */
export function DesdeFormulario({ id }: { id: string }) {
  const t = useTranslations("invitaciones.desdeFormulario");
  const { datos, error } = useSondeo<{ pedido: Pedido }>(`/api/invitaciones/formularios/${encodeURIComponent(id)}`, 3_600_000);
  if (error) return <Aviso tipo="error">{error}</Aviso>;
  if (!datos) return <p className="text-sm text-tenue">{t("cargando")}</p>;
  const p = datos.pedido;
  if (!p.borrador) return <Aviso tipo="info">{p.slug ? t("yaUsada") : t("yaUsadaOtodavia")}</Aviso>;
  return (
    <>
      <p className="text-sm text-tenue">{t("respuestas", { referencia: p.referencia })}</p>
      <Aviso tipo="alerta"><ul className="list-disc pl-4">{p.problemas.map((x) => <li key={x}>{x}</li>)}</ul></Aviso>
      <FormInvitacion desde={{ formulario: p.id, datos: p.borrador as BorradorFormulario["datos"] }} />
    </>
  );
}
