"use client";
/**
 * «Tus juegos de consola» (dentro de Juegos): subes la imagen de tu disco de PS2 y Geeper saca sus texturas y
 * sonidos para verlos, usarlos en un video o cambiarlos por los tuyos (lib/consola.ts).
 */
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { etapaSimple } from "@/lib/textos";
import { Aviso, Barra, Cargando, haceCuanto, pedir, segundos, useSondeo } from "./comun";
import { ruta } from "@/lib/web";

interface Meta {
  id: string; nombre: string; creado: string; estado: "abriendo" | "listo" | "fallido"; error?: string;
  serial?: string | null; texturas?: number; sonidos?: number; completo?: boolean;
}
interface TrabajoConsola { id: string; estado: string; etapa: string; progreso: number; error: string | null; creado: string; payload: { juego?: string } | null }
interface Lugar { archivo: string; offset: number }
interface Textura { id: string; ancho: number; alto: number; imagenes: number; vista: string; lugares: Lugar[] }
interface Sonido { id: string; segundos: number; frecuencia: number; nombre: string; vista: string; lugares: Lugar[] }
interface Indice { texturas: Textura[]; sonidos: Sonido[]; omitidas: number; limite: boolean; completo: boolean }

const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const enMarcha = (t: { estado: string }) => t.estado === "pendiente" || t.estado === "corriendo" || t.estado === "pausado";
const url = (id: string, ruta: string, descargar?: string) =>
  `/api/consola/${id}/archivo?${new URLSearchParams({ ruta, ...(descargar ? { descargar: "1", nombre: descargar } : {}) })}`;

const AVISO_PROPIO = "Sólo con juegos que tengas: usa la imagen de tu propio disco. Lo que saques es para ti; antes de publicarlo en un video, revisa que puedas usarlo.";

export function JuegosConsola() {
  const { datos, error, recargar } = useSondeo<{ juegos: Meta[]; trabajos: TrabajoConsola[] }>(
    "/api/consola", (d) => (d?.trabajos.some(enMarcha) ? 3000 : 30_000), undefined, { recordar: true });
  const [subida, setSubida] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);

  function subir(f: File) {
    setMsg(null);
    setSubida(0);
    const form = new FormData();
    form.append("archivo", f);
    const x = new XMLHttpRequest();
    x.open("POST", "/api/consola/subir");
    x.upload.onprogress = (ev) => ev.lengthComputable && setSubida(ev.loaded / ev.total);
    x.onload = () => {
      setSubida(null);
      try {
        const r = JSON.parse(x.responseText) as { juego?: string; error?: string };
        if (x.status >= 400 || !r.juego) setMsg(r.error ?? "No pude recibir el disco. Vuelve a intentar.");
      } catch {
        setMsg("No pude recibir el disco. Vuelve a intentar.");
      }
      void recargar();
    };
    x.onerror = () => {
      setSubida(null);
      setMsg("La subida se cortó. Revisa que Geeper siga abierto y vuelve a intentar.");
    };
    x.send(form);
  }

  const trabajoDe = (id: string) => datos?.trabajos.find((t) => t.payload?.juego === id);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm"><Link className="text-tenue underline" href="/juegos">Juegos</Link></p>
        <h1 className="text-xl font-semibold">Tus juegos de consola</h1>
        <p className="mt-1 max-w-3xl text-sm text-tenue">
          Sube la imagen de un disco de PlayStation 2 que tengas y Geeper saca sus texturas y sonidos. Puedes verlos, bajarlos para
          tus videos o cambiarlos por los tuyos y llevarte tus cambios. No usa la tarjeta de video y nada sale de esta computadora.
        </p>
      </div>
      {error && <Aviso tipo="error">No se pudo leer la lista: {error}</Aviso>}
      {!datos && !error && <Cargando>Cargando tus juegos de consola…</Cargando>}

      <section aria-labelledby="titulo-subir" className="tarjeta max-w-3xl space-y-3 p-4">
        <h2 id="titulo-subir" className="font-medium">Abrir un juego</h2>
        <p className="text-sm">Elige el archivo de tu disco (termina en .iso o .bin). Si todavía no lo tienes, cópialo de tu disco con un programa para hacer imágenes de discos.</p>
        <p className="text-xs text-tenue">{AVISO_PROPIO}</p>
        <input ref={entrada} type="file" accept=".iso,.bin,.img" className="sr-only" id="disco-consola"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) subir(f);
          }} />
        {subida === null
          ? <button type="button" className="boton boton-primario" onClick={() => entrada.current?.click()}>Elegir el disco</button>
          : (
            <div className="space-y-1" role="status">
              <p className="text-sm">Subiendo tu disco… {Math.round(subida * 100)} %</p>
              <Barra valor={subida} etiqueta="Avance de la subida del disco" />
            </div>
          )}
        {msg && <Aviso tipo="error">{msg}</Aviso>}
      </section>

      {datos && datos.juegos.length > 0 && (
        <section aria-labelledby="titulo-consola" className="space-y-2">
          <h2 id="titulo-consola" className="font-medium">Tus juegos abiertos</h2>
          <ul className="max-w-3xl space-y-2">
            {datos.juegos.map((j) => {
              const t = trabajoDe(j.id);
              return (
                <li key={j.id} className="tarjeta space-y-2 p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    {j.estado === "listo"
                      ? <Link className="font-medium underline" href={`/juegos/consola/${j.id}`}>{j.nombre}</Link>
                      : <span className="font-medium">{j.nombre}</span>}
                    <span className="ml-auto text-xs text-tenue">{haceCuanto(j.creado)}</span>
                  </div>
                  {j.estado === "listo" && (
                    <p className="text-xs text-tenue">{cuantos(j.texturas ?? 0, "textura", "texturas")} · {cuantos(j.sonidos ?? 0, "sonido", "sonidos")}</p>
                  )}
                  {j.estado === "abriendo" && t && enMarcha(t) && (
                    <>
                      <p className="text-xs text-sky-200" role="status">{etapaSimple(t.etapa, t.estado)}</p>
                      <Barra valor={t.progreso} etiqueta={`Avance de ${j.nombre}`} />
                    </>
                  )}
                  {j.estado === "abriendo" && t && !enMarcha(t) && t.estado !== "terminado" && (
                    <p className="text-xs text-amber-300">Se detuvo antes de terminar. Quítalo y súbelo otra vez.</p>
                  )}
                  {j.estado === "fallido" && <p className="text-xs text-red-300">No se pudo abrir: {j.error ?? "error desconocido"}</p>}
                  {j.estado !== "abriendo" || !t || !enMarcha(t) ? <Quitar id={j.id} nombre={j.nombre} alQuitar={recargar} /> : null}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function Quitar({ id, nombre, alQuitar }: { id: string; nombre: string; alQuitar: () => Promise<void> | void }) {
  const [error, setError] = useState<string | null>(null);
  async function quitar() {
    if (!confirm(`¿Quitar «${nombre}» de Geeper? Se borran la copia del disco y tus cambios. Tu archivo original no se toca.`)) return;
    setError(null);
    try {
      await pedir(`/api/consola/${id}`, { method: "DELETE" });
      await alQuitar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <div>
      <button type="button" className="boton text-xs" onClick={() => void quitar()}>Quitar de Geeper</button>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

const POR_PAGINA = 48;

export function JuegoConsola({ id }: { id: string }) {
  const { datos, error, recargar } = useSondeo<{ meta: Meta; indice: Indice | null; cambios: Record<string, string> }>(
    `/api/consola/${id}`, (d) => (d?.meta.estado === "abriendo" ? 3000 : 60_000));
  const [pestana, setPestana] = useState<"texturas" | "sonidos">("texturas");
  const [chicas, setChicas] = useState(false);
  const [soloMias, setSoloMias] = useState(false);
  const [cuantas, setCuantas] = useState(POR_PAGINA);
  const [version, setVersion] = useState(0);

  const texturas = useMemo(() => {
    const t = datos?.indice?.texturas ?? [];
    return t
      .filter((x) => chicas || (x.ancho >= 16 && x.alto >= 16))
      .filter((x) => !soloMias || datos?.cambios[x.id])
      .sort((a, b) => b.ancho * b.alto - a.ancho * a.alto);
  }, [datos, chicas, soloMias]);
  const sonidos = useMemo(() => {
    const s = datos?.indice?.sonidos ?? [];
    return s.filter((x) => !soloMias || datos?.cambios[x.id]).sort((a, b) => b.segundos - a.segundos);
  }, [datos, soloMias]);

  if (error) return <Aviso tipo="error">No se pudo abrir el juego: {error}</Aviso>;
  if (!datos) return <Cargando>Abriendo tu juego…</Cargando>;
  const { meta, indice, cambios } = datos;
  const nCambios = Object.keys(cambios).length;
  const alCambiar = async () => {
    setVersion((v) => v + 1);
    await recargar();
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm"><Link className="text-tenue underline" href="/juegos/consola">Tus juegos de consola</Link></p>
        <h1 className="text-xl font-semibold">{meta.nombre}</h1>
        {indice && <p className="mt-1 text-sm text-tenue">{cuantos(indice.texturas.length, "textura", "texturas")} y {cuantos(indice.sonidos.length, "sonido", "sonidos")}.</p>}
      </div>
      {meta.estado === "abriendo" && <Aviso>Todavía se está abriendo. El avance está en <Link className="underline" href="/juegos/consola">Tus juegos de consola</Link>.</Aviso>}
      {meta.estado === "fallido" && <Aviso tipo="error">No se pudo abrir: {meta.error}</Aviso>}
      {indice && !indice.completo && <Aviso tipo="alerta">La imagen del disco parece incompleta: puede que falten texturas o sonidos. Si puedes, cópiala otra vez de tu disco.</Aviso>}
      {indice && indice.texturas.length + indice.sonidos.length === 0 && (
        <Aviso tipo="alerta">No encontré texturas ni sonidos que Geeper sepa leer. Muchos juegos los guardan comprimidos o a su manera, y esos todavía no se pueden abrir.</Aviso>
      )}
      {indice?.limite && <Aviso>Este juego tiene muchísimas piezas: muestro las primeras 50 000.</Aviso>}

      {indice && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Qué ver" className="flex gap-1">
              <button type="button" className={`boton ${pestana === "texturas" ? "boton-primario" : ""}`} aria-pressed={pestana === "texturas"} onClick={() => { setPestana("texturas"); setCuantas(POR_PAGINA); }}>Texturas</button>
              <button type="button" className={`boton ${pestana === "sonidos" ? "boton-primario" : ""}`} aria-pressed={pestana === "sonidos"} onClick={() => { setPestana("sonidos"); setCuantas(POR_PAGINA); }}>Sonidos</button>
            </div>
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={soloMias} onChange={(e) => setSoloMias(e.target.checked)} /> Sólo las que cambié</label>
            {pestana === "texturas" && <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={chicas} onChange={(e) => setChicas(e.target.checked)} /> Mostrar también las muy chicas</label>}
            {nCambios > 0 && (
              <a className="boton boton-primario ml-auto" href={ruta(`/api/consola/${id}/archivo?que=zip`)}>Descargar mis cambios ({nCambios})</a>
            )}
          </div>
          <p className="max-w-3xl text-xs text-tenue">
            Para cambiar una pieza sube tu versión: Geeper la ajusta sola al tamaño de la textura o al largo del sonido original. El
            disco no se toca; tus cambios se descargan aparte, con la misma estructura de carpetas del disco.
          </p>

          {pestana === "texturas" && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {texturas.slice(0, cuantas).map((t) => (
                <PiezaTextura key={t.id} juego={id} t={t} cambio={cambios[t.id]} version={version} alCambiar={alCambiar} />
              ))}
            </ul>
          )}
          {pestana === "sonidos" && (
            <ul className="max-w-3xl space-y-2">
              {sonidos.slice(0, cuantas).map((s) => (
                <PiezaSonido key={s.id} juego={id} s={s} cambio={cambios[s.id]} version={version} alCambiar={alCambiar} />
              ))}
            </ul>
          )}
          {(pestana === "texturas" ? texturas.length : sonidos.length) > cuantas && (
            <button type="button" className="boton" onClick={() => setCuantas((n) => n + POR_PAGINA)}>
              Ver más ({(pestana === "texturas" ? texturas.length : sonidos.length) - cuantas} más)
            </button>
          )}
          {pestana === "texturas" && !texturas.length && <p className="text-sm text-tenue">No hay texturas para mostrar con estos filtros.</p>}
          {pestana === "sonidos" && !sonidos.length && <p className="text-sm text-tenue">No hay sonidos para mostrar.</p>}
        </>
      )}
    </div>
  );
}

/** Subir tu versión de una pieza o volver a la original. */
function useCambiar(juego: string, pieza: string, alCambiar: () => Promise<void>) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function poner(f: File) {
    setError(null);
    setOcupado(true);
    try {
      const form = new FormData();
      form.append("archivo", f);
      const r = await fetch(`/api/consola/${juego}/pieza/${pieza}`, { method: "POST", body: form });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(j.error ?? "No se pudo cambiar");
      await alCambiar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  async function quitar() {
    setError(null);
    setOcupado(true);
    try {
      await pedir(`/api/consola/${juego}/pieza/${pieza}`, { method: "DELETE" });
      await alCambiar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  return { ocupado, error, poner, quitar };
}

function BotonSubir({ etiqueta, accept, ocupado, alElegir, descripcion }: { etiqueta: string; accept: string; ocupado: boolean; alElegir: (f: File) => void; descripcion: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" accept={accept} className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) alElegir(f);
        }} />
      <button type="button" className="boton text-xs" disabled={ocupado} aria-label={descripcion} onClick={() => ref.current?.click()}>
        {ocupado ? "Poniendo…" : etiqueta}
      </button>
    </>
  );
}

function PiezaTextura({ juego, t, cambio, version, alCambiar }: { juego: string; t: Textura; cambio?: string; version: number; alCambiar: () => Promise<void> }) {
  const c = useCambiar(juego, t.id, alCambiar);
  const vista = cambio ?? t.vista;
  const nombre = `textura-${t.id}-${t.ancho}x${t.alto}`;
  return (
    <li className="tarjeta flex flex-col overflow-hidden">
      <div className="flex aspect-square items-center justify-center bg-[repeating-conic-gradient(#1e293b_0_25%,#0f172a_0_50%)] bg-[length:16px_16px] p-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- archivo local del juego */}
        <img src={`${url(juego, vista)}&v=${version}`} alt={`Textura de ${t.ancho} por ${t.alto}${cambio ? ", con tu versión" : ""}`}
          className="max-h-full max-w-full object-contain [image-rendering:pixelated]" style={{ minWidth: Math.min(96, t.ancho * 4) }} loading="lazy" />
      </div>
      <div className="space-y-1 p-2 text-xs">
        <p>
          {t.ancho} × {t.alto}
          {t.lugares.length > 1 ? <span className="text-tenue"> · en {t.lugares.length} lugares</span> : null}
          {cambio ? <span className="ml-1 rounded bg-emerald-800 px-1">tu versión</span> : null}
        </p>
        <div className="flex flex-wrap gap-1">
          <a className="boton text-xs" href={url(juego, vista, nombre)} aria-label={`Descargar la textura ${t.ancho} por ${t.alto}`}>Descargar</a>
          <BotonSubir etiqueta="Cambiar" accept="image/*" ocupado={c.ocupado} alElegir={(f) => void c.poner(f)} descripcion={`Cambiar la textura ${t.ancho} por ${t.alto} por una imagen tuya`} />
          {cambio && <button type="button" className="boton text-xs" disabled={c.ocupado} onClick={() => void c.quitar()}>Volver a la original</button>}
        </div>
        {c.error && <p className="text-red-300" role="alert">{c.error}</p>}
      </div>
    </li>
  );
}

function PiezaSonido({ juego, s, cambio, version, alCambiar }: { juego: string; s: Sonido; cambio?: string; version: number; alCambiar: () => Promise<void> }) {
  const c = useCambiar(juego, s.id, alCambiar);
  const vista = cambio ?? s.vista;
  const titulo = s.nombre.trim() || `Sonido ${s.id.slice(1)}`;
  return (
    <li className="tarjeta space-y-2 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{titulo}</span>
        <span className="text-xs text-tenue">{segundos(s.segundos)}{s.lugares.length > 1 ? ` · en ${s.lugares.length} lugares` : ""}</span>
        {cambio ? <span className="rounded bg-emerald-800 px-1 text-xs">tu versión</span> : null}
      </div>
      <audio controls preload="none" src={`${url(juego, vista)}&v=${version}`} className="w-full" aria-label={`Escuchar ${titulo}`} />
      <div className="flex flex-wrap gap-1">
        <a className="boton text-xs" href={url(juego, vista, `sonido-${titulo}`)}>Descargar</a>
        <BotonSubir etiqueta="Cambiar por el mío" accept="audio/*" ocupado={c.ocupado} alElegir={(f) => void c.poner(f)} descripcion={`Cambiar ${titulo} por un audio tuyo`} />
        {cambio && <button type="button" className="boton text-xs" disabled={c.ocupado} onClick={() => void c.quitar()}>Volver al original</button>}
      </div>
      <p className="text-xs text-tenue">Si tu audio es más largo, Geeper lo corta al largo del original con un final suave.</p>
      {c.error && <p className="text-red-300" role="alert">{c.error}</p>}
    </li>
  );
}
