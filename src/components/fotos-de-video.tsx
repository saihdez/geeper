"use client";
/**
 * «Fotos de un video»: abre un video (de la computadora o uno de tus videos de Geeper), elige momentos y
 * guárdalos como fotos. Todo pasa en el navegador: el video no se sube a ningún lado; sólo las fotos que
 * guardes van a tu biblioteca (la misma de ArtCraft).
 */
import { useEffect, useId, useRef, useState } from "react";
import { archivo, Aviso, useSondeo } from "./comun";
import { CabeceraEstudio, subirImagen } from "./estudio-comun";

interface Foto { id: string; segundo: number; url: string; blob: Blob; guardada: boolean }
interface FilaProyecto { nombre: string; slug: string; renders: { estado: string; ruta: string }[] }

const CADA = [1, 2, 5, 10] as const;
const MAX_FOTOS = 60;

const reloj = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}.${String(Math.floor((s % 1) * 10))}`;

/** Los segundos en que sacar una foto, cada `cada` segundos, sin pasarse de `max` (función pura). */
export function momentosCada(duracion: number, cada: number, max = MAX_FOTOS): number[] {
  if (!(duracion > 0) || !(cada > 0)) return [];
  const out: number[] = [];
  for (let s = 0; s < duracion && out.length < max; s += cada) out.push(Math.round(s * 10) / 10);
  return out;
}

export function FotosDeVideo() {
  const proyectos = useSondeo<{ proyectos: FilaProyecto[] }>("/api/proyectos", 60_000, undefined, { recordar: true });
  const [fuente, setFuente] = useState<{ url: string; nombre: string; local: boolean } | null>(null);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [cada, setCada] = useState<number>(2);
  const [sacando, setSacando] = useState<{ hechas: number; total: number } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [encima, setEncima] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const cancelado = useRef(false);
  const idEntrada = useId();

  // Las direcciones de los archivos locales y de las fotos se sueltan al cambiar o al salir.
  useEffect(() => () => { if (fuente?.local) URL.revokeObjectURL(fuente.url); }, [fuente]);
  const fotosRef = useRef(fotos);
  useEffect(() => { fotosRef.current = fotos; }, [fotos]);
  useEffect(() => () => fotosRef.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

  const conVideos = (proyectos.datos?.proyectos ?? []).filter((p) => p.renders[0] && p.renders[0].estado !== "rechazado").slice(0, 12);

  function abrirArchivo(a: File | undefined) {
    if (!a) return;
    if (!a.type.startsWith("video/")) {
      setAviso({ tipo: "error", texto: "Eso no es un video: elige un MP4, MOV o WebM." });
      return;
    }
    setAviso(null);
    setFuente({ url: URL.createObjectURL(a), nombre: a.name.replace(/\.[a-z0-9]{2,4}$/i, ""), local: true });
  }

  /** Saca la foto del cuadro que se ve ahora, en PNG y al tamaño real del video. */
  async function tomar(): Promise<Foto | null> {
    const v = video.current;
    if (!v || !v.videoWidth) return null;
    const lienzo = document.createElement("canvas");
    lienzo.width = v.videoWidth;
    lienzo.height = v.videoHeight;
    lienzo.getContext("2d")!.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/png"));
    if (!blob) return null;
    return { id: `${v.currentTime}-${Math.random().toString(36).slice(2, 7)}`, segundo: v.currentTime, url: URL.createObjectURL(blob), blob, guardada: false };
  }

  async function tomarAhora() {
    const f = await tomar();
    if (f) { setFotos((x) => [...x, f].sort((a, b) => a.segundo - b.segundo)); setElegidas((e) => [...e, f.id]); }
  }

  const irA = (s: number) => new Promise<void>((ok) => {
    const v = video.current!;
    const listo = () => { v.removeEventListener("seeked", listo); ok(); };
    v.addEventListener("seeked", listo);
    v.currentTime = s;
  });

  async function sacarVarias() {
    const v = video.current;
    if (!v) return;
    const momentos = momentosCada(v.duration, cada);
    cancelado.current = false;
    v.pause();
    const antes = v.currentTime;
    setSacando({ hechas: 0, total: momentos.length });
    const nuevas: Foto[] = [];
    for (const [i, s] of momentos.entries()) {
      if (cancelado.current) break;
      await irA(s);
      const f = await tomar();
      if (f) nuevas.push(f);
      setSacando({ hechas: i + 1, total: momentos.length });
    }
    await irA(antes);
    setFotos((x) => [...x, ...nuevas].sort((a, b) => a.segundo - b.segundo));
    setSacando(null);
    if (v.duration / cada > MAX_FOTOS) setAviso({ tipo: "ok", texto: `Saqué las primeras ${MAX_FOTOS} fotos. Para el resto, elige un intervalo más largo.` });
  }

  async function guardar() {
    setGuardando(true);
    setAviso(null);
    let hechas = 0;
    try {
      for (const f of fotos.filter((x) => elegidas.includes(x.id) && !x.guardada)) {
        await subirImagen(f.blob, `${fuente?.nombre ?? "Video"} · ${reloj(f.segundo)}`);
        hechas++;
        setFotos((x) => x.map((y) => (y.id === f.id ? { ...y, guardada: true } : y)));
      }
      setAviso({ tipo: "ok", texto: hechas === 1 ? "Guardé la foto en tu biblioteca: ya la puedes usar en Ángulos, Quitar el fondo o el Tablero de ideas." : `Guardé ${hechas} fotos en tu biblioteca: ya las puedes usar en Ángulos, Quitar el fondo o el Tablero de ideas.` });
    } catch (e) {
      setAviso({ tipo: "error", texto: `Guardé ${hechas} y luego falló: ${(e as Error).message}` });
    } finally {
      setGuardando(false);
    }
  }

  function quitarFotos(ids: string[]) {
    fotos.filter((f) => ids.includes(f.id)).forEach((f) => URL.revokeObjectURL(f.url));
    setFotos((x) => x.filter((f) => !ids.includes(f.id)));
    setElegidas((e) => e.filter((id) => !ids.includes(id)));
  }

  const porGuardar = fotos.filter((f) => elegidas.includes(f.id) && !f.guardada).length;
  return (
    <section className="mx-auto max-w-5xl space-y-8">
      <CabeceraEstudio titulo="Fotos de un video" texto="Saca fotos de los mejores momentos de un video: para portadas, publicaciones o para usarlas en Ángulos y el Tablero de ideas. El video no se sube a ningún lado." />
      {!fuente ? (
        <div className="space-y-4 rounded-[4px] border border-borde bg-panel p-4">
          <label htmlFor={idEntrada}
            onDragOver={(e) => { e.preventDefault(); setEncima(true); }} onDragLeave={() => setEncima(false)}
            onDrop={(e) => { e.preventDefault(); setEncima(false); abrirArchivo(e.dataTransfer.files[0]); }}
            className={`flex cursor-pointer flex-col items-center gap-2 rounded-[4px] border border-dashed px-4 py-10 text-center transition-colors ${encima ? "border-sky-400 bg-sky-950/40" : "border-borde hover:border-white/40"}`}>
            <span className="font-medium">Elige un video de tu computadora</span>
            <span className="text-sm text-tenue">o suéltalo aquí (MP4, MOV o WebM)</span>
          </label>
          <input id={idEntrada} type="file" accept="video/*" className="sr-only" onChange={(e) => abrirArchivo(e.target.files?.[0])} />
          {conVideos.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium">O uno de tus videos de Geeper</p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {conVideos.map((p) => (
                  <li key={p.slug}>
                    <button type="button" className="w-full truncate rounded-[4px] border border-borde px-3 py-2 text-left text-sm hover:border-white/40"
                      onClick={() => setFuente({ url: archivo(`${p.slug}/${p.renders[0]!.ruta}`), nombre: p.nombre, local: false })}>{p.nombre}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4 rounded-[4px] border border-borde bg-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 truncate font-medium">{fuente.nombre}</p>
            <button type="button" className="boton" disabled={!!sacando} onClick={() => { setFuente(null); quitarFotos(fotos.map((f) => f.id)); }}>Elegir otro video</button>
          </div>
          <video ref={video} src={fuente.url} controls preload="metadata" playsInline className="max-h-[60vh] w-full rounded-[4px] bg-black"
            onError={() => setAviso({ tipo: "error", texto: "Este video no se puede abrir aquí. Prueba con un MP4." })} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="boton boton-primario" disabled={!!sacando} onClick={() => void tomarAhora()}>Tomar esta foto</button>
            <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-tenue">o</span>
            <label className="flex items-center gap-2 text-sm">
              una cada
              <select className="h-9 rounded-[3px] border border-borde bg-[#1a1f2b] px-2" value={cada} onChange={(e) => setCada(Number(e.target.value))} disabled={!!sacando}>
                {CADA.map((c) => <option key={c} value={c}>{c} {c === 1 ? "segundo" : "segundos"}</option>)}
              </select>
            </label>
            {sacando ? (
              <button type="button" className="boton" onClick={() => { cancelado.current = true; }}>Parar ({sacando.hechas} de {sacando.total})</button>
            ) : (
              <button type="button" className="boton" onClick={() => void sacarVarias()}>Sacar varias</button>
            )}
            </span>
          </div>
          <p className="text-xs text-tenue">Pausa en el momento que te guste y pulsa «Tomar esta foto». Las fotos salen al tamaño real del video.</p>
        </div>
      )}
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {fotos.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto font-mono text-[11px] uppercase tracking-[.18em] text-tenue">Tus fotos ({fotos.length})</h2>
            <button type="button" className="text-xs text-tenue underline" onClick={() => setElegidas(elegidas.length === fotos.length ? [] : fotos.map((f) => f.id))}>
              {elegidas.length === fotos.length ? "No elegir ninguna" : "Elegir todas"}
            </button>
            <button type="button" className="boton" disabled={!elegidas.length} onClick={() => quitarFotos(elegidas)}>Quitar las elegidas</button>
            <button type="button" className="boton boton-primario" disabled={!porGuardar || guardando} onClick={() => void guardar()}>
              {guardando ? "Guardando…" : `Guardar ${porGuardar || ""} en tu biblioteca`.replace("  ", " ")}
            </button>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {fotos.map((f) => {
              const elegida = elegidas.includes(f.id);
              return (
                <li key={f.id} className="space-y-1">
                  <button type="button" aria-pressed={elegida} onClick={() => setElegidas((e) => (elegida ? e.filter((x) => x !== f.id) : [...e, f.id]))}
                    className={`relative block w-full overflow-hidden rounded-[4px] border bg-black ${elegida ? "border-sky-400 ring-2 ring-sky-400" : "border-borde hover:border-white/40"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- foto recién sacada, en el navegador */}
                    <img src={f.url} alt={`Foto del segundo ${reloj(f.segundo)}`} className="aspect-video w-full object-contain" />
                    {elegida && <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-sky-400 text-[11px] font-bold text-black">✓</span>}
                  </button>
                  <div className="flex items-center justify-between gap-2 text-xs text-tenue">
                    <button type="button" className="font-mono hover:text-white" onClick={() => { if (video.current) video.current.currentTime = f.segundo; }}>{reloj(f.segundo)}</button>
                    {f.guardada ? <span className="text-emerald-300">En tu biblioteca</span> : <a className="text-acento underline" href={f.url} download={`${fuente?.nombre ?? "video"}-${reloj(f.segundo).replace(/[:.]/g, "-")}.png`}>Descargar</a>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
