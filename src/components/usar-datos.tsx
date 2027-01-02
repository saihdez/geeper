"use client";
/** «Uso los datos de <negocio>», con casilla para no usarlos esta vez. Sin nada guardado no aparece. */
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { Brief } from "@/lib/anuncios/esquema";
import type { ParaQue } from "@/lib/memoria";
import { ES_WEB } from "@/lib/web";
import { pedir } from "./comun";

export function UsarDatos({ para, proyecto, plantilla, marca, usar, alCambiar }: { para: ParaQue; proyecto?: string; plantilla?: string; marca?: string; usar: boolean; alCambiar: (v: boolean) => void }) {
  const t = useTranslations("compartido");
  const [nombre, setNombre] = useState<string | null>(null);
  useEffect(() => {
    if (ES_WEB) return;
    let vivo = true;
    const q = new URLSearchParams({ para, ...(proyecto ? { proyecto } : {}), ...(plantilla ? { plantilla } : {}), ...(marca !== undefined ? { marca } : {}) });
    pedir<{ nombre: string | null }>(`/api/memoria/contexto?${q}`).then((d) => vivo && setNombre(d.nombre), () => vivo && setNombre(null));
    return () => {
      vivo = false;
    };
  }, [para, proyecto, plantilla, marca]);
  if (!nombre) return null;
  return (
    <label className="flex items-center gap-2 text-sm text-tenue">
      <input type="checkbox" checked={usar} onChange={(e) => alCambiar(e.target.checked)} />
      {t("usoDatos", { nombre })}
    </label>
  );
}

export interface DatosDeCampana {
  nombre: string | null;
  audiencia?: string;
  oferta?: string;
  /** Sin aprobar: las aprueba la persona. */
  afirmaciones?: Brief["afirmaciones"];
}

/** Lo del negocio de esa marca para rellenar una campaña; sin datos (o en la web), nombre null. */
export async function datosDeCampana(marca: string): Promise<DatosDeCampana> {
  if (ES_WEB || !marca.trim()) return { nombre: null };
  return pedir<DatosDeCampana>(`/api/memoria/campana?marca=${encodeURIComponent(marca)}`);
}
