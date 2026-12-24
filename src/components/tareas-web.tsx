"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { TareaWeb } from "@/servicios/webs/tareas";
import { rutaEditor, rutaPagina } from "@/servicios/shady/sites";
import { Aviso, pedir, useSondeo } from "./comun";

const actualizar = "geeper:tareas-web";
const ruta = "/api/webs/replicar";

export async function encargarWeb(url: string, datos: unknown) {
  await pedir<{ tarea: string }>(url, {
    method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(datos),
  });
  window.dispatchEvent(new Event(actualizar));
}

export function TareasWeb({ alTerminar }: { alTerminar: () => Promise<void> }) {
  const t = useTranslations("shadySites");
  const { datos, recargar, error } = useSondeo<{ tareas: TareaWeb[] }>(
    ruta + "?tareas=1", d => d?.tareas.some(x => !x.id && !x.fallo) ? 1800 : 10000,
  );
  const [fallo, setFallo] = useState("");
  const conocidas = useRef(new Set<string>());
  useEffect(() => {
    const revisar = () => { void recargar(); };
    window.addEventListener(actualizar, revisar);
    window.addEventListener("focus", revisar);
    return () => {
      window.removeEventListener(actualizar, revisar);
      window.removeEventListener("focus", revisar);
    };
  }, [recargar]);

  useEffect(() => {
    if (!datos) return;
    const listas = new Set(datos.tareas.filter(x => x.id).map(x => x.tarea));
    if ([...listas].some(id => !conocidas.current.has(id))) void alTerminar();
    conocidas.current = listas;
  }, [datos, alTerminar]);

  async function ocultar(tarea: string) {
    setFallo("");
    try {
      await pedir(ruta + "?tarea=" + encodeURIComponent(tarea), { method: "DELETE" });
      window.dispatchEvent(new Event(actualizar));
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e));
    }
  }

  if (!datos?.tareas.length && !error) return null;
  return (
    <section className="tarjeta space-y-3 p-4" aria-label={t("fondo.titulo")}>
      <h3 className="text-sm font-semibold">{t("fondo.titulo")}</h3>
      {(fallo || error) && <Aviso tipo="error">{fallo || error}</Aviso>}
      {datos?.tareas.some(x => !x.id && !x.fallo) && <p className="text-xs text-tenue">{t("fondo.ayuda")}</p>}
      {datos?.tareas.map(x => (
        <div key={x.tarea} className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="truncate text-sm font-medium">{x.nombre}</p>
            {x.fallo ? <Aviso tipo="error">{x.fallo}</Aviso> : x.id ?
              <p className="text-xs text-tenue">{t("fondo.lista")}</p> :
              <progress className="block w-full" aria-label={x.nombre} max={x.encontradas || 1}
                value={x.encontradas && x.leidas + x.omitidas < x.encontradas ? x.leidas + x.omitidas : undefined} />}
            {!!x.encontradas && <p className="text-xs text-tenue">
              {t("replicar.avance", { leidas: x.leidas, total: x.encontradas, omitidas: x.omitidas })}
            </p>}
          </div>
          {x.id && <Link className="boton boton-primario" href={x.destino === "ajustes" ? rutaPagina(x.id) : rutaEditor(x.id, x.destino === "plantillas")}>
            {t("fondo.abrir")}
          </Link>}
          {(x.id || x.fallo) && <button type="button" className="boton" onClick={() => void ocultar(x.tarea)}>{t("fondo.ocultar")}</button>}
        </div>
      ))}
    </section>
  );
}
