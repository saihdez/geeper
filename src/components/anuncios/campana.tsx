"use client";
import { useModoAvanzado } from "../use-modo";
import { PASOS_CAMPANA, pasoDe, type Pestana } from "@/lib/anuncios/pasos";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ESTADOS_CAMPANA, type DatosCampana } from "@/lib/anuncios/esquema";
import type { Revision } from "@/lib/anuncios/revision";
import type { Paso } from "@/lib/anuncios/siguiente";
import { Aviso, CIRCULO_PASO, CLASE_PASO, pedir, postJson } from "../comun";
import { PestanaBrief } from "./brief";
import { PestanaCalendario } from "./calendario";
import { PestanaConceptos } from "./conceptos";
import { EnvioConsola } from "./envio-consola";
import { PestanaExportar } from "./exportar";
import { SiguientePaso } from "./guia";
import { TraerLoReal } from "./producto-real";
import { PestanaPrelanzamiento } from "./prelanzamiento";
import { PestanaPrueba } from "./prueba";
import { PestanaRevision } from "./revision";
import { Contadores } from "./ui";

interface Vista {
  campana: { id: string; nombre: string; estado: string; actualizado: string };
  datos: DatosCampana;
  revision: Revision;
  siguiente: Paso;
}

type Guardado = "guardado" | "pendiente" | "guardando" | "error";

/** Lo que las pestañas necesitan para leer y cambiar la campaña. */
export type { Pestana };

export interface Ctx {
  id: string;
  datos: DatosCampana;
  revision: Revision;
  cambiar: (f: (d: DatosCampana) => DatosCampana) => void;
  /** Guarda lo pendiente, corre una acción del servidor y recarga todo. */
  accion: (cuerpo: Record<string, unknown>) => Promise<unknown>;
  irA: (p: Pestana, concepto?: string) => void;
  conceptoActivo: string | null;
  setConceptoActivo: (id: string | null) => void;
}

function pestanaDeLaDireccion(): Pestana {
  if (typeof window === "undefined") return "brief";
  const p = new URLSearchParams(window.location.search).get("pestana");
  return p && PASOS_CAMPANA.some((x) => (x.pestanas as string[]).includes(p)) ? (p as Pestana) : "brief";
}

export function Campana({ id }: { id: string }) {
  const t = useTranslations("anuncios.campana");
  const [vista, setVista] = useState<Vista | null>(null);
  const [error, setError] = useState<string | null>(null);
  // `?pestana=` abre directo una pestaña (p. ej. desde el calendario de Anuncios). En el servidor no hay
  // dirección, pero hasta que llega la campaña sólo se pinta «Cargando», así que no hay diferencia al hidratar.
  const [pestana, setPestana] = useState<Pestana>(pestanaDeLaDireccion);
  const [guardado, setGuardado] = useState<Guardado>("guardado");
  const [conceptoActivo, setConceptoActivo] = useState<string | null>(null);
  /** Guardados que salieron bien: el aviso de la consola vuelve a mirar tras cada uno. */
  const [guardados, setGuardados] = useState(0);
  const router = useRouter();
  const [avanzado] = useModoAvanzado();

  const datosRef = useRef<DatosCampana | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const secuencia = useRef(0);
  const enVuelo = useRef<Promise<void> | null>(null);

  const cargar = useCallback(async () => {
    try {
      const v = await pedir<Vista>(`/api/anuncios/${id}`);
      datosRef.current = v.datos;
      setVista(v);
      setError(null);
      return v;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  const guardarAhora = useCallback(async (extra?: { nombre?: string; estado?: string }) => {
    if (temporizador.current) {
      clearTimeout(temporizador.current);
      temporizador.current = null;
    }
    const n = ++secuencia.current;
    setGuardado("guardando");
    const tarea = (async () => {
      try {
        const v = await pedir<Vista>(`/api/anuncios/${id}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ datos: datosRef.current, ...extra }),
        });
        // Sólo la respuesta más nueva manda; los datos locales no se pisan mientras se escribe.
        if (n === secuencia.current) {
          setVista((prev) => (prev ? { ...prev, campana: v.campana, revision: v.revision, siguiente: v.siguiente } : v));
          setGuardado("guardado");
          setGuardados((n) => n + 1);
          setError(null);
        }
      } catch (e) {
        if (n === secuencia.current) {
          setGuardado("error");
          setError(e instanceof Error ? e.message : String(e));
        }
      }
    })();
    enVuelo.current = tarea;
    await tarea;
  }, [id]);

  const cambiar = useCallback((f: (d: DatosCampana) => DatosCampana) => {
    if (!datosRef.current) return;
    const nuevos = f(structuredClone(datosRef.current));
    datosRef.current = nuevos;
    setVista((prev) => (prev ? { ...prev, datos: nuevos } : prev));
    setGuardado("pendiente");
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => void guardarAhora(), 700);
  }, [guardarAhora]);

  const accion = useCallback(async (cuerpo: Record<string, unknown>) => {
    if (temporizador.current || guardado === "pendiente") await guardarAhora();
    else if (enVuelo.current) await enVuelo.current;
    const r = await postJson<unknown>(`/api/anuncios/${id}/accion`, cuerpo);
    await cargar();
    return r;
  }, [cargar, guardarAhora, guardado, id]);

  // Mientras un video se genera o renderiza, la revisión se refresca sola.
  const ocupado = vista?.revision.conceptos.some((c) => c.proyecto?.ocupado) ?? false;
  useEffect(() => {
    if (!ocupado) return;
    const i = setInterval(async () => {
      if (guardado !== "guardado") return;
      try {
        const v = await pedir<Vista>(`/api/anuncios/${id}`);
        setVista((prev) => (prev ? { ...prev, revision: v.revision, siguiente: v.siguiente } : prev));
      } catch {
        /* el próximo intento lo vuelve a probar */
      }
    }, 5000);
    return () => clearInterval(i);
  }, [ocupado, guardado, id]);

  // Ctrl/Cmd+S guarda ya; al salir con cambios pendientes, el navegador avisa.
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void guardarAhora();
      }
    }
    function salir(e: BeforeUnloadEvent) {
      if (guardado === "pendiente" || guardado === "guardando") e.preventDefault();
    }
    window.addEventListener("keydown", tecla);
    window.addEventListener("beforeunload", salir);
    return () => {
      window.removeEventListener("keydown", tecla);
      window.removeEventListener("beforeunload", salir);
    };
  }, [guardarAhora, guardado]);

  if (!vista) return error ? <Aviso tipo="error">{error}</Aviso> : <p className="text-sm text-tenue">{t("cargando")}</p>;

  const { campana, datos, revision } = vista;
  const pendientes = revision.resumen.fail + revision.resumen.unknown;
  const ctx: Ctx = {
    id, datos, revision, cambiar, accion,
    irA: (p, c) => {
      if (c) setConceptoActivo(c);
      setPestana(p);
    },
    conceptoActivo, setConceptoActivo,
  };

  function pestanasDisponibles() {
    const PESTANAS: { id: Pestana; nombre: string; insignia?: number; alerta?: boolean }[] = [
      { id: "brief", nombre: t("pestanas.brief") },
      { id: "antes", nombre: t("pestanas.antes") },
      { id: "conceptos", nombre: t("pestanas.conceptos"), insignia: datos.conceptos.length },
      ...(datos.calendario.length ? [{ id: "calendario" as const, nombre: t("pestanas.calendario"), insignia: datos.calendario.filter((e) => !e.hecho).length }] : []),
      { id: "revision", nombre: t("pestanas.revision"), insignia: pendientes || undefined, alerta: revision.resumen.fail > 0 },
      { id: "prueba", nombre: t("pestanas.prueba") },
      { id: "exportar", nombre: t("pestanas.exportar") },
    ];
    return PESTANAS;
  }
  const PESTANAS = pestanasDisponibles();
  const pasoActual = pasoDe(pestana);
  // En el modo simple sólo se ven las pestañas del paso en el que estás.
  const aLaVista = avanzado ? PESTANAS : PESTANAS.filter((p) => pasoActual.pestanas.includes(p.id));

  async function duplicar() {
    await guardarAhora();
    const r = await postJson<{ campana: { id: string } }>("/api/anuncios", { nombre: t("copia", { nombre: campana.nombre }), duplicarDe: id });
    router.push(`/anuncios/${r.campana.id}`);
  }

  async function borrar() {
    if (!confirm(t("confirmarBorrar", { nombre: campana.nombre }))) return;
    await pedir(`/api/anuncios/${id}`, { method: "DELETE" });
    router.push("/anuncios");
  }

  function cabeceraCampana() {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 lg:gap-x-4 lg:gap-y-3">
        <Link href="/anuncios" className="text-sm text-tenue hover:text-white max-sm:p-1" aria-label={t("volver")}>
          <span className="sm:hidden" aria-hidden>←</span><span className="max-sm:hidden">{t("volver")}</span>
        </Link>
        <input
          className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 text-xl font-bold tracking-tight hover:border-borde focus:border-borde focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento"
          defaultValue={campana.nombre}
          aria-label={t("nombreCampana")}
          maxLength={120}
          onBlur={(e) => {
            const n = e.target.value.trim();
            if (n && n !== campana.nombre) void guardarAhora({ nombre: n });
          }}
        />
        {/* En el teléfono «⋯» queda junto al nombre y todo esto baja a la segunda línea. */}
        <div className="flex flex-wrap items-center gap-2 max-sm:order-2 sm:contents">
        <select className="campo !w-auto" value={campana.estado} aria-label={t("estadoCampana")} onChange={(e) => void guardarAhora({ estado: e.target.value })}>
          {ESTADOS_CAMPANA.map((e) => <option key={e} value={e}>{t(`estados.${e}`)}</option>)}
        </select>
        <IndicadorGuardado estado={guardado} />
        <EnvioConsola guardados={guardados} guardar={guardarAhora} />
        <TraerLoReal ctx={ctx} />
        </div>
        <details className="relative max-sm:order-1">
          <summary className="boton cursor-pointer list-none" aria-label={t("masAcciones")}>⋯</summary>
          <div className="absolute right-0 z-20 mt-1 w-48 rounded-lg border border-borde bg-panel p-1 shadow-xl">
            <button className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-[#232a38]" onClick={() => void duplicar()}>{t("duplicar")}</button>
            <button className="w-full rounded-md px-3 py-2 text-left text-sm text-red-300 hover:bg-[#3b1219]" onClick={() => void borrar()}>{t("borrar")}</button>
          </div>
        </details>
        <span className="basis-full max-sm:order-1 sm:hidden" aria-hidden />
      </div>
    );
  }

  function pasosCampana() {
    return (
      !avanzado && (
        <nav aria-label={t("pasosCampana")}>
          <ol className="grid grid-cols-4 gap-1 sm:gap-2">
            {PASOS_CAMPANA.map((p, i) => {
              const actual = p.id === pasoActual.id;
              const hecho = i < PASOS_CAMPANA.indexOf(pasoActual);
              return (
                <li key={p.id}>
                  <button type="button" aria-current={actual ? "step" : undefined} onClick={() => setPestana(p.pestanas[0]!)}
                    className={`flex w-full items-center gap-2 rounded-lg border border-borde px-3 py-2 text-left text-sm max-sm:h-full max-sm:flex-col max-sm:gap-1 max-sm:px-1 max-sm:text-center max-sm:text-xs ${actual ? CLASE_PASO.actual : hecho ? CLASE_PASO.hecho : CLASE_PASO.pendiente}`}>
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs ${actual ? CIRCULO_PASO.actual : hecho ? CIRCULO_PASO.hecho : CIRCULO_PASO.pendiente}`}>{hecho ? "✓" : i + 1}</span>
                    {t(`pasos.${p.id}`)}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      )
    );
  }

  function pestanasCampana() {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-borde">
        <nav className="-mb-px flex gap-1 overflow-x-auto" role="tablist" aria-label={t("seccionesCampana")}>
          {aLaVista.map((p) => (
            <button
              key={p.id}
              role="tab"
              aria-selected={pestana === p.id}
              onClick={() => setPestana(p.id)}
              className={`flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition-colors ${
                pestana === p.id ? "border-cyan-400 text-white" : "border-transparent text-tenue hover:text-white"
              }`}
            >
              {p.nombre}
              {p.insignia !== undefined && (
                <span className={`rounded-full px-1.5 text-xs tabular-nums ${p.alerta ? "bg-red-900 text-red-100" : "bg-slate-700 text-slate-200"}`}>{p.insignia}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="pb-2 max-lg:hidden"><Contadores r={revision.resumen} compacto /></div>
      </div>
    );
  }

  function contenidoPestana() {
    return (
      <div role="tabpanel">
        {pestana === "brief" && <PestanaBrief ctx={ctx} />}
        {pestana === "antes" && <PestanaPrelanzamiento ctx={ctx} />}
        {pestana === "conceptos" && <PestanaConceptos ctx={ctx} />}
        {pestana === "calendario" && <PestanaCalendario ctx={ctx} />}
        {pestana === "revision" && <PestanaRevision ctx={ctx} />}
        {pestana === "prueba" && <PestanaPrueba ctx={ctx} />}
        {pestana === "exportar" && <PestanaExportar ctx={ctx} guardar={guardarAhora} />}
      </div>
    );
  }

  return (
    <div className="space-y-2 lg:space-y-3">
      {cabeceraCampana()}

      {pasosCampana()}

      {pestanasCampana()}

      {error && <Aviso tipo="error">{error}</Aviso>}

      <SiguientePaso ctx={ctx} paso={vista.siguiente} />

      {contenidoPestana()}
    </div>
  );
}

function IndicadorGuardado({ estado }: { estado: Guardado }) {
  const t = useTranslations("anuncios.campana.guardado");
  const c = { guardado: "text-tenue", pendiente: "text-amber-300", guardando: "text-sky-300", error: "text-red-300" }[estado];
  return <span className={`text-xs ${c}`} role="status" aria-live="polite">{t(estado)}</span>;
}
