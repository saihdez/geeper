"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { ANIMOS } from "@/lib/animos-musica";
import { tonoDe, type Cancion } from "@/lib/musica";
import { ruta } from "@/lib/web";
import { cambiarMusica, urlCancion, useReproductor } from "./reproductor";

const TRAZOS = {
  tocar: <path d="M8 5.1v13.8a.9.9 0 0 0 1.4.75l10.2-6.9a.9.9 0 0 0 0-1.5L9.400 4.350A.9.9 0 0 0 8 5.100z" fill="currentColor" stroke="none" />,
  pausa: <><rect x="6.500" y="4.500" width="4" height="15" rx="1.2" fill="currentColor" stroke="none" /><rect x="13.500" y="4.500" width="4" height="15" rx="1.2" fill="currentColor" stroke="none" /></>,
  siguiente: <><path d="M5 5.500v13l10-6.500z" fill="currentColor" /><path d="M18.500 5.500v13" /></>,
  anterior: <><path d="M19 5.500v13L9 12z" fill="currentColor" /><path d="M5.500 5.500v13" /></>,
  aleatorio: <path d="M3 7h3.500c5 0 6 10 11 10H21M3 17h3.500c1.600 0 2.800-1 3.800-2.400M13.700 9.400C14.700 8 15.900 7 17.500 7H21M18 4l3 3-3 3M18 14l3 3-3 3" />,
  repetir: <path d="M17 2.500 20.500 6 17 9.500M3.500 11V9a3 3 0 0 1 3-3h14M7 21.500 3.500 18 7 14.500M20.500 13v2a3 3 0 0 1-3 3h-14" />,
  repetirUna: <><path d="M17 2.500 20.500 6 17 9.500M3.500 11V9a3 3 0 0 1 3-3h14M7 21.500 3.500 18 7 14.500M20.500 13v2a3 3 0 0 1-3 3h-14" /><path d="m10.800 10.700 1.700-1v4.800" /></>,
  corazon: <path d="M12 20.300 4.300 12.600a4.900 4.900 0 0 1 6.900-6.900l.8.800.8-.800a4.900 4.900 0 0 1 6.900 6.900z" />,
  volumen: <path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.700 7.700 0 0 1 0 11" />,
  mudo: <path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5" />,
  letra: <path d="M5 6h14M5 10.500h9M5 15h12M5 19.500h6" />,
  cola: <><path d="M4 6h16M4 11h16M4 16h8" /><path d="M15.500 14.500v6l5-3z" fill="currentColor" /></>,
  sonido: <path d="M6 4v9M6 17v3M12 4v3M12 11v9M18 4v9M18 17v3M3.500 15h5M9.500 9h5M15.500 15h5" />,
  abrir: <path d="M6 14.500 12 8.500l6 6" />,
  cerrar: <path d="M6 6l12 12M18 6 6 18" />,
  bajar: <path d="m6 9.500 6 6 6-6" />,
  mas: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
  nota: <><path d="M9 18V5.500l11-2V16" /><circle cx="6.500" cy="18" r="2.500" /><circle cx="17.500" cy="16" r="2.500" /></>,
};
export const IconoMusica = ({ que, className = "size-5" }: { que: keyof typeof TRAZOS; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{TRAZOS[que]}</svg>
);

/** Un color por ánimo, para que las que vienen con Geeper se reconozcan de lejos. */
const TONO_ANIMO: Record<string, number> = { upbeat: 42, calm: 190, lofi: 265, cinematic: 222, dramatic: 352, corporate: 208, playful: 318, romantic: 338 };
type DePortada = Pick<Cancion, "id" | "titulo" | "album" | "animo" | "portada">;
export const tonoCancion = (c: DePortada) => (c.animo && c.animo in TONO_ANIMO ? TONO_ANIMO[c.animo]! : tonoDe(c.album || c.titulo));
export const tonoAnimo = (a: string) => TONO_ANIMO[a] ?? tonoDe(a);

/** La portada de la canción o, si no trae, una dibujada con su color. El tamaño lo da `className`. */
export function Portada({ c, tono, className = "" }: { c?: DePortada; tono?: number; className?: string }) {
  const [rota, setRota] = useState<string | null>(null);
  const h = tono ?? (c ? tonoCancion(c) : 230);
  const giro = c ? tonoDe(c.titulo) : h;
  return (
    <span aria-hidden="true" className={`portada-musica ${className}`} style={{ "--tono": h, "--giro": `${giro}deg` } as React.CSSProperties}>
      <IconoMusica que="nota" className="size-[38%] max-w-20 opacity-80" />
      {/* eslint-disable-next-line @next/next/no-img-element -- viene del archivo de la canción, ya en chico */}
      {c?.portada && rota !== c.id && <img src={ruta(urlCancion(c.id, "portada"))} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" onError={() => setRota(c.id)} />}
    </span>
  );
}

const tonos = new Map<string, number>();
/** El tono de color que domina en la portada de la canción (0-359). */
export function useTono(c: DePortada | null): number {
  const [, repintar] = useState(0);
  useEffect(() => {
    if (!c?.portada || tonos.has(c.id)) return;
    const img = new Image();
    img.onload = () => {
      const l = document.createElement("canvas");
      l.width = l.height = 16;
      const x = l.getContext("2d", { willReadFrequently: true });
      if (!x) return;
      x.drawImage(img, 0, 0, 16, 16);
      tonos.set(c.id, tonoDePixeles(x.getImageData(0, 0, 16, 16).data) ?? tonoCancion(c));
      repintar((n) => n + 1);
    };
    img.src = ruta(urlCancion(c.id, "portada"));
  }, [c]);
  return c ? (tonos.get(c.id) ?? tonoCancion(c)) : 230;
}

/** El tono que más pesa, contando más los colores vivos; null si la imagen es gris (función pura). */
export function tonoDePixeles(d: ArrayLike<number>): number | null {
  const cubos = new Array<number>(24).fill(0);
  for (let i = 0; i + 2 < d.length; i += 4) {
    const [r, g, b] = [d[i]! / 255, d[i + 1]! / 255, d[i + 2]! / 255];
    const max = Math.max(r, g, b), dif = max - Math.min(r, g, b);
    if (dif < 0.08) continue;
    const h = max === r ? ((g - b) / dif + 6) % 6 : max === g ? (b - r) / dif + 2 : (r - g) / dif + 4;
    cubos[Math.floor(h * 4) % 24]! += dif;
  }
  const mayor = Math.max(...cubos);
  return mayor > 0 ? cubos.indexOf(mayor) * 15 + 7 : null;
}

/** «Ana · Mi disco», el ánimo, o de dónde salió. */
export function useSubtitulo() {
  const t = useTranslations("musica");
  const nombreAnimo = useNombreAnimo();
  return (c: Cancion) => (c.origen === "ia" ? t("creadaConIa") : c.origen === "libre" ? nombreAnimo(c.animo ?? "") : [c.artista, c.album].filter(Boolean).join(" · "));
}
export function useNombreAnimo() {
  const t = useTranslations("musica.animos");
  return (a: string) => (a in ANIMOS ? t(a as "calm") : a);
}

export function BotonFavorita({ c, className = "" }: { c: Cancion; className?: string }) {
  const t = useTranslations("musica");
  const { datos } = useReproductor();
  const si = !!datos?.favoritas.includes(c.id);
  return (
    <button type="button" className={`boton-redondo corazon-musica ${className}`} aria-pressed={si} disabled={!datos} aria-label={t(si ? "quitarFavorita" : "ponerFavorita", { titulo: c.titulo })}
      onClick={() => void cambiarMusica({ tipo: "favorita", cancion: c.id, si: !si }).catch(() => undefined)}>
      <IconoMusica que="corazon" className={`size-[1.15rem] ${si ? "fill-current" : ""}`} />
    </button>
  );
}
