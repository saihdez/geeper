"use client";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useDeNegocio } from "./de-negocio";
import { AvisoEstudio, useEstudio } from "./aviso-estudio";
import { Aviso, Barra, Cargando, Estado, pedir, useSondeo } from "./comun";
import { TuSemana, useSemana } from "./tu-semana";
import { PrimerArranque, PrimerVideo } from "./primer-arranque";
import { usePerfil } from "./use-perfil";
import { useEliminarVarios } from "./eliminar-varios";
import { usePaginado } from "./ventanas";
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
  negocioId?: string | null;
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

/** El formato en palabras (mensaje «formato.<clave>»): quien no sabe de video no reconoce «9:16». */
export function claveFormato(formato: string): "v916" | "v169" | "v11" | null {
  return ({ "9:16": "v916", "16:9": "v169", "1:1": "v11" } as const)[formato as "9:16"] ?? null;
}

const VIDEO = ["renderizado", "aprobado", "rechazado"] as const;

/**
 * Mientras llega el perfil vale lo de la última visita: la tarjeta «Completa tu negocio» sale de entrada
 * en su sitio, en vez de entrar después y empujar la lista. `sabido`: ya llegó o se recuerda.
 */
function useSinPerfil(hayPerfil: boolean, cargando: boolean) {
  const recordado = useRecordado<boolean>("sin-perfil");
  useEffect(() => {
    if (!cargando) recordar("sin-perfil", !hayPerfil);
  }, [cargando, hayPerfil]);
  return { sinPerfil: cargando ? recordado === true : !hayPerfil, sabido: !cargando || recordado !== null };
}

function Papelera({ videos, ocupado, restaurar }: { videos: Pick<Fila, "id" | "nombre">[] | undefined; ocupado: boolean; restaurar: (p: Pick<Fila, "id" | "nombre">) => Promise<void> }) {
  const tr = useTranslations("editor.listaProyectos");
  if (!videos?.length) return null;
  return (
    <details className="tarjeta mb-4 p-3">
      <summary className="cursor-pointer text-sm font-medium">{tr("papelera", { n: videos.length })}</summary>
      {videos.map((p) => (
        <div key={p.id} className="mt-2 flex items-center justify-between gap-2">
          <span className="truncate">{p.nombre}</span>
          <button className="boton" disabled={ocupado} onClick={() => void restaurar(p)}>{tr("restaurar")}</button>
        </div>
      ))}
    </details>
  );
}

/** Elimina y restaura un video: dice cuál está en curso, cuáles ya no se muestran y cómo salió. */
function useEliminarProyecto(recargar: () => void) {
  const tr = useTranslations("editor.listaProyectos");
  // Los eliminados se quitan al instante (el sondeo los saca en la próxima vuelta).
  const [eliminados, setEliminados] = useState<string[]>([]);
  const [borrando, setBorrando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function eliminar(p: Fila) {
    if (!confirm(tr("confirmarEliminar", { nombre: p.nombre }))) return;
    setBorrando(p.id);
    setAviso(null);
    try {
      await pedir(`/api/proyectos/${p.id}`, { method: "DELETE" });
      setEliminados((x) => [...x, p.id]);
      setAviso(tr("eliminado", { nombre: p.nombre }));
    } catch (e) {
      setAviso((e as Error).message);
    } finally {
      setBorrando(null);
    }
  }

  async function restaurar(p: Pick<Fila, "id" | "nombre">) {
    setBorrando(p.id);
    try {
      await pedir(`/api/proyectos/${p.id}`, { method: "PATCH", body: JSON.stringify({ accion: "restaurar" }) });
      setEliminados((ids) => ids.filter((x) => x !== p.id));
      setAviso(tr("restaurado", { nombre: p.nombre }));
      recargar();
    } catch (e) {
      setAviso((e as Error).message);
    } finally {
      setBorrando(null);
    }
  }

  return { eliminados, borrando, aviso, eliminar, restaurar };
}

/** Para quien ya tiene videos pero no contó de su negocio: puede hacerlo ahora o dejarlo. */
function CompletaTuNegocio({ abierto, abrir, guardar }: { abierto: boolean; abrir: () => void; guardar: ReturnType<typeof usePerfil>["guardar"] }) {
  const tr = useTranslations("editor.listaProyectos");
  return (
    <div className="tarjeta mb-4 space-y-2 p-4">
      {abierto ? (
        <PrimerArranque subtitulo alGuardar={guardar} />
      ) : (
        <>
          <h2 className="font-medium">{tr("completaTitulo")}</h2>
          <p className="text-sm text-tenue">{tr("completaTexto")}</p>
          <div className="flex gap-2">
            <button type="button" className="boton boton-primario" onClick={abrir}>{tr("completarAhora")}</button>
            <button type="button" className="boton" onClick={() => { try { window.localStorage.setItem(CLAVE_AHORA_NO, "1"); } catch { /* vale para esta visita */ } window.dispatchEvent(new Event(AL_CAMBIAR)); }}>{tr("ahoraNo")}</button>
          </div>
        </>
      )}
    </div>
  );
}

function SinVideos() {
  const tr = useTranslations("editor.listaProyectos");
  return (
    <div className="tarjeta p-6 text-center text-tenue">
      <p>{tr("sinVideos")}</p>
      <p className="mt-1">{tr.rich("sinVideosAyuda", { enlace: (c) => <Link className="text-acento underline" href="/nuevo">{c}</Link> })}</p>
    </div>
  );
}

const enCurso = (t: Fila["trabajos"][number] | undefined) => t?.estado === "corriendo" || t?.estado === "pendiente";

/** El último trabajo del video: cuánto lleva, o que falló o se cortó. */
function UltimoTrabajo({ trabajo: t, nombre }: { trabajo: Fila["trabajos"][number]; nombre: string }) {
  const tr = useTranslations("editor.listaProyectos");
  if (enCurso(t)) {
    return (
      <div className="mt-3 space-y-1">
        <p className="truncate text-xs text-sky-200">{t.estado === "pendiente" ? tr("enFila") : t.etapa}</p>
        <Barra valor={t.progreso} etiqueta={tr("avance", { nombre })} />
      </div>
    );
  }
  if (t.estado !== "fallido" && t.estado !== "interrumpido") return null;
  return <p className="mt-3 text-xs text-amber-300">{t.estado === "fallido" ? tr("fallido") : tr("cortado")}</p>;
}

function TarjetaVideo({ p, marcado, casilla, borrando, eliminar }: { p: Fila; marcado: boolean; casilla: React.ReactNode; borrando: boolean; eliminar: (p: Fila) => Promise<void> }) {
  const tr = useTranslations("editor.listaProyectos");
  const t = p.trabajos[0];
  const activo = enCurso(t);
  const r = p.renders[0];
  const formato = claveFormato(p.formato);
  return (
    <li className="relative">
      <Link href={`/proyectos/${p.id}`} className={`tarjeta block h-full p-4 pb-10 hover:border-sky-700${marcado ? " ring-2 ring-acento" : ""}`}>
        <div className="mb-2 flex items-start justify-between gap-2">
          <h2 className="min-w-0 font-medium leading-snug">{p.nombre}</h2>
          <Estado valor={p.estado} />
        </div>
        <p className="text-xs text-tenue">
          {formato ? tr(`formato.${formato}`) : p.formato}
          {p.lote ? ` · ${p.lote.nombre}` : ""}
          {p.negocio ? ` · ${p.negocio}` : ""}
        </p>
        {t && <UltimoTrabajo trabajo={t} nombre={p.nombre} />}
        {r && <p className="mt-3 text-xs text-tenue">{tr("ultimoVideo", { estado: (VIDEO as readonly string[]).includes(r.estado) ? tr(`video.${r.estado as (typeof VIDEO)[number]}`) : r.estado })}</p>}
      </Link>
      <button type="button" className="absolute bottom-3 right-3 rounded px-2 py-1 text-xs text-tenue hover:bg-red-950 hover:text-red-200 disabled:opacity-50"
        disabled={borrando || activo} title={activo ? tr("enCurso") : undefined}
        aria-label={tr("eliminarEtiqueta", { nombre: p.nombre })} onClick={() => void eliminar(p)}>
        {borrando ? tr("eliminando") : tr("eliminar")}
      </button>
      {casilla}
    </li>
  );
}

/** Los videos que se ven, lo que va encima de ellos y lo que se puede hacer con cada uno. */
function useMisVideos() {
  const { datos, error, recargar } = useSondeo<{ proyectos: Fila[]; papelera?: Pick<Fila, "id" | "nombre">[] }>("/api/proyectos", 3000, ["proyecto", "trabajos"], { recordar: true });
  const acciones = useEliminarProyecto(recargar);
  const { eliminados } = acciones;
  const { perfil, cargando, guardar } = usePerfil();
  const seleccion = useEliminarVarios(async () => recargar());
  const enLista = (p: Fila) => ({ ...p, clave: `videos:${p.id}`, titulo: p.nombre });
  const proyectos = seleccion.quedan(datos?.proyectos.filter((p) => !eliminados.includes(p.id)).map(enLista));
  const { sinPerfil, sabido } = useSinPerfil(!!perfil, cargando);
  // Lo que va encima de la lista se pide a la vez que ella, y la portada se pinta cuando está todo (o con lo
  // de la última visita): si cada tarjeta entrara por su lado, empujaría la lista hacia abajo.
  const semana = useSemana();
  const estudio = useEstudio();
  const encimaListo = semana.listo && estudio.listo && sabido;
  const { visibles, barra, vacio } = useDeNegocio(proyectos);
  const lista = encimaListo ? visibles : undefined;
  const { pagina, botones } = usePaginado(lista ?? [], [10, 6], "", undefined, "geeper:por-ventana:videos");
  return {
    ...acciones, error, perfil, guardar, seleccion, semana, estudio, encimaListo, barra, vacio, lista, pagina, botones, sinPerfil,
    papelera: datos?.papelera,
    hayVideos: !!proyectos?.length,
    cargandoLista: (!datos && !error) || !encimaListo,
    sinNadie: !perfil && !cargando,
    // Instalación nueva: sin videos (ni eliminados) ni perfil.
    nueva: sinPerfil && proyectos?.length === 0 && !datos?.papelera?.length && !eliminados.length,
  };
}
type MisVideos = ReturnType<typeof useMisVideos>;

/** La lista ya lista para verse: filtros, qué hacer si está vacía, los videos y sus páginas. */
function Videos({ v, lista }: { v: MisVideos; lista: NonNullable<MisVideos["lista"]> }) {
  const tr = useTranslations("editor.listaProyectos");
  return (
    <>
      {v.barra}
      {v.vacio}
      {!v.hayVideos && v.perfil && <PrimerVideo perfil={v.perfil} />}
      {lista.length === 0 && v.sinNadie && <SinVideos />}
      <div className="mb-3 space-y-3">{v.seleccion.barra(lista)}</div>
      {lista.length > 0 && (
        <ul aria-label={tr("listaEtiqueta")} className="rejilla-tarjetas gap-3">
          {v.pagina.map((p) => (
            <TarjetaVideo key={p.id} p={p} marcado={v.seleccion.marcado(p)} casilla={v.seleccion.casilla(p, "bottom-0 left-0")} borrando={v.borrando === p.id} eliminar={v.eliminar} />
          ))}
        </ul>
      )}
      <div className="mt-4">{v.botones}</div>
    </>
  );
}

export function ListaProyectos() {
  const tr = useTranslations("editor.listaProyectos");
  const v = useMisVideos();
  const { lista, estudio, semana, error, aviso } = v;
  // Quien ya usaba Geeper no se bloquea: ve una tarjeta «Completa tu negocio» que puede dejar para después.
  const ahoraNo = useSyncExternalStore(suscribirAhoraNo, leerAhoraNo, () => true);
  const [abrirPerfil, setAbrirPerfil] = useState(false);
  // En una instalación nueva sólo se pide «Tu negocio», en la misma portada.
  if (v.nueva) {
    return (
      <section>
        <PrimerArranque alGuardar={v.guardar} alSaltar={() => v.guardar(perfilGenerico())} />
      </section>
    );
  }

  return (
    <section>
      {v.encimaListo && <AvisoEstudio e={estudio.datos} />}
      <div id="mis-videos" className="mb-4 flex scroll-mt-4 items-center justify-between gap-3">
        <h1 className="titulo-pagina">{tr("titulo")}</h1>
        <Link href="/nuevo" className="boton boton-primario">{tr("nuevo")}</Link>
      </div>
      <Papelera videos={v.papelera} ocupado={!!v.borrando} restaurar={v.restaurar} />
      {v.sinPerfil && !ahoraNo && lista && v.hayVideos && (
        <CompletaTuNegocio abierto={abrirPerfil} abrir={() => setAbrirPerfil(true)} guardar={v.guardar} />
      )}
      {lista && <TuSemana datos={semana.datos} recargar={semana.recargar} />}
      {error && (
        <Aviso tipo="error">
          {tr("errorLista")}
          <details className="mt-1 text-xs text-tenue"><summary className="cursor-pointer">{tr("detalleTecnico")}</summary>{error}</details>
        </Aviso>
      )}
      {aviso && <p className="mb-3 text-sm text-amber-200" role="status">{aviso}</p>}
      {v.cargandoLista && <Cargando>{tr("cargando")}</Cargando>}
      {lista && <Videos v={v} lista={lista} />}
    </section>
  );
}
