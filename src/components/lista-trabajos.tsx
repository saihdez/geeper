"use client";
import { TareasWeb } from "./tareas-web";
import type { TareaLista } from "./shady-historial";
import { ES_WEB } from "@/lib/web";
import { Vacio } from "./vacio";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useEtapaSimple, useExplicarError, useNombreTipo, useTextoIntentos } from "@/i18n/textos";
import type { IntentoPrevio } from "@/lib/intentos";
import { AvanceCola } from "./avance-cola";
import { Aviso, Barra, BotonReintentar, Estado, haceCuanto, MotorApagado, postJson, segundos, useSondeo } from "./comun";
import { ofreceGrabacion } from "@/lib/demo-web";
import { CambiarLink, ofreceCambiarLink } from "./cambiar-link";
import { useModoAvanzado } from "./use-modo";
import { AvisarFallo } from "./dialogo-opinion";
import { GrupoVentanas, Secciones, usePaginado } from "./ventanas";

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
 * Cuántos minutos faltan, a ojo, según lo avanzado y lo que ya pasó (0 = menos de un minuto). Null si
 * todavía es muy pronto (o ya casi está) para decir un número que no sea inventado.
 */
export function faltaAprox(progreso: number, segundosPasados: number): number | null {
  if (!(progreso >= 0.1 && progreso < 0.97) || segundosPasados < 20) return null;
  const falta = (segundosPasados * (1 - progreso)) / progreso;
  return falta < 60 ? 0 : Math.round(falta / 60);
}

type IdGrupo = "curso" | "turno" | "pausa" | "atencion" | "terminados";

/** UX-41: lo que pasa ahora arriba; lo que necesita atención aparte; lo terminado al final. El título es «trabajos.grupos.<id>». */
export function agruparTrabajos<T extends Pick<Trabajo, "estado">>(trabajos: T[]): { id: IdGrupo; trabajos: T[] }[] {
  const de = (...estados: string[]) => trabajos.filter((t) => estados.includes(t.estado));
  return [
    { id: "curso", trabajos: de("corriendo") },
    { id: "turno", trabajos: de("pendiente") },
    { id: "pausa", trabajos: de("pausado") },
    { id: "atencion", trabajos: de("fallido", "interrumpido") },
    { id: "terminados", trabajos: trabajos.filter((t) => !["corriendo", "pendiente", "pausado", "fallido", "interrumpido"].includes(t.estado)) },
  ];
}

/** ¿La caja está (casi) al final? Si la persona subió para leer, no se la baja de golpe (UX-41). */
export function cercaDelFinal(el: Pick<HTMLElement, "scrollHeight" | "scrollTop" | "clientHeight">, margen = 40): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight < margen;
}

function Log({ id, vivo }: { id: string; vivo: boolean }) {
  const cargando = useTranslations("comun")("cargando");
  const [texto, setTexto] = useState(cargando);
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
  const t = useTranslations("trabajos");
  const { simple, detalle } = useExplicarError()(error);
  return (
    <div className="mt-2 text-sm text-red-200">
      <p>{simple}</p>
      {detalle && (
        <details className="mt-1 text-xs">
          <summary className="cursor-pointer text-tenue">{t("verDetalle")}</summary>
          <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded bg-black/60 p-2 text-red-300">{detalle}</pre>
        </details>
      )}
    </div>
  );
}

/** Un grupo de a páginas, para que no haya que bajar. */
function FilasPaginadas({ trabajos, fila }: { trabajos: Trabajo[]; fila: (t: Trabajo) => React.ReactNode }) {
  const { pagina, botones } = usePaginado(trabajos, [5, 3], "", undefined, "geeper:por-ventana:trabajos");
  return (
    <>
      <ul className="space-y-2">{pagina.map(fila)}</ul>
      {botones}
    </>
  );
}

function TareasCodigo() {
  const t = useTranslations("shady.historial");
  const { datos } = useSondeo<{ tareas: TareaLista[] }>("/api/shady/tareas", 15000);
  const abiertas = datos?.tareas.filter(x => !x.pr?.cerradoEnGithub && ["trabajando", "lista", "error"].includes(x.estado)) ?? [];
  const { pagina, botones } = usePaginado(abiertas, [6, 3]);
  if (!abiertas.length) return null;
  return <section className="tarjeta space-y-2 p-4">
    <h2 className="font-semibold">ShadyAI · {abiertas.length}</h2>
    {pagina.map(x => <Link className="flex min-h-10 items-center gap-3 text-sm" key={x.id} href={"/shady?tarea=" + encodeURIComponent(x.id)}>
      <span className="min-w-0 flex-1 truncate">{x.repo} · {x.pedido}</span>
      <span className="text-enlace">{t(`estado.${x.estado}`)}</span>
    </Link>)}
    {botones}
  </section>;
}

export function ListaTrabajos({ proyectoId }: { proyectoId?: string }) {
  const { datos, error, recargar } = useSondeo<{ trabajos: Trabajo[]; workerVivo: boolean; escritorio?: boolean; ahora: number }>(
    `/api/trabajos${proyectoId ? `?proyecto=${proyectoId}` : ""}`,
    2000,
    [proyectoId ? `trabajos:${proyectoId}` : "trabajos", "motor"],
  );
  const tr = useTranslations("trabajos");
  const nombreTipo = useNombreTipo();
  const etapaSimple = useEtapaSimple();
  const textoIntentos = useTextoIntentos();
  const [abierto, setAbierto] = useState<string | null>(null);
  const avanzado = useModoAvanzado()[0];
  const [fallo, setFallo] = useState<string | null>(null);
  const workerVivo = datos?.workerVivo;

  const grupos = agruparTrabajos(datos?.trabajos ?? []);
  // «hace 5 min» se refresca solo cada minuto, aunque la lista no cambie.
  const [ahoraCliente, setAhoraCliente] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setAhoraCliente(Date.now()), 60_000);
    return () => clearInterval(i);
  }, []);

  function fila(t: Trabajo) {
    const vivo = t.estado === "corriendo" || t.estado === "pendiente";

    function accionesTrabajo() {
      return (
        <span className="ml-auto flex flex-wrap justify-end gap-2 max-sm:[&_.boton]:px-2! max-sm:[&_.boton]:text-xs!">
          {["fallido", "interrumpido", "cancelado"].includes(t.estado) && (
            <BotonReintentar usaGpu={t.usaGpu} onClick={() => void accion(t.id, "relanzar")} />
          )}
          {/* UX-17: si el link de la página web no abría, se corrige sin escribir todo otra vez. */}
          {ofreceCambiarLink(t) && <CambiarLink trabajoId={t.id} />}
          {/* Si la página bloquea al grabador o le sale en blanco, la persona puede subir su propia grabación. */}
          {ofreceCambiarLink(t) && ofreceGrabacion(t.error) && <CambiarLink trabajoId={t.id} grabacion />}
          {/* Pausar: deja de usar la tarjeta (o el motor) sin perder el trabajo; «Reanudar» lo devuelve a la cola. */}
          {vivo && (
            <button type="button" className="boton" title={t.estado === "corriendo" ? tr("pausarCorriendo") : tr("pausarPendiente")}
              onClick={() => void accion(t.id, "pausar")}>{tr("pausar")}</button>
          )}
          {t.estado === "pausado" && <BotonReintentar usaGpu={t.usaGpu} texto={tr("reanudar")} className="boton boton-primario" onClick={() => void accion(t.id, "reanudar")} />}
          {(vivo || t.estado === "pausado") && <button type="button" className="boton boton-peligro" onClick={() => void accion(t.id, "cancelar")}>{tr(t.estado === "corriendo" ? "detener" : "quitarDeFila")}</button>}
          {/* Un «interrumpido» (lo cortó un reinicio) se cierra sin relanzarlo: queda cancelado. */}
          {t.estado === "interrumpido" && <button type="button" className="boton" title={tr("cerrarAyuda")} onClick={() => void accion(t.id, "cancelar")}>{tr("cerrar")}</button>}
          {avanzado && (
            <button type="button" className="boton" aria-expanded={abierto === t.id} onClick={() => setAbierto(abierto === t.id ? null : t.id)}>
              {abierto === t.id ? tr("ocultarRegistro") : tr("verRegistro")}
            </button>
          )}
          {(t.estado === "fallido" || t.estado === "interrumpido") && <AvisarFallo trabajoId={t.id} />}
        </span>
      );
    }

    return (
      <li key={t.id} className="tarjeta p-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Estado valor={t.estado} />
          <span className="font-medium">{nombreTipo(t.tipo)}</span>
          {!proyectoId && t.proyecto && (
            <Link href={`/proyectos/${t.proyectoId}`} className="min-w-0 truncate text-sm text-acento hover:underline" title={t.proyecto.nombre}>{t.proyecto.nombre}</Link>
          )}
          <span className="text-xs text-tenue">{cuando(t, ahoraCliente)}{t.iniciado ? ` · ${duracion(t, datos?.ahora || ahoraCliente)}` : ""}</span>
          {accionesTrabajo()}
        </div>
        {t.estado === "corriendo" && (
          <div className="mt-2 space-y-1">
            <p className="text-xs text-sky-200">
              {etapaSimple(t.etapa, t.estado)}
              {t.iniciado && (() => {
                const n = faltaAprox(t.progreso, ((datos?.ahora || ahoraCliente) - new Date(t.iniciado).getTime()) / 1000);
                return n !== null && <span className="text-tenue"> · {tr("falta", { n })}</span>;
              })()}
            </p>
            <Barra valor={t.progreso} etiqueta={tr("avance", { tipo: nombreTipo(t.tipo) })} />
          </div>
        )}
        {t.estado === "pausado" && (
          <p className="mt-1 text-xs text-tenue">
            {t.tipo === "escenas.animar" ? tr("pausaAnimar") : tr("pausa")}
          </p>
        )}
        {textoIntentos(t.anteriores) && <p className="mt-1 text-xs text-tenue">{textoIntentos(t.anteriores)}</p>}
        {t.error && <ErrorTrabajo error={t.error} />}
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

  // Lo de ahora va junto, con lo que está en marcha arriba: así no hay que buscarlo entre pestañas.
  const de = (id: IdGrupo) => grupos.find((g) => g.id === id)!.trabajos;
  const conTrabajos = [
    { id: "ahora" as const, trabajos: [...de("curso"), ...de("pausa"), ...de("turno")] },
    { id: "atencion" as const, trabajos: de("atencion") },
    { id: "terminados" as const, trabajos: de("terminados") },
  ].filter((g) => g.trabajos.length);
  const items = conTrabajos.map((g) => {
    const titulo = <>{tr(`grupos.${g.id}`)} <span className="font-normal text-tenue">({g.trabajos.length})</span></>;
    return { id: g.id, titulo, contenido: (
      <>
        {/* Con un solo grupo no hay pestañas: el título dice cuál es. */}
        {conTrabajos.length === 1 && <h3 className="font-medium">{titulo}</h3>}
        <FilasPaginadas trabajos={g.trabajos} fila={fila} />
      </>
    ) };
  });

  return (
    <div className="space-y-3">
      {!proyectoId && <><TareasWeb />{!ES_WEB && <TareasCodigo />}</>}
      {datos && <AvanceCola trabajos={datos.trabajos} />}
      {datos && !workerVivo && <MotorApagado escritorio={datos.escritorio} />}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {datos?.trabajos.length === 0 && <Vacio dibujo="slow" texto={tr("vacio")} accion={{ texto: tr("vacioAccion"), href: "/nuevo" }} ejemplo={tr("vacioEjemplo")} />}
      {datos && !!items.length && (proyectoId
        // Dentro del editor la dirección es del video: las pestañas no la tocan.
        ? <GrupoVentanas grupo={`trabajos-${proyectoId}`} etiqueta={tr("secciones")} arriba items={items} />
        : <Secciones grupo="trabajos" etiqueta={tr("secciones")} items={items} />)}
    </div>
  );
}