"use client";
/** La tele virtual de esta PC (src/lib/tele.ts), en Configuración → General: encenderla, apagarla y abrirla en su pestaña. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { Encendido, EstadoTele } from "@/lib/tele";
import { Aviso, postJson, useSondeo } from "./comun";
import { useEnEstaPc } from "./islote";
import { BOTON, Fila, Interruptor } from "./media-piezas";

const URL = "/api/tele";

export function FilaTele() {
  return useEnEstaPc() ? <Encender /> : null;
}

/** La página de canales de una lista .m3u (/tv): se llega desde aquí o desde el buscador. */
export function FilaCanales() {
  const t = useTranslations("ajustes.tele");
  return (
    <Fila titulo={t("canales")} ayuda={t("canalesAyuda")}>
      <Link className={BOTON} href="/tv">{t("abrirCanales")}</Link>
    </Fila>
  );
}

function Encender() {
  const t = useTranslations("ajustes.tele");
  const { datos, recargar } = useSondeo<EstadoTele>(URL, 15_000);
  const [pedido, setPedido] = useState<boolean | null>(null);
  const [error, setError] = useState<"memoria" | "fallo" | null>(null);
  if (!datos?.instalada) return null;

  async function cambiar(encender: boolean) {
    if (pedido !== null) return;
    setPedido(encender);
    setError(null);
    const r = await postJson<Encendido>(URL, { accion: encender ? "encender" : "apagar" }).catch((): Encendido => ({ ok: false, motivo: "fallo" }));
    if (!r.ok) setError(r.motivo);
    await recargar();
    setPedido(null);
  }

  return (
    <>
      <Fila titulo={t("titulo")} ayuda={t(pedido === null ? "ayuda" : pedido ? "encendiendo" : "apagando")}>
        <div className="flex shrink-0 items-center gap-3">
          {/* Siempre la misma pestaña: dos teles a la vez quitan fluidez. */}
          {datos.encendida && pedido === null && <a className={BOTON} href={datos.url} target="geeper-tv">{t("ver")}</a>}
          <Interruptor etiqueta={t("titulo")} activo={pedido ?? datos.encendida} cambiar={(v) => void cambiar(v)} />
        </div>
      </Fila>
      {error && <div className="px-4 pb-3"><Aviso tipo="error">{t(error)}</Aviso></div>}
    </>
  );
}
