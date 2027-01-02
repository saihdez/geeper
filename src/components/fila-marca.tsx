"use client";
/**
 * Las piezas de «Mi negocio»: marcas, productos y estilos se ven con la misma fila (muestra, nombre, detalle y
 * botones a la derecha) y cada parte de la página con el mismo encabezado.
 */
import { useState } from "react";
import type { Negocio } from "@/lib/negocios";
import { PRESETS } from "@/lib/presets";
import { ES_WEB } from "@/lib/web";
import { archivo } from "./comun";

const MUESTRA = "h-10 w-16 shrink-0 overflow-hidden rounded-lg";

/** Sobre qué fondo se lee un logo: claro si es casi todo oscuro, oscuro si es casi todo claro. */
export function fondoPara(pixeles: ArrayLike<number>): "claro" | "oscuro" | null {
  let oscuros = 0, claros = 0, total = 0;
  for (let i = 0; i < pixeles.length; i += 4) {
    if (pixeles[i + 3]! < 128) continue;
    const luz = (0.2126 * pixeles[i]! + 0.7152 * pixeles[i + 1]! + 0.0722 * pixeles[i + 2]!) / 255;
    total++;
    if (luz < 0.3) oscuros++;
    else if (luz > 0.8) claros++;
  }
  if (!total) return null;
  if (oscuros / total > 0.5) return "claro";
  return claros / total > 0.5 ? "oscuro" : null;
}

function leerFondo(img: HTMLImageElement) {
  const lienzo = document.createElement("canvas");
  lienzo.width = 64;
  lienzo.height = 40;
  const c = lienzo.getContext("2d", { willReadFrequently: true });
  if (!c) return null;
  try {
    c.drawImage(img, 0, 0, 64, 40);
    return fondoPara(c.getImageData(0, 0, 64, 40).data);
  } catch {
    return null;
  }
}

const FONDOS = { claro: "#f5f5f7", oscuro: "#1c1c1e" };

/** El logo de una marca o, si no tiene, su inicial sobre su color. */
export function MuestraMarca({ negocio }: { negocio: Negocio }) {
  const [fondo, setFondo] = useState<"claro" | "oscuro" | null>(null);
  if (negocio.logo && !ES_WEB) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={archivo(negocio.logo)} alt="" onLoad={(e) => setFondo(leerFondo(e.currentTarget))}
        className={`${MUESTRA} bg-[rgb(var(--tinta)/.06)] object-contain p-1`} style={fondo ? { background: FONDOS[fondo] } : undefined} />
    );
  }
  return (
    <span className={`${MUESTRA} grid place-items-center font-semibold text-white [text-shadow:0_1px_2px_rgb(0_0_0/.5)]`} style={{ background: negocio.colores?.principal ?? PRESETS[negocio.preset].color }} aria-hidden="true">
      {negocio.nombre.trim().charAt(0).toUpperCase()}
    </span>
  );
}

export function MuestraColores({ colores }: { colores: string[] }) {
  return (
    <span className={`${MUESTRA} flex border border-borde`} aria-hidden="true">
      {colores.map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}
    </span>
  );
}

const TONOS = {
  acento: "bg-[#0a84ff]/15 text-enlace",
  listo: "bg-[#30d158]/15 text-verde",
  falta: "bg-[#ff9f0a]/15 text-naranja",
  neutro: "bg-[rgb(var(--tinta)/.08)] text-tenue",
};

export function Insignia({ tono, children }: { tono: keyof typeof TONOS; children: React.ReactNode }) {
  return <span className={`inline-block shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONOS[tono]}`}>{children}</span>;
}

export function FilaMarca({ muestra, nombre, insignia, detalle, children }: { muestra: React.ReactNode; nombre: string; insignia?: React.ReactNode; detalle: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {muestra}
      <div className="min-w-0 flex-1 basis-40">
        <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium"><span className="min-w-0 break-words">{nombre}</span>{insignia}</h3>
        <p className="line-clamp-2 break-words text-xs text-tenue">{detalle}</p>
      </div>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  );
}

export function EncabezadoSeccion({ titulo, texto, children }: { titulo: string; texto?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="break-words text-lg font-semibold">{titulo}</h2>
        {texto && <p className="max-w-2xl text-sm text-tenue">{texto}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
