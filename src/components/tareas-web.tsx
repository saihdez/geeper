"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { TareaWeb } from "@/servicios/webs/tareas";
import { rutaEditor, rutaPagina } from "@/servicios/shady/sites";
import { Aviso, pedir, useSondeo } from "./comun";

const actualizar = "geeper:tareas-web";
const ruta = "/api/webs/replicar";

const solicitudes = new Map<string, Promise<void>>();

export function encargarWeb(url: string, datos: unknown) {
  const body = JSON.stringify(datos);
  const clave = url + "\n" + body;
  const activa = solicitudes.get(clave);
  if (activa) return activa;
  const solicitud = pedir<{ tarea: string }>(url, {
    method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body,
  }).then(() => { window.dispatchEvent(new Event(actualizar)); })
    .finally(() => solicitudes.delete(clave));
  solicitudes.set(clave, solicitud);
  return solicitud;
}

/** Cómo va: el fallo, que ya está lista o la barra de avance. */
function EstadoTarea({ x }: { x: TareaWeb }) {
  const t = useTranslations("shadySites");
  if (x.fallo) return <Aviso tipo="error">{x.interrumpida ? t("interrumpida") : x.fallo}</Aviso>;
  if (x.id) return <p className="text-xs text-tenue">{t("fondo.lista")}</p>;
  const hechas = x.leidas + x.omitidas;
  return (
    <progress className="block w-full" aria-label={x.nombre} max={x.etapa ? 3 : x.encontradas || 1}
      value={x.etapa ? { analizar: 0, redactar: 1, montar: 2 }[x.etapa] : x.encontradas && hechas < x.encontradas ? hechas : undefined} />
  );
}

function FilaTarea({ x, conRevisar, ocultar }: { x: TareaWeb; conRevisar: boolean; ocultar: () => void }) {
  const t = useTranslations("shadySites");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-0 flex-[1_1_12rem] space-y-1">
        <p className="truncate text-sm font-medium">{x.nombre}{x.marca && <span className="text-xs text-tenue"> · {x.marca}</span>}</p>
        <EstadoTarea x={x} />
        {!x.fallo && !x.id && x.etapa && <p className="text-xs text-tenue" role="status">{t(`repo.${x.etapa}`)}</p>}
        {x.id && x.resumen && <details className="text-xs text-tenue">
          <summary className="cursor-pointer">{t(x.resumen.ia ? "repo.fuentes" : "repo.respaldo")} · {x.resumen.repo}</summary>
          <p className="font-mono">{x.resumen.commit}</p>
          {x.resumen.fuentes.map(f => <p key={f} className="break-all">{f}</p>)}
        </details>}
        {!!x.encontradas && <p className="text-xs text-tenue">
          {t("replicar.avance", { leidas: x.leidas, total: x.encontradas, omitidas: x.omitidas })}
        </p>}
      </div>
      {x.fallo && conRevisar && <Link className="boton" href="/webs">{t("revisarWebs")}</Link>}
      {x.id && <Link className="boton boton-primario" href={x.destino === "ajustes" ? rutaPagina(x.id) : rutaEditor(x.id, x.destino === "plantillas")}>
        {t("fondo.abrir")}
      </Link>}
      {(x.id || x.fallo) && <button type="button" className="boton" onClick={ocultar}>{t("fondo.ocultar")}</button>}
    </div>
  );
}

export function TareasWeb({ alTerminar }: { alTerminar?: () => Promise<void> }) {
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
    if ([...listas].some(id => !conocidas.current.has(id))) void alTerminar?.();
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
      {datos?.tareas.map(x => <FilaTarea key={x.tarea} x={x} conRevisar={!alTerminar} ocultar={() => void ocultar(x.tarea)} />)}
    </section>
  );
}
