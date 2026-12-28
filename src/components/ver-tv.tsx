"use client";
/** «Ver TV» en el panel: abre la tele virtual de esta PC en su pestaña y la enciende si estaba apagada. */
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { Icono } from "@/components/iconos-secciones";
import { publicarAviso } from "@/lib/avisos-cliente";
import type { Encendido } from "@/lib/tele";

const sinCambios = () => () => {};
// La página de la tele sólo existe en esta PC: desde otro equipo el botón no llevaría a nada.
const enEstaPc = () => ["localhost", "127.0.0.1"].includes(location.hostname);

export function VerTv({ cerrado, alAbrir }: { cerrado: boolean; alAbrir: () => void }) {
  const t = useTranslations("barra");
  const visible = useSyncExternalStore(sinCambios, enEstaPc, () => false);
  const [abriendo, setAbriendo] = useState(false);
  if (!visible) return null;

  async function abrir() {
    // La pestaña se abre en el clic (después, el navegador la bloquearía) y siempre es la misma: dos a la vez quitan fluidez.
    const pestana = window.open("", "geeper-tv");
    setAbriendo(true);
    const r = await fetch("/api/tele", { method: "POST" })
      .then((x) => x.json() as Promise<Encendido>)
      .catch((): Encendido => ({ ok: false, motivo: "fallo" }));
    setAbriendo(false);
    if (r.ok) {
      if (pestana) pestana.location.href = r.url;
      else publicarAviso({ tipo: "error", texto: t("tvBloqueada") });
      alAbrir();
      return;
    }
    pestana?.close();
    publicarAviso({ tipo: "error", texto: t(r.motivo === "memoria" ? "tvMemoria" : "tvFallo") });
  }

  return (
    <button type="button" className="panel-enlace w-full text-left" disabled={abriendo} aria-busy={abriendo} title={cerrado ? t("verTv") : undefined} onClick={abrir}>
      <Icono ruta="tele" />
      <span className="panel-nombre">{abriendo ? t("abriendoTv") : t("verTv")}</span>
    </button>
  );
}
