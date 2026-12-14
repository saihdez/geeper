"use client";
import { archivo, useSondeo } from "./comun";
import type { DatosEstudio } from "./voces-estudio";

export interface VozNuevo { motor: "voxcpm" | "wan2gp"; voz: string }

interface Voces { instalada: boolean; guardadas: { id: string; nombre: string }[]; estudio?: DatosEstudio }

/**
 * La voz de un video nuevo: la del estilo del canal (rápida, la de siempre), una voz de estudio o una de tu
 * biblioteca dicha por el modelo que prefieras. Las que no son del estilo dicen el guion completo después
 * de crearlo (usan la tarjeta de video).
 */
export function SelectorVozNuevo({ idioma, valor, alCambiar, etiqueta = "Voz del video" }: { idioma: string; valor: VozNuevo | null; alCambiar: (v: VozNuevo | null) => void; etiqueta?: string }) {
  const { datos } = useSondeo<Voces>(`/api/voces?idioma=${encodeURIComponent(idioma)}`, 120_000);
  if (!datos) return null;
  const opciones: { id: string; nombre: string; v: VozNuevo; muestra?: string | null }[] = [
    ...(datos.estudio?.listo ? datos.estudio.voces.map((x) => ({ id: `wan2gp|${x.voz}`, nombre: `${x.nombre} · voz de estudio (${x.detalle.toLowerCase()})`, v: { motor: "wan2gp" as const, voz: x.voz }, muestra: x.muestra })) : []),
    ...datos.guardadas.flatMap((g) => [
      ...(datos.instalada ? [{ id: `voxcpm|${g.id}`, nombre: `${g.nombre} · tu voz`, v: { motor: "voxcpm" as const, voz: g.id } }] : []),
      ...(datos.estudio?.listo ? datos.estudio.clonadores.map((c) => ({ id: `wan2gp|${c.motor}:${g.id}`, nombre: `${g.nombre} · tu voz, ${c.detalle}`, v: { motor: "wan2gp" as const, voz: `${c.motor}:${g.id}` } })) : []),
    ]),
  ];
  if (!opciones.length) return null;
  const actual = valor ? `${valor.motor}|${valor.voz}` : "";
  const elegida = opciones.find((o) => o.id === actual);
  return (
    <div className="space-y-1 text-xs">
      <label className="flex flex-wrap items-center gap-2">
        <span className="opacity-70">{etiqueta}</span>
        <select className="campo w-auto max-w-full" value={elegida ? actual : ""} onChange={(e) => alCambiar(opciones.find((o) => o.id === e.target.value)?.v ?? null)}>
          <option value="">La del estilo del canal (rápida)</option>
          {opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
        </select>
      </label>
      {elegida?.muestra && <audio controls preload="none" src={archivo(elegida.muestra)} className="h-8 w-full max-w-sm" />}
      {elegida && <p className="text-tenue">Dice el guion completo después de crear el video: suma unos minutos y usa la tarjeta de video.{elegida.muestra === null ? " Para escucharla antes, crea su muestra en el editor de cualquier video, en «Voz del video»." : ""}</p>}
    </div>
  );
}
