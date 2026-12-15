"use client";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { EstadoActualizacion, ResultadoActualizar } from "@/lib/actualizar-geeper";
import { Aviso, Cargando, pedir, useSondeo } from "./comun";

const URL_ESTADO = "/api/actualizar-geeper";
/** Cada cuánto se pregunta (el servidor mira la rama remota cada 10 min). */
const CADA_MS = 5 * 60_000;

type Fase = { paso: "quieto" } | { paso: "actualizando" } | { paso: "volviendo" } | { paso: "cerrar" } | { paso: "error"; texto: string };

/** Espera a que Geeper vuelva tras reiniciarse y recarga la página. */
async function esperarYRecargar(): Promise<void> {
  await new Promise((r) => setTimeout(r, 5000));
  for (let i = 0; i < 120; i++) {
    const ok = await fetch(URL_ESTADO, { cache: "no-store" }).then((r) => r.ok, () => false);
    if (ok) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  location.reload();
}

/**
 * «Actualizar Geeper», en el menú: aparece sólo cuando llegaron cambios nuevos al repo de Geeper. Muestra
 * qué trae, lo aplica todo con un toque y recarga (o reinicia Geeper si hace falta) solo.
 */
export function BotonActualizar({ alAbrir }: { alAbrir?: () => void }) {
  const { datos } = useSondeo<EstadoActualizacion>(URL_ESTADO, CADA_MS);
  const [abierto, setAbierto] = useState(false);
  const [fase, setFase] = useState<Fase>({ paso: "quieto" });
  const dialogo = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);

  const ocupado = fase.paso === "actualizando" || fase.paso === "volviendo";
  if (!datos?.puede || (!datos.cuantas && fase.paso === "quieto")) return null;

  async function actualizar() {
    setFase({ paso: "actualizando" });
    try {
      const r = await pedir<ResultadoActualizar>(URL_ESTADO, { method: "POST" });
      if (r.fin === "cerrar") return setFase({ paso: "cerrar" });
      setFase({ paso: "volviendo" });
      if (r.fin === "reiniciando") await esperarYRecargar();
      else setTimeout(() => location.reload(), 2500);
    } catch (e) {
      setFase({ paso: "error", texto: e instanceof Error ? e.message : String(e) });
    }
  }

  const cerrar = () => !ocupado && setAbierto(false);

  return (
    <>
      <button type="button" className="panel-enlace w-full font-medium text-white" title="Hay una versión nueva de Geeper"
        onClick={() => { alAbrir?.(); setAbierto(true); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 shrink-0 fill-none stroke-current" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" />
        </svg>
        <span className="panel-nombre">Actualizar Geeper</span>
        {datos.cuantas > 0 && <span className="panel-insignia">{datos.cuantas}</span>}
      </button>
      {/* Fuera del menú: en el teléfono el menú se cierra al tocar y ocultaría la ventana. */}
      {createPortal(<dialog ref={dialogo} onClose={cerrar} onCancel={(e) => ocupado && e.preventDefault()}
        onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }} aria-labelledby={idTitulo}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-borde bg-slate-900 p-0 text-slate-100 shadow-2xl backdrop:bg-black/60">
        {abierto && (
          <div className="max-h-[85dvh] space-y-4 overflow-y-auto p-5">
            <div className="flex items-start gap-3">
              <h2 id={idTitulo} className="flex-1 text-lg font-semibold">Hay una versión nueva de Geeper</h2>
              {!ocupado && <button type="button" className="boton py-1" onClick={cerrar} aria-label="Cerrar">✕</button>}
            </div>
            {fase.paso === "quieto" || fase.paso === "error" ? (
              <>
                <p className="text-sm text-tenue">
                  {datos.cuantas === 1 ? "Llegó 1 cambio" : `Llegaron ${datos.cuantas} cambios`}. Al actualizar se trae todo y Geeper
                  queda al día solo{datos.reinicia ? ": se cierra y se vuelve a abrir en un minuto, sin perder nada" : ""}.
                </p>
                <ul className="max-h-60 space-y-1 overflow-y-auto text-sm">
                  {datos.novedades.map((n) => <li key={n.hash} className="truncate" title={n.titulo}>· {n.titulo}</li>)}
                  {datos.cuantas > datos.novedades.length && <li className="text-tenue">y {datos.cuantas - datos.novedades.length} más</li>}
                </ul>
                {fase.paso === "error" && <Aviso tipo="error">{fase.texto}</Aviso>}
                <div className="flex justify-end gap-2">
                  <button type="button" className="boton" onClick={cerrar}>Más tarde</button>
                  <button type="button" className="boton boton-primario" onClick={() => void actualizar()}>Actualizar ahora</button>
                </div>
              </>
            ) : fase.paso === "cerrar" ? (
              <Aviso tipo="ok">Listo, los cambios ya están. Cierra Geeper y vuelve a abrirlo para usarlos.</Aviso>
            ) : (
              <div role="status">
                <Cargando>{fase.paso === "actualizando" ? "Actualizando Geeper…" : "Listo. Geeper se está abriendo de nuevo…"}</Cargando>
              </div>
            )}
          </div>
        )}
      </dialog>, document.body)}
    </>
  );
}
