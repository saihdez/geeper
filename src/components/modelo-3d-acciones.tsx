"use client";
/** Lo que se hace con un modelo 3D ya creado: descargarlo o abrirlo en Blender para cambiarlo. */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { postJson } from "./comun";
import { urlImagen } from "./estudio-comun";

export function AccionesModelo3d({ token }: { token: string }) {
  const t = useTranslations("media.modelos3d");
  const [estado, setEstado] = useState<"" | "abriendo" | "abierto">("");
  const [fallo, setFallo] = useState<string | null>(null);

  async function abrir() {
    setEstado("abriendo");
    setFallo(null);
    try {
      await postJson("/api/modelos-3d/abrir", { token });
      setEstado("abierto");
    } catch (e) {
      setEstado("");
      setFallo((e as Error).message);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <a className="boton" href={`${urlImagen(token)}?descargar`} download>{t("descargar")}</a>
        <button type="button" className="boton" disabled={estado === "abriendo"} onClick={() => void abrir()}>{estado === "abriendo" ? t("abriendo") : t("abrirBlender")}</button>
      </div>
      {estado === "abierto" && <p className="text-xs text-tenue" role="status">{t("abierto")}</p>}
      {fallo && <p className="text-xs text-amber-300" role="alert">{fallo}</p>}
    </div>
  );
}
