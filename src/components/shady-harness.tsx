"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { OpcionesHarness } from "@/servicios/harness-config";
import { pedir, postJson } from "./comun";

const api = "/api/shady/harness";
type Estado = { pendiente?: boolean; disponible: boolean; opciones: OpcionesHarness };

export function PanelHarness() {
  const t = useTranslations("shady.harness");
  const [datos, ver] = useState<Estado>();
  const [error, fallo] = useState(false);
  const [guardando, guardar] = useState(false);
  const [intento, reintentar] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    void pedir<Estado>(api, { signal: ac.signal }).then(d => {
      if (!ac.signal.aborted) ver(d);
    }, () => { if (!ac.signal.aborted) fallo(true); });
    return () => ac.abort();
  }, [intento]);
  useEffect(() => {
    if (!datos?.pendiente || guardando || error) return;
    const ac = new AbortController();
    const timer = setTimeout(() => {
      void pedir<Estado>(api, { signal: ac.signal }).then(d => {
        if (!ac.signal.aborted) ver(d);
      }, () => { if (!ac.signal.aborted) fallo(true); });
    }, 30000);
    return () => { clearTimeout(timer); ac.abort(); };
  }, [datos, guardando, error]);
  async function cambiar(id: keyof OpcionesHarness) {
    if (!datos || guardando) return;
    guardar(true);
    fallo(false);
    const opciones = { ...datos.opciones, [id]: !datos.opciones[id] };
    ver({ ...datos, opciones });
    try { ver(await postJson<Estado>(api, opciones)); }
    catch { ver(datos); fallo(true); }
    finally { guardar(false); }
  }
  const activo = datos && Object.entries(datos.opciones).some(([k, v]) => v && k !== "revisar");
  return <details className="tarjeta p-4">
    <summary className="cursor-pointer text-sm font-medium">DeepSeek Harness
      <span className="ml-3 text-xs text-tenue">{t(!datos ? error ? "fallo" : "consultando" : datos.pendiente ? "esperando" : !datos.disponible ? "falta" : activo ? "activo" : "pausado")}</span>
    </summary>
    <p className="my-3 text-sm text-tenue">{t("detalle")}</p>
    {datos?.pendiente && <p className="mb-3 text-sm" role="status">{t("pendiente")}</p>}
    {datos && <div className="grid gap-2 sm:grid-cols-2">
      {(Object.keys(datos.opciones) as (keyof OpcionesHarness)[]).map(k => <label key={k} className="flex items-start gap-3 rounded-lg border border-borde p-3 text-sm">
        <input type="checkbox" className="mt-1 accent-cyan-400" checked={datos.opciones[k]}
          disabled={guardando || !datos.disponible || (k === "revisar" && !datos.opciones.analisis)} onChange={() => void cambiar(k)} />
        <span>{t(k)}<span className="block text-xs text-tenue">{t(`${k}Detalle`)}</span></span>
      </label>)}
    </div>}
    {error && <p role="alert" className="mt-2 text-sm">{t("fallo")}</p>}
    {(error || datos?.pendiente || !datos?.disponible) && <button type="button" className="pastilla-sutil mt-2" disabled={guardando} onClick={() => { ver(undefined); fallo(false); reintentar(n => n + 1); }}>{t("reintentar")}</button>}
  </details>;
}
