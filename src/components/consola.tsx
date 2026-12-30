"use client";
/**
 * «Tus juegos de consola» (dentro de Juegos): subes la imagen de tu disco de PS2 y Geeper saca sus texturas y
 * sonidos para verlos, usarlos en un video o cambiarlos por los tuyos (lib/consola.ts).
 */
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useEtapaSimple, useFraseServidor } from "@/i18n/textos";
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

const enMarcha = (t: { estado: string }) => t.estado === "pendiente" || t.estado === "corriendo" || t.estado === "pausado";
const url = (id: string, ruta: string, descargar?: string) =>
  `/api/consola/${id}/archivo?${new URLSearchParams({ ruta, ...(descargar ? { descargar: "1", nombre: descargar } : {}) })}`;

export function JuegosConsola() {
  const tr = useTranslations("escenas.consola");
  const etapaSimple = useEtapaSimple();
  const fr = useFraseServidor();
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
        if (x.status >= 400 || !r.juego) setMsg(r.error ?? tr("errorRecibir"));
      } catch {
        setMsg(tr("errorRecibir"));
      }
      void recargar();
    };
    x.onerror = () => {
      setSubida(null);
      setMsg(tr("subidaCortada"));
    };
    x.send(form);
  }

  const trabajoDe = (id: string) => datos?.trabajos.find((t) => t.payload?.juego === id);

  function juegosAbiertos() {
    return (
      datos && datos.juegos.length > 0 && (
        <section aria-labelledby="titulo-consola" className="space-y-2">
          <h2 id="titulo-consola" className="font-medium">{tr("abiertos")}</h2>
          <ul className="space-y-2">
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
                    <p className="text-xs text-tenue">{tr("texturas", { n: j.texturas ?? 0 })} · {tr("sonidos", { n: j.sonidos ?? 0 })}</p>
                  )}
                  {j.estado === "abriendo" && t && enMarcha(t) && (
                    <>
                      <p className="text-xs text-sky-200" role="status">{etapaSimple(t.etapa, t.estado)}</p>
                      <Barra valor={t.progreso} etiqueta={tr("avanceDe", { nombre: j.nombre })} />
                    </>
                  )}
                  {j.estado === "abriendo" && t && !enMarcha(t) && t.estado !== "terminado" && (
                    <p className="text-xs text-amber-300">{tr("seDetuvo")}</p>
                  )}
                  {j.estado === "fallido" && <p className="text-xs text-red-300">{tr("noAbrio", { error: j.error ? fr(j.error, true) : tr("errorDesconocido") })}</p>}
                  {j.estado !== "abriendo" || !t || !enMarcha(t) ? <Quitar id={j.id} nombre={j.nombre} alQuitar={recargar} /> : null}
                </li>
              );
            })}
          </ul>
        </section>
      )
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm"><Link className="text-tenue underline" href="/juegos">{tr("volver")}</Link></p>
        <h1 className="titulo-pagina">{tr("titulo")}</h1>
        <p className="mt-1 max-w-3xl text-sm text-tenue">
          {tr("intro")}
        </p>
      </div>
      {error && <Aviso tipo="error">{tr("errorLista", { error })}</Aviso>}
      {!datos && !error && <Cargando>{tr("cargando")}</Cargando>}

      <section aria-labelledby="titulo-subir" className="tarjeta space-y-3 p-4">
        <h2 id="titulo-subir" className="font-medium">{tr("abrirJuego")}</h2>
        <p className="text-sm">{tr("elegirArchivo")}</p>
        <p className="text-xs text-tenue">{tr("avisoPropio")}</p>
        <input ref={entrada} type="file" accept=".iso,.bin,.img" className="sr-only" id="disco-consola" tabIndex={-1} aria-label={tr("elegirDisco")}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) subir(f);
          }} />
        {subida === null
          ? <button type="button" className="boton boton-primario" onClick={() => entrada.current?.click()}>{tr("elegirDisco")}</button>
          : (
            <div className="space-y-1" role="status">
              <p className="text-sm">{tr("subiendo", { pct: Math.round(subida * 100) })}</p>
              <Barra valor={subida} etiqueta={tr("avanceSubida")} />
            </div>
          )}
        {msg && <Aviso tipo="error">{msg}</Aviso>}
      </section>

      {juegosAbiertos()}
    </div>
  );
}

function Quitar({ id, nombre, alQuitar }: { id: string; nombre: string; alQuitar: () => Promise<void> | void }) {
  const tr = useTranslations("escenas.consola");
  const [error, setError] = useState<string | null>(null);
  async function quitar() {
    if (!confirm(tr("confirmarQuitar", { nombre }))) return;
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
      <button type="button" className="boton text-xs" onClick={() => void quitar()}>{tr("quitar")}</button>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

const POR_PAGINA = 48;

export function JuegoConsola({ id }: { id: string }) {
  const tr = useTranslations("escenas.consola");
  const fr = useFraseServidor();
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

  if (error) return <Aviso tipo="error">{tr("errorJuego", { error })}</Aviso>;
  if (!datos) return <Cargando>{tr("abriendoJuego")}</Cargando>;
  const { meta, indice, cambios } = datos;
  const nCambios = Object.keys(cambios).length;
  const alCambiar = async () => {
    setVersion((v) => v + 1);
    await recargar();
  };

  const visorJuego = function () {
    return (
      indice && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label={tr("queVer")} className="flex gap-1">
              <button type="button" className={`boton ${pestana === "texturas" ? "boton-primario" : ""}`} aria-pressed={pestana === "texturas"} onClick={() => { setPestana("texturas"); setCuantas(POR_PAGINA); }}>{tr("pestanaTexturas")}</button>
              <button type="button" className={`boton ${pestana === "sonidos" ? "boton-primario" : ""}`} aria-pressed={pestana === "sonidos"} onClick={() => { setPestana("sonidos"); setCuantas(POR_PAGINA); }}>{tr("pestanaSonidos")}</button>
            </div>
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={soloMias} onChange={(e) => setSoloMias(e.target.checked)} /> {tr("soloMias")}</label>
            {pestana === "texturas" && <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={chicas} onChange={(e) => setChicas(e.target.checked)} /> {tr("mostrarChicas")}</label>}
            {nCambios > 0 && (
              <a className="boton boton-primario ml-auto" href={ruta(`/api/consola/${id}/archivo?que=zip`)}>{tr("descargarCambios", { n: nCambios })}</a>
            )}
          </div>
          <p className="max-w-3xl text-xs text-tenue">
            {tr("comoCambiar")}
          </p>

          {pestana === "texturas" && (
            <ul className="rejilla-miniaturas gap-3">
              {texturas.slice(0, cuantas).map((t) => (
                <PiezaTextura key={t.id} juego={id} t={t} cambio={cambios[t.id]} version={version} alCambiar={alCambiar} />
              ))}
            </ul>
          )}
          {pestana === "sonidos" && (
            <ul className="space-y-2">
              {sonidos.slice(0, cuantas).map((s) => (
                <PiezaSonido key={s.id} juego={id} s={s} cambio={cambios[s.id]} version={version} alCambiar={alCambiar} />
              ))}
            </ul>
          )}
          {(pestana === "texturas" ? texturas.length : sonidos.length) > cuantas && (
            <button type="button" className="boton" onClick={() => setCuantas((n) => n + POR_PAGINA)}>
              {tr("verMas", { n: (pestana === "texturas" ? texturas.length : sonidos.length) - cuantas })}
            </button>
          )}
          {pestana === "texturas" && !texturas.length && <p className="text-sm text-tenue">{tr("sinTexturas")}</p>}
          {pestana === "sonidos" && !sonidos.length && <p className="text-sm text-tenue">{tr("sinSonidos")}</p>}
        </>
      )
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm"><Link className="text-tenue underline" href="/juegos/consola">{tr("titulo")}</Link></p>
        <h1 className="titulo-pagina">{meta.nombre}</h1>
        {indice && <p className="mt-1 text-sm text-tenue">{tr("textura_y_sonido", { texturas: indice.texturas.length, sonidos: indice.sonidos.length })}</p>}
      </div>
      {meta.estado === "abriendo" && <Aviso>{tr.rich("todaviaAbriendo", { a: (c) => <Link className="underline" href="/juegos/consola">{c}</Link> })}</Aviso>}
      {meta.estado === "fallido" && <Aviso tipo="error">{tr("noAbrio", { error: fr(meta.error ?? "", true) })}</Aviso>}
      {indice && !indice.completo && <Aviso tipo="alerta">{tr("incompleta")}</Aviso>}
      {indice && indice.texturas.length + indice.sonidos.length === 0 && (
        <Aviso tipo="alerta">{tr("nadaLegible")}</Aviso>
      )}
      {indice?.limite && <Aviso>{tr("muchasPiezas")}</Aviso>}

      {visorJuego()}
    </div>
  );
}

/** Subir tu versión de una pieza o volver a la original. */
function useCambiar(juego: string, pieza: string, alCambiar: () => Promise<void>) {
  const tr = useTranslations("escenas.consola");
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
      if (!r.ok) throw new Error(j.error ?? tr("errorCambiar"));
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
  const tr = useTranslations("escenas.consola");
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
        {ocupado ? tr("poniendo") : etiqueta}
      </button>
    </>
  );
}

function PiezaTextura({ juego, t, cambio, version, alCambiar }: { juego: string; t: Textura; cambio?: string; version: number; alCambiar: () => Promise<void> }) {
  const tr = useTranslations("escenas.consola");
  const c = useCambiar(juego, t.id, alCambiar);
  const vista = cambio ?? t.vista;
  const nombre = `textura-${t.id}-${t.ancho}x${t.alto}`;
  return (
    <li className="tarjeta flex flex-col overflow-hidden">
      <div className="flex aspect-square items-center justify-center bg-[repeating-conic-gradient(#1e293b_0_25%,#0f172a_0_50%)] bg-[length:16px_16px] p-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- archivo local del juego */}
        <img src={`${url(juego, vista)}&v=${version}`} alt={tr(cambio ? "texturaAltTuya" : "texturaAlt", { ancho: t.ancho, alto: t.alto })}
          className="max-h-full max-w-full object-contain [image-rendering:pixelated]" style={{ minWidth: Math.min(96, t.ancho * 4) }} loading="lazy" />
      </div>
      <div className="space-y-1 p-2 text-xs">
        <p>
          {t.ancho} × {t.alto}
          {t.lugares.length > 1 ? <span className="text-tenue"> · {tr("enLugares", { n: t.lugares.length })}</span> : null}
          {cambio ? <span className="ml-1 rounded bg-emerald-800 px-1">{tr("tuVersion")}</span> : null}
        </p>
        <div className="flex flex-wrap gap-1">
          <a className="boton text-xs" href={url(juego, vista, nombre)} aria-label={tr("descargarTextura", { ancho: t.ancho, alto: t.alto })}>{tr("descargar")}</a>
          <BotonSubir etiqueta={tr("cambiar")} accept="image/*" ocupado={c.ocupado} alElegir={(f) => void c.poner(f)} descripcion={tr("cambiarTextura", { ancho: t.ancho, alto: t.alto })} />
          {cambio && <button type="button" className="boton text-xs" disabled={c.ocupado} onClick={() => void c.quitar()}>{tr("volverOriginalF")}</button>}
        </div>
        {c.error && <p className="text-red-300" role="alert">{c.error}</p>}
      </div>
    </li>
  );
}

function PiezaSonido({ juego, s, cambio, version, alCambiar }: { juego: string; s: Sonido; cambio?: string; version: number; alCambiar: () => Promise<void> }) {
  const tr = useTranslations("escenas.consola");
  const c = useCambiar(juego, s.id, alCambiar);
  const vista = cambio ?? s.vista;
  const titulo = s.nombre.trim() || tr("sonidoN", { id: s.id.slice(1) });
  return (
    <li className="tarjeta space-y-2 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{titulo}</span>
        <span className="text-xs text-tenue">{segundos(s.segundos)}{s.lugares.length > 1 ? ` · ${tr("enLugares", { n: s.lugares.length })}` : ""}</span>
        {cambio ? <span className="rounded bg-emerald-800 px-1 text-xs">{tr("tuVersion")}</span> : null}
      </div>
      <audio controls preload="none" src={`${url(juego, vista)}&v=${version}`} className="w-full" aria-label={tr("escuchar", { titulo })} />
      <div className="flex flex-wrap gap-1">
        <a className="boton text-xs" href={url(juego, vista, tr("nombreArchivoSonido", { titulo }))}>{tr("descargar")}</a>
        <BotonSubir etiqueta={tr("cambiarPorMio")} accept="audio/*" ocupado={c.ocupado} alElegir={(f) => void c.poner(f)} descripcion={tr("cambiarSonido", { titulo })} />
        {cambio && <button type="button" className="boton text-xs" disabled={c.ocupado} onClick={() => void c.quitar()}>{tr("volverOriginalM")}</button>}
      </div>
      <p className="text-xs text-tenue">{tr("audioLargo")}</p>
      {c.error && <p className="text-red-300" role="alert">{c.error}</p>}
    </li>
  );
}
