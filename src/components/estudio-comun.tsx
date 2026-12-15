"use client";
/**
 * Piezas comunes de las herramientas de imagen (quitar el fondo, ángulos, tablero, fotos de un video): la
 * cabecera con marco, elegir o subir una imagen de la biblioteca, y la lista de lo que se está haciendo y lo
 * que salió. La biblioteca es la misma de ArtCraft (src/lib/estudio-imagenes.ts).
 */
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { Aviso, Barra, pedir, useSondeo } from "./comun";
import { haceCuanto } from "@/lib/formato";

export interface ImagenBiblioteca { token: string; nombre: string; ancho: number | null; alto: number | null; creado: string; origen: string; motor: string | null }
export interface TrabajoEstudio { id: string; estado: string; etapa: string; progreso: number; error: string | null; creado: string; origen: string[]; que: string; medios: string[] }
export interface Listo { fondo: boolean; fondoModeloBajado: boolean; wan2gp: boolean; retoque: boolean; imagen: boolean }

export const urlImagen = (token: string, miniatura = false) => `/api/biblioteca/${token}${miniatura ? "?miniatura" : ""}`;
const enCurso = (t: TrabajoEstudio) => t.estado === "pendiente" || t.estado === "corriendo";

/** Lo que hay listo y los trabajos de una herramienta; pregunta seguido mientras algo se está haciendo. */
export function useEstudio(herramienta: "fondo" | "angulos" | "tablero") {
  return useSondeo<{ listo: Listo; trabajos: TrabajoEstudio[] }>(`/api/estudio?herramienta=${herramienta}`, (d) => (d?.trabajos.some(enCurso) ? 2000 : 20_000), ["trabajos"], { recordar: true });
}

export async function pedirEstudio(cuerpo: Record<string, unknown>): Promise<string> {
  const r = await pedir<{ trabajo: string }>("/api/estudio", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...cuerpo, clave: crypto.randomUUID() }) });
  return r.trabajo;
}

/** Sube una imagen (o una foto sacada de un video) a la biblioteca. */
export async function subirImagen(archivo: Blob, nombre: string): Promise<ImagenBiblioteca> {
  const f = new FormData();
  f.append("archivo", archivo, nombre);
  f.append("nombre", nombre);
  const r = await pedir<{ imagen: ImagenBiblioteca }>("/api/biblioteca", { method: "POST", body: f });
  return r.imagen;
}

function Esquinas() {
  return (
    <>
      {["-left-1.5 -top-1.5", "-right-1.5 -top-1.5", "-bottom-1.5 -left-1.5", "-bottom-1.5 -right-1.5"].map((p) => (
        <svg key={p} viewBox="0 0 12 12" className={`pointer-events-none absolute size-3 text-tenue/70 ${p}`} aria-hidden="true"><path d="M6 0v12M0 6h12" stroke="currentColor" strokeWidth="1" /></svg>
      ))}
    </>
  );
}

/** La cabecera grande con marco y esquinas, como las pantallas de ArtCraft. */
export function CabeceraEstudio({ titulo, texto, insignia }: { titulo: string; texto: string; insignia?: string }) {
  return (
    <header className="relative border border-borde px-6 py-10 sm:px-10 sm:py-12">
      <Esquinas />
      <h1 className="flex flex-wrap items-center gap-3 text-balance text-4xl font-extrabold leading-[1.05] tracking-[-.02em] sm:text-5xl">
        {titulo}
        {insignia && <span className="rounded-[3px] border border-sky-700/70 px-1.5 py-px font-mono text-[11px] font-normal uppercase tracking-[.12em] text-sky-300">{insignia}</span>}
      </h1>
      <p className="mt-3 max-w-2xl text-tenue">{texto}</p>
    </header>
  );
}

/** Qué falta para crear imágenes con la tarjeta (Wan2GP y, la primera vez, bajar el modelo). */
export function AvisoModelos({ listo, cual }: { listo: Listo | undefined; cual: "retoque" | "imagen" }) {
  if (!listo) return null;
  if (!listo.wan2gp) return <Aviso tipo="alerta">Para crear imágenes falta un programa: ve a <Link className="underline" href="/sistema">Sistema</Link> y en «Wan2GP (animar escenas)» pulsa «Instalar con un clic».</Aviso>;
  if (!listo[cual]) return <p className="text-xs text-tenue">La primera vez tarda más: antes baja el modelo de imágenes (una sola vez, varios GB).</p>;
  return null;
}

/** El fondo de cuadritos que dice «aquí es transparente». */
export const CUADRITOS = "bg-[conic-gradient(#2a3140_25%,#1b202b_0_50%,#2a3140_0_75%,#1b202b_0)] bg-[length:20px_20px]";

/**
 * Elegir una imagen: subir una nueva (con el botón o soltándola encima) o tomar una de la biblioteca.
 * `varias`: se pueden marcar varias (tablero); si no, elegir una la devuelve enseguida.
 */
export function ElegirImagen({ alElegir, titulo = "Elige una imagen", elegidas = [] }: { alElegir: (img: ImagenBiblioteca) => void; titulo?: string; elegidas?: string[] }) {
  const { datos, error, recargar } = useSondeo<{ imagenes: ImagenBiblioteca[] }>("/api/biblioteca", 30_000, undefined, { recordar: true });
  const [subiendo, setSubiendo] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const [encima, setEncima] = useState(false);
  const [todas, setTodas] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const idEntrada = useId();

  async function subir(archivos: FileList | File[]) {
    const lista = [...archivos].filter((a) => a.type.startsWith("image/"));
    if (!lista.length) {
      setFallo("Eso no es una imagen: sube una foto PNG, JPG o WebP.");
      return;
    }
    setSubiendo(true);
    setFallo(null);
    try {
      for (const a of lista) alElegir(await subirImagen(a, a.name.replace(/\.[a-z0-9]{2,4}$/i, "")));
      await recargar();
    } catch (e) {
      setFallo((e as Error).message);
    } finally {
      setSubiendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  const imagenes = datos?.imagenes ?? [];
  const vistas = todas ? imagenes : imagenes.slice(0, 11);
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">{titulo}</p>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        <li>
          <label htmlFor={idEntrada}
            onDragOver={(e) => { e.preventDefault(); setEncima(true); }} onDragLeave={() => setEncima(false)}
            onDrop={(e) => { e.preventDefault(); setEncima(false); void subir(e.dataTransfer.files); }}
            className={`flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-[4px] border border-dashed p-2 text-center text-xs transition-colors ${encima ? "border-sky-400 bg-sky-950/40 text-white" : "border-borde text-tenue hover:border-white/40 hover:text-white"}`}>
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><path d="M12 16V4M6 10l6-6 6 6M4 20h16" /></svg>
            {subiendo ? "Subiendo…" : "Subir una foto"}
          </label>
          <input ref={entrada} id={idEntrada} type="file" accept="image/png,image/jpeg,image/webp" multiple className="sr-only" disabled={subiendo} onChange={(e) => e.target.files && void subir(e.target.files)} />
        </li>
        {vistas.map((img) => {
          const marcada = elegidas.includes(img.token);
          return (
            <li key={img.token}>
              <button type="button" onClick={() => alElegir(img)} aria-pressed={marcada} title={img.nombre}
                className={`group relative block aspect-square w-full overflow-hidden rounded-[4px] border bg-[#0f131a] ${marcada ? "border-sky-400 ring-2 ring-sky-400" : "border-borde hover:border-white/40"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local, sin optimizar */}
                <img src={urlImagen(img.token, true)} alt={img.nombre} loading="lazy" className="size-full object-cover" />
                {marcada && <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-sky-400 text-[11px] font-bold text-black">✓</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {imagenes.length > vistas.length && <button type="button" className="text-xs text-acento underline" onClick={() => setTodas(true)}>Ver las {imagenes.length} imágenes</button>}
      {!datos && !error && <p className="text-xs text-tenue" role="status">Cargando tu biblioteca…</p>}
      {datos && imagenes.length === 0 && <p className="text-xs text-tenue">Tu biblioteca todavía está vacía: sube una foto para empezar.</p>}
      {error && <Aviso tipo="error">No se pudo leer tu biblioteca: {error}</Aviso>}
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
    </div>
  );
}

/** Lo que se está haciendo y lo que salió, con descargar y, si se pasa, «seguir con esta». */
export function ResultadosEstudio({ trabajos, recargar, vacio, acciones, fondoTransparente = false }: {
  trabajos: TrabajoEstudio[];
  recargar: () => Promise<unknown>;
  vacio: string;
  acciones?: (token: string) => React.ReactNode;
  fondoTransparente?: boolean;
}) {
  const [fallo, setFallo] = useState<string | null>(null);
  async function cancelar(id: string) {
    try {
      await pedir(`/api/estudio?trabajo=${encodeURIComponent(id)}`, { method: "DELETE" });
      await recargar();
    } catch (e) {
      setFallo((e as Error).message);
    }
  }
  const visibles = trabajos.filter((t) => t.estado !== "cancelado");
  return (
    <div className="space-y-3">
      <h2 className="font-mono text-[11px] uppercase tracking-[.18em] text-tenue">Lo que hiciste</h2>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {visibles.length === 0 && <p className="text-sm text-tenue">{vacio}</p>}
      <ul className="space-y-3">
        {visibles.map((t) => (
          <li key={t.id} className="space-y-3 rounded-[4px] border border-borde bg-panel p-3">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-sm">{t.que || "Imagen"}</p>
              <span className="shrink-0 text-xs text-tenue">{haceCuanto(t.creado)}</span>
            </div>
            {enCurso(t) && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-sky-200">{t.estado === "pendiente" ? "En la fila, esperando su turno" : t.etapa}</p>
                  <button type="button" className="text-xs text-tenue hover:text-red-200" onClick={() => void cancelar(t.id)}>Cancelar</button>
                </div>
                <Barra valor={t.progreso} etiqueta={`Avance de «${t.que}»`} />
              </div>
            )}
            {(t.estado === "fallido" || t.estado === "interrumpido") && (
              <p className="text-xs text-amber-300">{t.estado === "fallido" ? `No se pudo hacer: ${t.error ?? "error sin detalle"}` : "Se cortó a la mitad. Vuelve a pedirlo cuando quieras."}</p>
            )}
            {t.medios.length > 0 && (
              <ul className="grid gap-3 sm:grid-cols-2">
                {[...t.origen.slice(0, 1).map((o) => ({ token: o, antes: true })), ...t.medios.map((m) => ({ token: m, antes: false }))].map(({ token, antes }) => (
                  <li key={`${antes ? "a" : "d"}-${token}`} className="space-y-2">
                    <a href={urlImagen(token)} target="_blank" rel="noreferrer" className={`block overflow-hidden rounded-[4px] border border-borde ${!antes && fondoTransparente ? CUADRITOS : "bg-[#0f131a]"}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- imagen local de la biblioteca */}
                      <img src={urlImagen(token, antes)} alt={antes ? "Antes" : "Resultado"} loading="lazy" className="mx-auto max-h-80 w-auto object-contain" />
                    </a>
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="font-mono uppercase tracking-[.14em] text-tenue">{antes ? "Antes" : "Resultado"}</span>
                      {!antes && <a className="text-acento underline" href={`${urlImagen(token)}?descargar`} download>Descargar</a>}
                      {!antes && acciones?.(token)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
