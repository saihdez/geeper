"use client";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useState } from "react";
import { Aviso, postJson, useSondeo } from "./comun";
import { BOTON, Fila } from "./media-piezas";

export interface EstadoExplorador { instalado: boolean; disponible: boolean; fase: string; progreso: number; detalle: string }

export const EN_CURSO = ["descargando", "verificando", "descomprimiendo"];

/** Con qué se abren las carpetas: rustyfiles si está instalado, y si no, el botón para instalarlo. */
export function ExploradorArchivos() {
  const t = useTranslations("ajustes.explorador");
  const fr = useFraseServidor();
  const { datos: e, recargar } = useSondeo<EstadoExplorador>("/api/sistema/explorador", (d) => (d && EN_CURSO.includes(d.fase) ? 1000 : 60_000));
  const [error, setError] = useState<string | null>(null);
  // Desde otro equipo o en un sistema sin rustyfiles no hay nada que elegir.
  if (!e?.disponible) return null;
  const trabajando = EN_CURSO.includes(e.fase);
  const fallo = error ?? (e.fase === "error" && !e.instalado ? fr(e.detalle, true) : null);

  async function instalar() {
    setError(null);
    try {
      // Un solo botón: instala rustyfiles y deja lista la carpeta de creaciones.
      await postJson("/api/mi-carpeta", { accion: "preparar" });
      await recargar();
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
    }
  }

  return (
    <>
      <Fila titulo={t("titulo")} ayuda={t(e.instalado ? "ayudaInstalado" : "ayuda")}>
        {e.instalado ? <span className="shrink-0 text-sm text-tenue">rustyfiles</span> : (
          <button type="button" className={BOTON} disabled={trabajando} onClick={() => void instalar()}>
            {trabajando ? t("instalando", { n: Math.round(e.progreso * 100) }) : t("instalar")}
          </button>
        )}
      </Fila>
      {fallo && <div className="px-4 pb-3"><Aviso tipo="error">{fallo}</Aviso></div>}
    </>
  );
}
