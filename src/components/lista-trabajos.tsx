"use client";
import { Vacio } from "./vacio";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { textoIntentos, type IntentoPrevio } from "@/lib/intentos";
import { etapaSimple, explicarError, nombreTipo } from "@/lib/textos";
import { Aviso, Barra, BotonReintentar, Estado, haceCuanto, MotorApagado, postJson, segundos, useSondeo } from "./comun";
import { ofreceGrabacion } from "@/lib/demo-web";
import { CambiarLink, ofreceCambiarLink } from "./cambiar-link";
import { useModoAvanzado } from "./use-modo";
import { AvisarFallo } from "./dialogo-opinion";

interface Trabajo {
  id: string;
  tipo: string;
  motor: string;
  estado: string;
  etapa: string;
  progreso: number;
  error: string | null;
  intentos: number;
  /** UX-41: los intentos anteriores que terminaron mal (los guarda «Volver a intentar»). */
  anteriores?: IntentoPrevio[] | null;
  usaGpu: boolean;
  creado: string;
  iniciado: string | null;
  terminado: string | null;
  proyecto: { nombre: string; slug: string } | null;
  proyectoId: string | null;
}

function duracion(t: Trabajo, ahora: number) {
  if (!t.iniciado) return "";
  const fin = t.terminado ? new Date(t.terminado).getTime() : ahora;
  return segundos(Math.max(0, (fin - new Date(t.iniciado).getTime()) / 1000));
}

/** Cuándo se pidió, para encontrar lo de hoy sin leer todo (UX-41). */
function cuando(t: Trabajo, ahora: number) {
  return haceCuanto(t.creado, ahora);
}

/**
 * Cuánto falta, a ojo, según lo avanzado y lo que ya pasó. Null si todavía es muy pronto (o ya casi está)
 * para decir un número que no sea inventado.
 */
export function faltaAprox(progreso: number, segundosPasados: number): string | null {
  if (!(progreso >= 0.1 && progreso < 0.97) || segundosPasados < 20) return null;
  const falta = (segundosPasados * (1 - progreso)) / progreso;
  if (falta < 60) return "Falta menos de un minuto";
  const min = Math.round(falta / 60);
  return min === 1 ? "Falta cerca de 1 minuto" : `Faltan unos ${min} minutos`;
}

/** Terminados que se muestran antes de «Ver más». */
export const MAX_TERMINADOS = 20;

type Grupo = { id: "curso" | "turno" | "pausa" | "atencion" | "terminados"; titulo: string; trabajos: Trabajo[] };

/** UX-41: lo que pasa ahora arriba; lo que necesita atención aparte; lo terminado al final. */
export function agruparTrabajos<T extends Pick<Trabajo, "estado">>(trabajos: T[]): { id: Grupo["id"]; titulo: string; trabajos: T[] }[] {
  const de = (...estados: string[]) => trabajos.filter((t) => estados.includes(t.estado));
  return [
    { id: "curso", titulo: "En curso", trabajos: de("corriendo") },
    { id: "turno", titulo: "Esperando su turno", trabajos: de("pendiente") },
    { id: "pausa", titulo: "En pausa", trabajos: de("pausado") },
    { id: "atencion", titulo: "Necesitan atención", trabajos: de("fallido", "interrumpido") },
    { id: "terminados", titulo: "Terminados", trabajos: trabajos.filter((t) => !["corriendo", "pendiente", "pausado", "fallido", "interrumpido"].includes(t.estado)) },
  ];
}

/** ¿La caja está (casi) al final? Si la persona subió para leer, no se la baja de golpe (UX-41). */
export function cercaDelFinal(el: Pick<HTMLElement, "scrollHeight" | "scrollTop" | "clientHeight">, margen = 40): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight < margen;
}

function Log({ id, vivo }: { id: string; vivo: boolean }) {
  const [texto, setTexto] = useState("Cargando…");
  const caja = useRef<HTMLPreElement>(null);
  // Se abre por el final (lo último que pasó) y lo sigue mientras la persona no suba a leer (UX-41).
  // Se mide al desplazarse, antes de que llegue texto nuevo: después la caja ya creció.
  const pegado = useRef(true);
  useEffect(() => {
    const el = caja.current;
    if (el && pegado.current) el.scrollTop = el.scrollHeight;
  }, [texto]);
  useEffect(() => {
    let activo = true;
    const cargar = () =>
      fetch(`/api/trabajos/${id}/log?lineas=300`).then((r) => r.text()).then((t) => activo && setTexto(t)).catch(() => undefined);
    void cargar();
    const i = vivo ? setInterval(cargar, 2000) : undefined;
    return () => {
      activo = false;
      if (i) clearInterval(i);
    };
  }, [id, vivo]);
  return <pre ref={caja} onScroll={(e) => { pegado.current = cercaDelFinal(e.currentTarget); }} className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-all rounded bg-black/60 p-3 text-xs leading-relaxed text-slate-300">{texto}</pre>;
}

/** UX-14: el error en palabras simples; el texto tal cual, plegado, para quien dé soporte. */
export function ErrorTrabajo({ error }: { error: string }) {
  const { simple, detalle } = explicarError(error);
  return (
    <div className="mt-2 text-sm text-red-200">
      <p>{simple}</p>
      {detalle && (
        <details className="mt-1 text-xs">
          <summary className="cursor-pointer text-tenue">Ver detalle técnico</summary>
          <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded bg-black/60 p-2 text-red-300">{detalle}</pre>
        </details>
      )}
    </div>
  );
}

export function ListaTrabajos({ proyectoId }: { proyectoId?: string }) {
  const { datos, error, recargar } = useSondeo<{ trabajos: Trabajo[]; workerVivo: boolean; escritorio?: boolean; ahora: number }>(
    `/api/trabajos${proyectoId ? `?proyecto=${proyectoId}` : ""}`,
    2000,
    [proyectoId ? `trabajos:${proyectoId}` : "trabajos", "motor"],
  );
  const [abierto, setAbierto] = useState<string | null>(null);
  const avanzado = useModoAvanzado()[0];
  const [fallo, setFallo] = useState<string | null>(null);
  const workerVivo = datos?.workerVivo;

  const [verTodos, setVerTodos] = useState(false);
  const grupos = agruparTrabajos(datos?.trabajos ?? []);
  // «hace 5 min» se refresca solo cada minuto, aunque la lista no cambie.
  const [ahoraCliente, setAhoraCliente] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setAhoraCliente(Date.now()), 60_000);
    return () => clearInterval(i);
  }, []);

  function fila(t: Trabajo) {
    const vivo = t.estado === "corriendo" || t.estado === "pendiente";
    return (
      <li key={t.id} className="tarjeta p-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Estado valor={t.estado} />
          <span className="font-medium">{nombreTipo(t.tipo)}</span>
          {!proyectoId && t.proyecto && (
            <Link href={`/proyectos/${t.proyectoId}`} className="min-w-0 truncate text-sm text-acento hover:underline" title={t.proyecto.nombre}>{t.proyecto.nombre}</Link>
          )}
          <span className="text-xs text-tenue">{cuando(t, ahoraCliente)}{t.iniciado ? ` · ${duracion(t, datos?.ahora || ahoraCliente)}` : ""}</span>
          <span className="ml-auto flex gap-2">
            {["fallido", "interrumpido", "cancelado"].includes(t.estado) && (
              <BotonReintentar usaGpu={t.usaGpu} onClick={() => void accion(t.id, "relanzar")} />
            )}
            {/* UX-17: si el link de la página web no abría, se corrige sin escribir todo otra vez. */}
            {ofreceCambiarLink(t) && <CambiarLink trabajoId={t.id} />}
            {/* Si la página bloquea al grabador o le sale en blanco, la persona puede subir su propia grabación. */}
            {ofreceCambiarLink(t) && ofreceGrabacion(t.error) && <CambiarLink trabajoId={t.id} grabacion />}
            {/* Pausar: deja de usar la tarjeta (o el motor) sin perder el trabajo; «Reanudar» lo devuelve a la cola. */}
            {vivo && (
              <button type="button" className="boton" title={t.estado === "corriendo" ? "Se detiene ahora; al reanudar sigue desde donde se pueda" : "No empieza hasta que lo reanudes"}
                onClick={() => void accion(t.id, "pausar")}>Pausar</button>
            )}
            {t.estado === "pausado" && <BotonReintentar usaGpu={t.usaGpu} texto="Reanudar" className="boton boton-primario" onClick={() => void accion(t.id, "reanudar")} />}
            {(vivo || t.estado === "pausado") && <button type="button" className="boton boton-peligro" onClick={() => void accion(t.id, "cancelar")}>Cancelar</button>}
            {/* Un «interrumpido» (lo cortó un reinicio) se cierra sin relanzarlo: queda cancelado. */}
            {t.estado === "interrumpido" && <button type="button" className="boton" title="No lo vuelve a intentar: queda cerrado" onClick={() => void accion(t.id, "cancelar")}>Cerrar</button>}
            {avanzado && (
              <button type="button" className="boton" aria-expanded={abierto === t.id} onClick={() => setAbierto(abierto === t.id ? null : t.id)}>
                {abierto === t.id ? "Ocultar el registro" : "Ver el registro"}
              </button>
            )}
          </span>
        </div>
        {t.estado === "corriendo" && (
          <div className="mt-2 space-y-1">
            <p className="text-xs text-sky-200">
              {etapaSimple(t.etapa, t.estado)}
              {t.iniciado && faltaAprox(t.progreso, ((datos?.ahora || ahoraCliente) - new Date(t.iniciado).getTime()) / 1000) && (
                <span className="text-tenue"> · {faltaAprox(t.progreso, ((datos?.ahora || ahoraCliente) - new Date(t.iniciado).getTime()) / 1000)}</span>
              )}
            </p>
            <Barra valor={t.progreso} etiqueta={`Avance: ${nombreTipo(t.tipo)}`} />
          </div>
        )}
        {t.estado === "pausado" && (
          <p className="mt-1 text-xs text-tenue">
            {t.tipo === "escenas.animar" ? "En pausa. Al reanudar sigue con las escenas que faltan, desde el último cuadro dibujado." : "En pausa: no empieza hasta que lo reanudes. Lo que venga después espera a que termine."}
          </p>
        )}
        {textoIntentos(t.anteriores) && <p className="mt-1 text-xs text-tenue">{textoIntentos(t.anteriores)}</p>}
        {t.error && <ErrorTrabajo error={t.error} />}
        {(t.estado === "fallido" || t.estado === "interrumpido") && <div className="mt-2"><AvisarFallo trabajoId={t.id} className="boton py-1 text-xs" /></div>}
        {avanzado && abierto === t.id && <Log id={t.id} vivo={vivo} />}
      </li>
    );
  }

  async function accion(id: string, a: "relanzar" | "cancelar" | "pausar" | "reanudar") {
    setFallo(null);
    try {
      await postJson(`/api/trabajos/${id}`, { accion: a });
      await recargar();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="space-y-3">
      {datos && !workerVivo && <MotorApagado escritorio={datos.escritorio} />}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {datos?.trabajos.length === 0 && <Vacio texto="Todavía no hay nada: aquí verás cada cosa que Geeper haga por ti." accion={{ texto: "Crear un video", href: "/nuevo" }} ejemplo="Al crear un video aparece «Armando tu video» con una barra que avanza, y al terminar queda en «Terminados» con un botón para verlo." />}
      {datos && grupos.map((g) => {
        if (!g.trabajos.length) return null;
        const lista = g.id === "terminados" && !verTodos ? g.trabajos.slice(0, MAX_TERMINADOS) : g.trabajos;
        const filas = <ul className="space-y-2">{lista.map(fila)}</ul>;
        const titulo = <>{g.titulo} <span className="font-normal text-tenue">({g.trabajos.length})</span></>;
        return g.id === "terminados" ? (
          <details key={g.id} className="space-y-2">
            <summary className="cursor-pointer font-medium">{titulo}</summary>
            <div className="mt-2 space-y-2">
              {filas}
              {g.trabajos.length > MAX_TERMINADOS && !verTodos && (
                <button type="button" className="boton" onClick={() => setVerTodos(true)}>Ver más ({g.trabajos.length - MAX_TERMINADOS})</button>
              )}
            </div>
          </details>
        ) : (
          <section key={g.id} className="space-y-2" aria-label={g.titulo}>
            <h3 className="font-medium">{titulo}</h3>
            {filas}
          </section>
        );
      })}
    </div>
  );
}