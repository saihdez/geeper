"use client";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AvisoEstudio, useEstudio } from "./aviso-estudio";
import { EspacioCrear } from "./espacio-crear";
import { Aviso, Barra, Cargando, Estado, pedir, useSondeo } from "./comun";
import { TuSemana, useSemana } from "./tu-semana";
import { PrimerArranque, PrimerVideo } from "./primer-arranque";
import { usePerfil } from "./use-perfil";
import { perfilGenerico } from "@/lib/perfil";
import { recordar, useRecordado } from "@/lib/recuerdo";

const CLAVE_AHORA_NO = "geeper.perfil.ahora-no";
const AL_CAMBIAR = "geeper-ahora-no";
const suscribirAhoraNo = (avisar: () => void) => {
  window.addEventListener(AL_CAMBIAR, avisar);
  return () => window.removeEventListener(AL_CAMBIAR, avisar);
};
const leerAhoraNo = () => {
  try {
    return window.localStorage.getItem(CLAVE_AHORA_NO) === "1";
  } catch {
    return false;
  }
};

interface Fila {
  /** Sólo con dos negocios o más. */
  negocio?: string;
  id: string;
  slug: string;
  nombre: string;
  tema: string;
  formato: string;
  plantilla: string;
  estado: string;
  versionActual: number;
  creado: string;
  lote: { nombre: string } | null;
  renders: { estado: string; ruta: string; creado: string }[];
  trabajos: { tipo: string; estado: string; etapa: string; progreso: number }[];
}

/** El formato en palabras: quien no sabe de video no reconoce «9:16». */
export function nombreFormato(formato: string): string {
  return { "9:16": "Vertical (TikTok, Reels, Shorts)", "16:9": "Horizontal (YouTube)", "1:1": "Cuadrado" }[formato] ?? formato;
}

const VIDEO: Record<string, string> = { renderizado: "hecho, falta mirarlo", aprobado: "aprobado", rechazado: "descartado" };

export function ListaProyectos() {
  const { datos, error } = useSondeo<{ proyectos: Fila[] }>("/api/proyectos", 3000, ["proyecto", "trabajos"], { recordar: true });
  // Los eliminados se quitan al instante (el sondeo los saca en la próxima vuelta).
  const [eliminados, setEliminados] = useState<string[]>([]);
  const [borrando, setBorrando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const { perfil, cargando, guardar } = usePerfil();
  // Quien ya usaba Geeper no se bloquea: ve una tarjeta «Completa tu negocio» que puede dejar para después.
  const ahoraNo = useSyncExternalStore(suscribirAhoraNo, leerAhoraNo, () => true);
  const [abrirPerfil, setAbrirPerfil] = useState(false);

  async function eliminar(p: Fila) {
    if (!confirm(`¿Eliminar «${p.nombre}»?\n\nSale de la lista con sus versiones y renders. Su carpeta no se borra: pasa a la papelera de Geeper (carpeta «papelera» de los datos), de donde se puede recuperar a mano.`)) return;
    setBorrando(p.id);
    setAviso(null);
    try {
      await pedir(`/api/proyectos/${p.id}`, { method: "DELETE" });
      setEliminados((x) => [...x, p.id]);
      setAviso(`«${p.nombre}» se eliminó. Su carpeta quedó en la papelera de Geeper.`);
    } catch (e) {
      setAviso((e as Error).message);
    } finally {
      setBorrando(null);
    }
  }
  const proyectos = datos?.proyectos.filter((p) => !eliminados.includes(p.id));
  // Mientras llega el perfil vale lo de la última visita: la tarjeta «Completa tu negocio» sale de entrada
  // en su sitio, en vez de entrar después y empujar la lista.
  const sinPerfilRecordado = useRecordado<boolean>("sin-perfil");
  const sinPerfilAntes = sinPerfilRecordado === true;
  useEffect(() => {
    if (!cargando) recordar("sin-perfil", !perfil);
  }, [cargando, perfil]);
  const sinPerfil = cargando ? sinPerfilAntes : !perfil;
  // Lo que va encima de la lista se pide a la vez que ella, y la portada se pinta cuando está todo (o con lo
  // de la última visita): si cada tarjeta entrara por su lado, empujaría la lista hacia abajo.
  const semana = useSemana();
  const estudio = useEstudio();
  const encimaListo = semana.listo && estudio.listo && (!cargando || sinPerfilRecordado !== null);
  const lista = encimaListo ? proyectos : undefined;
  // Instalación nueva (sin videos ni perfil): sólo se pide «Tu negocio», en la misma portada.
  if (sinPerfil && proyectos && proyectos.length === 0) {
    return (
      <section>
        <PrimerArranque alGuardar={guardar} alSaltar={() => guardar(perfilGenerico())} />
      </section>
    );
  }
  return (
    <section>
      {encimaListo && <AvisoEstudio e={estudio.datos} />}
      <EspacioCrear />
      <div id="mis-videos" className="mb-4 flex scroll-mt-4 items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Mis videos</h2>
        <Link href="/nuevo" className="boton boton-primario">Nuevo video</Link>
      </div>
      {sinPerfil && !ahoraNo && lista && lista.length > 0 && (
        <div className="tarjeta mb-4 space-y-2 p-4">
          {abrirPerfil ? (
            <PrimerArranque subtitulo alGuardar={guardar} />
          ) : (
            <>
              <h2 className="font-medium">Completa tu negocio</h2>
              <p className="text-sm text-tenue">Cuéntale a Geeper quién eres una sola vez y tus videos, anuncios e invitaciones salen ya con tu estilo.</p>
              <div className="flex gap-2">
                <button type="button" className="boton boton-primario" onClick={() => setAbrirPerfil(true)}>Completar ahora</button>
                <button type="button" className="boton" onClick={() => { try { window.localStorage.setItem(CLAVE_AHORA_NO, "1"); } catch { /* vale para esta visita */ } window.dispatchEvent(new Event(AL_CAMBIAR)); }}>Ahora no</button>
              </div>
            </>
          )}
        </div>
      )}
      {lista && encimaListo && <TuSemana datos={semana.datos} recargar={semana.recargar} />}
      {error && (
        <Aviso tipo="error">
          No se pudo traer la lista de tus videos. Geeper lo vuelve a intentar solo en unos segundos.
          <details className="mt-1 text-xs text-tenue"><summary className="cursor-pointer">Detalle técnico</summary>{error}</details>
        </Aviso>
      )}
      {aviso && <p className="mb-3 text-sm text-amber-200" role="status">{aviso}</p>}
      {((!datos && !error) || !encimaListo) && <Cargando>Cargando tus videos…</Cargando>}
      {lista && lista.length === 0 && perfil && <PrimerVideo perfil={perfil} />}
      {lista && lista.length === 0 && !perfil && !cargando && (
        <div className="tarjeta p-6 text-center text-tenue">
          <p>Todavía no tienes videos.</p>
          <p className="mt-1">Eliges un tema y Geeper arma el video por ti. <Link className="text-acento underline" href="/nuevo">Haz el primero</Link>.</p>
        </div>
      )}
      {lista && lista.length > 0 && <ul aria-label="Tus videos" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {lista.map((p) => {
          const t = p.trabajos[0];
          const activo = t && (t.estado === "corriendo" || t.estado === "pendiente");
          const r = p.renders[0];
          return (
            <li key={p.id} className="relative">
              <Link href={`/proyectos/${p.id}`} className="tarjeta block h-full p-4 pb-10 hover:border-sky-700">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <h2 className="min-w-0 font-medium leading-snug">{p.nombre}</h2>
                  <Estado valor={p.estado} />
                </div>
                <p className="text-xs text-tenue">
                  {nombreFormato(p.formato)}
                  {p.lote ? ` · ${p.lote.nombre}` : ""}
                  {p.negocio ? ` · ${p.negocio}` : ""}
                </p>
                {activo && (
                  <div className="mt-3 space-y-1">
                    <p className="truncate text-xs text-sky-200">{t.estado === "pendiente" ? "En la fila, esperando su turno" : t.etapa}</p>
                    <Barra valor={t.progreso} etiqueta={`Avance de «${p.nombre}»`} />
                  </div>
                )}
                {!activo && t && (t.estado === "fallido" || t.estado === "interrumpido") && (
                  <p className="mt-3 text-xs text-amber-300">{t.estado === "fallido" ? "No se pudo terminar" : "Se cortó a la mitad"}: ábrelo para ver qué pasó y volver a intentarlo.</p>
                )}
                {r && <p className="mt-3 text-xs text-tenue">Último video: {VIDEO[r.estado] ?? r.estado}</p>}
              </Link>
              <button type="button" className="absolute bottom-3 right-3 rounded px-2 py-1 text-xs text-tenue hover:bg-red-950 hover:text-red-200 disabled:opacity-50"
                disabled={borrando === p.id || activo} title={activo ? "Tiene un trabajo en curso: espera o cancélalo en Trabajos" : undefined}
                aria-label={`Eliminar «${p.nombre}»`} onClick={() => void eliminar(p)}>
                {borrando === p.id ? "Eliminando…" : "Eliminar"}
              </button>
            </li>
          );
        })}
      </ul>}
    </section>
  );
}
