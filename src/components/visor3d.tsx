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

interface Pieza3d {
  isMesh?: boolean;
  material: Material3d;
  children: Pieza3d[];
  clone(hijos: boolean): Pieza3d;
  add(p: Pieza3d): void;
  remove(p: Pieza3d): void;
  traverse(f: (p: Pieza3d) => void): void;
}
interface Material3d { map: unknown; metalness: number; roughness: number; wireframe: boolean; color?: { set(c: string): void }; emissive?: { set(c: string): void }; clone(): Material3d; dispose(): void; [mapa: string]: unknown }

/**
 * Pinta el modelo de gris con sus triángulos a la vista, y devuelve cómo dejarlo como estaba. El visor no lo
 * ofrece: se llega a su escena por dentro (la versión de la librería está fijada). Si un día cambia, no hace nada.
 */
function mostrarMalla(visor: HTMLElement): () => void {
  const clave = Object.getOwnPropertySymbols(visor).find((s) => s.description === "scene");
  const escena = clave && (visor as unknown as Record<symbol, (Pieza3d & { queueRender?: () => void }) | undefined>)[clave];
  if (!escena?.traverse) return () => {};
  const piezas: Pieza3d[] = [];
  // Sólo el modelo: la sombra del piso no tiene un material con brillo.
  escena.traverse((p) => { if (p.isMesh && p.material && "roughness" in p.material) piezas.push(p); });
  const volver = piezas.map((p) => {
    const suyo = p.material;
    const gris = suyo.clone();
    Object.assign(gris, { map: null, metalnessMap: null, roughnessMap: null, emissiveMap: null, vertexColors: false, metalness: 0, roughness: 0.8, needsUpdate: true });
    gris.color?.set("#b8b8bc");
    const lineas = p.clone(false);
    lineas.material = gris.clone();
    Object.assign(lineas.material, { wireframe: true, normalMap: null, aoMap: null, needsUpdate: true });
    lineas.material.color?.set("#000000");
    p.material = gris;
    // Colgada de la pieza y sin mover: queda justo encima.
    Object.assign(lineas, { matrixAutoUpdate: false });
    (lineas as unknown as { matrix: { identity(): void } }).matrix.identity();
    p.add(lineas);
    return () => {
      p.remove(lineas);
      p.material = suyo;
      gris.dispose();
      lineas.material.dispose();
    };
  });
  escena.queueRender?.();
  return () => {
    for (const f of volver) f();
    escena.queueRender?.();
  };
}

export function Visor3d({ src, nombre, foto, vista = "objeto", malla = false, animacion, className = "aspect-square" }: { src: string; nombre: string; foto?: string; vista?: VistaModelo; /** Ver los triángulos en vez de los colores. */ malla?: boolean; /** El movimiento que hace, si el modelo trae. */ animacion?: string; className?: string }) {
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

  useEffect(() => {
    // `autoplay` sólo mira la animación al cargar: al cambiarla hay que darle play. Con «menos movimiento», queda quieta.
    if (animacion && estado === "visto" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) (ref.current as unknown as { play?: () => void } | null)?.play?.();
  }, [animacion, estado]);

  useEffect(() => {
    if (malla && estado === "visto" && ref.current) return mostrarMalla(ref.current);
  }, [malla, estado]);

  const quieto = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const camara = { ...CAMARA[vista] };
  if (quieto || animacion) delete camara["auto-rotate"];
  // Más lejos: el encuadre sale del modelo quieto, y al levantar los brazos se le cortaban las manos.
  if (animacion) Object.assign(camara, { "camera-orbit": "15deg 82deg 145%", "max-camera-orbit": "auto auto 200%" });
  return (
    <div className={`relative w-full overflow-hidden rounded-[10px] border border-borde bg-fondo ${className}`}>
      {listo && (
        <ModelViewer ref={ref} src={src} alt={nombre} camera-controls="" interaction-prompt="none" touch-action="pan-y" environment-image="neutral"
          tone-mapping="neutral" {...camara} {...(animacion ? { "animation-name": animacion, "animation-crossfade-duration": "300" } : {})} style={{ width: "100%", height: "100%", backgroundColor: "transparent" }} />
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
