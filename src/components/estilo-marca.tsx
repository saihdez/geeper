"use client";
/** La imagen de una marca, entera: lo básico y, en el mismo sitio, todos los detalles de sus videos y portadas. */
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { Negocio } from "@/lib/negocios";
import { AL_CAMBIAR_NEGOCIOS } from "@/lib/perfil-cliente";
import { tieneNombrePropio } from "@/lib/presets";
import { AparienciaPlantilla } from "./apariencia-plantilla";
import { Aviso, Cargando, useSondeo } from "./comun";
import { EditorPlantilla, type FilaPlantilla } from "./editor-plantilla";
import { ElegirIdentidad } from "./identidad-marca";
import { PasoImagen } from "./paso-imagen";

function Detalles({ negocio, que, alCerrar }: { negocio: string; que: "video" | "portada"; alCerrar: () => void }) {
  const t = useTranslations("ajustes.estiloMarca");
  const { datos, error, recargar } = useSondeo<{ plantillas: FilaPlantilla[] }>("/api/plantillas", 600_000);
  const fila = datos?.plantillas.find((p) => p.negocio === negocio);
  // Los colores, el logo y la letra también son del negocio: el resto de la página los vuelve a leer.
  const guardado = () => {
    void recargar();
    window.dispatchEvent(new Event(AL_CAMBIAR_NEGOCIOS));
  };
  if (error && !datos) return <Aviso tipo="error">{error}</Aviso>;
  if (!datos) return <Cargando>{t("cargando")}</Cargando>;
  if (!fila) return <Aviso tipo="error">{t("sinEstilo")}</Aviso>;
  if (que === "video") return <EditorPlantilla fila={fila} alGuardar={guardado} alCerrar={alCerrar} />;
  return (
    <div className="space-y-3">
      <AparienciaPlantilla slug={fila.slug} alCambiar={() => void recargar()} />
      <button type="button" className="boton" onClick={alCerrar}>{t("volver")}</button>
    </div>
  );
}

export function EstiloMarca({ negocio }: { negocio: Negocio }) {
  const t = useTranslations("ajustes.estiloMarca");
  // Uno a la vez: cada parte guarda desde su propia copia.
  const [abierto, setAbierto] = useState<"video" | "portada" | null>(null);
  if (abierto) return <Detalles negocio={negocio.id} que={abierto} alCerrar={() => setAbierto(null)} />;
  return (
    <>
      <ElegirIdentidad negocio={negocio} />
      <PasoImagen key={JSON.stringify([negocio.colores, negocio.identidad])} negocio={negocio} />
      {tieneNombrePropio(negocio) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-3">
          <button type="button" className="boton" onClick={() => setAbierto("video")}>{t("video")}</button>
          {!negocio.identidad && <button type="button" className="boton" onClick={() => setAbierto("portada")}>{t("portada")}</button>}
          <p className="w-full text-xs text-tenue">{t(negocio.identidad ? "ayudaCompartida" : "ayuda")}</p>
        </div>
      )}
    </>
  );
}
