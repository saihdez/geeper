"use client";
/**
 * Un modelo 3D (GLB) que se gira con el dedo o el mouse. Usa `<model-viewer>` (Apache-2.0), que se carga sólo
 * cuando hay un modelo para ver: pesa bastante y las demás pantallas no lo necesitan.
 */
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type CSSProperties, type FC, type Ref } from "react";

/** `lugar`: se mira de frente, como la foto. `adentro`: una panorámica 360°, desde el centro. */
export type VistaModelo = "objeto" | "lugar" | "adentro";

/** La etiqueta propia de la librería: React la pinta tal cual, con sus atributos. */
const ModelViewer = "model-viewer" as unknown as FC<{ ref: Ref<HTMLElement>; style: CSSProperties } & Record<string, unknown>>;

const CAMARA: Record<VistaModelo, Record<string, string>> = {
  objeto: { "camera-orbit": "25deg 78deg 105%", "shadow-intensity": "0.8", "auto-rotate": "", "auto-rotate-delay": "1500" },
  lugar: { "camera-orbit": "0deg 90deg 45%", "min-camera-orbit": "-60deg 45deg auto", "max-camera-orbit": "60deg 110deg auto" },
  adentro: { "camera-target": "0m 0m 0m", "camera-orbit": "0deg 90deg 0.01m", "min-camera-orbit": "auto auto 0.01m", "max-camera-orbit": "auto auto 0.01m", "field-of-view": "70deg", "max-field-of-view": "90deg", "disable-pan": "" },
};

export function Visor3d({ src, nombre, foto, vista = "objeto", className = "aspect-square" }: { src: string; nombre: string; foto?: string; vista?: VistaModelo; className?: string }) {
  const t = useTranslations("media.modelos3d");
  const [listo, setListo] = useState(false);
  const [estado, setEstado] = useState<"cargando" | "visto" | "error">("cargando");
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    let vivo = true;
    import("@google/model-viewer").then(() => vivo && setListo(true), () => vivo && setEstado("error"));
    return () => { vivo = false; };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!listo || !el) return;
    const visto = () => setEstado("visto");
    const mal = () => setEstado("error");
    el.addEventListener("load", visto);
    el.addEventListener("error", mal);
    return () => {
      el.removeEventListener("load", visto);
      el.removeEventListener("error", mal);
    };
  }, [listo]);

  const quieto = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const camara = { ...CAMARA[vista] };
  if (quieto) delete camara["auto-rotate"];
  return (
    <div className={`relative w-full overflow-hidden rounded-[10px] border border-borde bg-fondo ${className}`}>
      {listo && (
        <ModelViewer ref={ref} src={src} alt={nombre} camera-controls="" interaction-prompt="none" touch-action="pan-y" environment-image="neutral"
          tone-mapping="neutral" {...camara} style={{ width: "100%", height: "100%", backgroundColor: "transparent" }} />
      )}
      {estado !== "visto" && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
          {foto && <img src={foto} alt="" className="absolute inset-0 size-full object-contain opacity-30" />}
          <p className="relative px-4 text-center text-sm text-tenue" role="status">{estado === "error" ? t("noSeVe") : t("cargando")}</p>
        </div>
      )}
    </div>
  );
}
