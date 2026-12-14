"use client";
import Link from "next/link";
import { useState } from "react";
import type { AppCraft, GrupoCraft } from "@/lib/craft-web";
import { Aviso, AvisoTarjeta, Barra, Cargando, LineaFalta, faltanConGuardar, pedir, useGuardeAntes, useSondeo } from "./comun";
import { ruta } from "@/lib/web";

interface EstadoInstalacion {
  fase: "inactiva" | "descargando" | "verificando" | "descomprimiendo" | "lista" | "error";
  progreso: number;
  detalle: string;
}
interface Lanzamiento { version: string; fecha: string; url: string; notas: string }
type FilaApp = AppCraft & {
  release: string; instalada: string | null; versiones: string[]; ultima: Lanzamiento | null; instalacion: EstadoInstalacion | null; escritorio?: boolean;
  /** Falta un paso en la computadora para que abra (el comando que hay que correr). */
  falta?: string | null;
  /** Se puede abrir el programa de escritorio con un asistente al lado (Linux). */
  asistente?: boolean;
  /** Cuánto pesa la descarga del programa. */
  peso?: string;
  /** Un paso opcional para que funcione mejor, con el comando que hay que correr. */
  sugerencia?: { texto: string; comando: string } | null;
  /** Lo que se crea con este programa usa toda la tarjeta de video: abrirlo pide el aviso de siempre. */
  usaTarjeta?: boolean;
};

/** «0.25.0» > «0.24.1». */
const masNueva = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if ((x![i] ?? 0) !== (y![i] ?? 0)) return (x![i] ?? 0) > (y![i] ?? 0);
  return false;
};

const GRUPOS: GrupoCraft[] = ["Imagen y diseño", "Video y sonido", "Documentos", "3D y técnico"];
const instalando = (e: EstadoInstalacion | null) => !!e && ["descargando", "verificando", "descomprimiendo"].includes(e.fase);
/** 1,5 s mientras alguna app se instala; 30 s en reposo. */
export const intervaloMedia = (filas: { instalacion: EstadoInstalacion | null }[] | null) =>
  filas?.some((a) => instalando(a.instalacion)) ? 1500 : 30_000;

/** Media: las apps Craft con su interfaz original, instalables con un clic y abiertas dentro de Geeper. */
export function Media() {
  // Seguido sólo mientras algo se instala; en reposo, cada 30 s (por si llega una versión nueva).
  const { datos, error, recargar } = useSondeo<FilaApp[]>("/api/media", intervaloMedia);
  const [msg, setMsg] = useState<string | null>(null);

  const guarde = useGuardeAntes();
  const faltan = faltanConGuardar(guarde);
  async function escritorio(a: FilaApp, accion: "instalar" | "abrir") {
    setMsg(null);
    try {
      await pedir(`/api/media/${a.app}/escritorio`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion }) });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    await recargar();
  }

  async function enviar(a: FilaApp, cuerpo: { version?: string; usar?: string } = {}) {
    setMsg(null);
    try {
      await pedir(`/api/media/${a.app}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    await recargar();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Mis archivos</h1>
        <p className="mt-1 max-w-3xl text-sm text-tenue">
          Programas para fotos, video, documentos y 3D. Elige qué quieres hacer: cada uno se instala una vez y se abre a pantalla completa.
          Lo que guardes va a tu carpeta de Descargas. Son los programas de <a className="underline" href="https://github.com/storytold" target="_blank" rel="noreferrer">storytold</a>, con los menús en inglés.
        </p>
      </div>
      {error && <Aviso tipo="error">No se pudo leer la lista: {error}</Aviso>}
      {msg && <Aviso tipo="error">{msg}</Aviso>}
      {!datos && !error && <Cargando>Cargando las apps…</Cargando>}
      {/* Plegados: al llegar se ven cuatro tipos de tarea, no veinte programas. */}
      {datos && GRUPOS.map((g, i) => (
        <details key={g}>
          <summary className="mb-2 cursor-pointer font-medium"><h2 id={`grupo-${i}`} className="inline">{g}</h2></summary>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {datos.filter((a) => a.grupo === g).map((a) => (
              <li key={a.app} className="tarjeta flex flex-col gap-2 p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-medium">{a.accion}</h3>
                  <span className="text-xs text-tenue">{a.nombre} · como {a.comoA}</span>
                </div>
                <p className="text-sm">{a.que}</p>
                {a.paraGeeper && <p className="text-xs text-tenue">En Geeper: {a.paraGeeper}</p>}
                <div className="mt-auto space-y-2 pt-2">
                  {a.asistente && (
                    <button type="button" className="boton boton-primario" onClick={() => window.open(ruta(`/programa-chat?app=${a.app}`), `chat-${a.app}`, "width=480,height=760")}>
                      Abrir {a.nombre} con asistente
                    </button>
                  )}
                  {a.soloEscritorio && !a.escritorio ? (
                    <p className="text-xs text-tenue">
                      No tiene versión para el navegador.{" "}
                      <a className="underline" href={a.release} target="_blank" rel="noreferrer">Descargarla desde su página</a>
                    </p>
                  ) : a.soloEscritorio && instalando(a.instalacion) ? (
                    <>
                      <Barra valor={a.instalacion!.progreso} etiqueta={`Avance: instalando ${a.nombre}`} />
                      <p className="text-xs text-tenue" role="status">{a.instalacion!.detalle}</p>
                    </>
                  ) : a.soloEscritorio && a.instalada && a.falta ? (
                    <div className="space-y-1 text-xs">
                      <p className="text-amber-300">Ya está instalada, pero a esta computadora le falta una pieza para abrirla. Pídele a quien administra el equipo que corra esto una vez en una terminal:</p>
                      <code className="block select-all rounded bg-black/40 px-2 py-1">{a.falta}</code>
                      <button type="button" className="boton" onClick={() => void recargar()}>Ya lo hice, revisar otra vez</button>
                    </div>
                  ) : a.soloEscritorio && a.instalada ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {a.usaTarjeta && <div className="w-full"><AvisoTarjeta g={guarde} /></div>}
                      <button type="button" className="boton boton-primario" disabled={!!a.usaTarjeta && faltan.length > 0} aria-describedby={a.usaTarjeta && faltan.length ? guarde.idFalta : undefined} onClick={() => void escritorio(a, "abrir")}>Abrir {a.nombre}</button>
                      <span className="text-xs text-tenue">se abre en su propia ventana</span>
                      {a.usaTarjeta && <div className="w-full"><LineaFalta id={guarde.idFalta} faltan={faltan} /></div>}
                      <span className="ml-auto text-xs text-tenue">{a.instalada}</span>
                      {a.sugerencia && (
                        <div className="w-full space-y-1 text-xs">
                          <p className="text-tenue">{a.sugerencia.texto}</p>
                          <code className="block select-all rounded bg-black/40 px-2 py-1">{a.sugerencia.comando}</code>
                        </div>
                      )}
                    </div>
                  ) : a.soloEscritorio ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" className="boton" onClick={() => void escritorio(a, "instalar")}>Instalar ({a.version})</button>
                        <span className="text-xs text-tenue">{a.peso ?? "unos 20 MB"}</span>
                      </div>
                      <p className="text-xs text-tenue">No tiene versión para el navegador: se instala su programa oficial y se abre en su propia ventana.</p>
                    </>
                  ) : instalando(a.instalacion) ? (
                    <>
                      <Barra valor={a.instalacion!.progreso} etiqueta={`Avance: instalando ${a.nombre}`} />
                      <p className="text-xs text-tenue" role="status">{a.instalacion!.detalle}</p>
                    </>
                  ) : a.instalada ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/media/${a.app}`} className="boton boton-primario">Abrir {a.nombre}</Link>
                        <a href={ruta(`/craft/${a.app}/index.html`)} target="_blank" rel="noreferrer" className="text-xs text-tenue underline">en otra pestaña</a>
                        <span className="ml-auto text-xs text-tenue">{a.instalada}</span>
                      </div>
                      {a.ultima && masNueva(a.ultima.version, a.instalada) && (
                        <div className="flex flex-wrap items-center gap-2 rounded border border-sky-800 bg-sky-950/40 px-2 py-1.5 text-xs">
                          <span>Hay una versión nueva: <strong>{a.ultima.version}</strong> ({a.ultima.fecha})</span>
                          <a href={a.ultima.url} target="_blank" rel="noreferrer" className="underline">qué cambió</a>
                          <button type="button" className="boton ml-auto py-0.5 text-xs" onClick={() => void enviar(a, { version: a.ultima!.version })}>Actualizar</button>
                        </div>
                      )}
                      {a.versiones.filter((v) => v !== a.instalada).length > 0 && (
                        <p className="text-xs text-tenue">
                          ¿Algo no anda?{" "}
                          {a.versiones.filter((v) => v !== a.instalada).slice(0, 2).map((v) => (
                            <button key={v} type="button" className="mr-2 underline" onClick={() => void enviar(a, { usar: v })}>Volver a la {v}</button>
                          ))}
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className="boton" onClick={() => void enviar(a)}>Instalar ({a.version})</button>
                      <span className="text-xs text-tenue">entre 15 y 100 MB</span>
                    </div>
                  )}
                  {a.instalacion?.fase === "error" && <p className="text-xs text-red-300" role="alert">{a.instalada ? "No se actualizó" : "No se instaló"}: {a.instalacion.detalle}</p>}
                </div>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}

/** Una app Craft a pantalla completa, con una barra mínima para volver. */
export function AppCraftAbierta({ app, nombre, version }: { app: string; nombre: string; version: string | null }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#1b1b1b]">
      <div className="flex h-10 shrink-0 items-center gap-3 border-b border-borde bg-[#0f131a] px-3 text-sm">
        <Link href="/media" className="text-tenue hover:text-white">← Media</Link>
        <span className="font-medium">{nombre}</span>
        {version && <span className="text-xs text-tenue">{version}</span>}
        <span className="hidden text-xs text-tenue sm:inline">Guarda antes de salir: lo que no descargues se pierde.</span>
        <a href={ruta(`/craft/${app}/index.html`)} target="_blank" rel="noreferrer" className="ml-auto text-xs text-tenue underline">Abrir en otra pestaña</a>
      </div>
      {version ? (
        <iframe title={nombre} src={ruta(`/craft/${app}/index.html`)} className="w-full flex-1 border-0"
          allow="clipboard-read; clipboard-write; fullscreen" />
      ) : (
        <div className="m-auto max-w-md p-6 text-center text-sm">
          <p>{nombre} todavía no está instalada.</p>
          <Link href="/media" className="boton mt-3 inline-block">Ir a Media para instalarla</Link>
        </div>
      )}
    </div>
  );
}
