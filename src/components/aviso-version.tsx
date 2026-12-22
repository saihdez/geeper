"use client";
/**
 * Aviso flotante «Hay una versión nueva de Geeper», en todas las páginas, con «Actualizar» de un clic.
 * - App instalada (Windows, macOS, Linux): sale cuando la versión nueva ya está bajada; el clic cierra Geeper, la
 *   instala y lo vuelve a abrir (src/lib/actualizar-app.ts, escritorio/main.ts).
 * - Geeper en vivo: sale cuando llegaron cambios al repo; el clic los trae y recarga (src/lib/actualizar-geeper.ts).
 *   Sólo en la PC donde corre Geeper (lib/solo-pc.ts).
 * - macOS, abierto desde la descarga o el .dmg: el clic lo pasa a Aplicaciones, y desde ahí se actualiza.
 * El de la app sale también en la web y en el teléfono: actualiza el Geeper de la PC. «Más tarde» lo guarda hasta la próxima versión o hasta volver a abrir Geeper.
 */
import { useLocale } from "next-intl";
import { useState } from "react";
import type { EstadoApp } from "@/lib/actualizar-app";
import type { EstadoActualizacion } from "@/lib/actualizar-geeper";
import { aplicarEnVivo } from "./actualizar-geeper";
import { pedir, useSondeo } from "./comun";

const TEXTOS = {
  es: {
    titulo: "Hay una versión nueva de Geeper",
    app: (v: string) => `La versión ${v} está lista. Geeper se cierra y vuelve a abrir solo; tus proyectos no se tocan.`,
    vivo: (n: number, reinicia: boolean) => `${n === 1 ? "Llegó 1 cambio." : `Llegaron ${n} cambios.`} ${reinicia ? "Geeper se reinicia solo en unos segundos." : "La página se recarga sola."}`,
    clave: "Linux te va a pedir la contraseña del equipo.",
    moverTitulo: "Pasa Geeper a Aplicaciones",
    mover: "Así puede actualizarse. Se cierra y vuelve a abrir solo; tus proyectos no se tocan.",
    moverBoton: "Pasar a Aplicaciones",
    sinVolver: "Geeper todavía no volvió con la versión nueva. Ábrelo en la computadora y recarga esta página.",
    tareas: "Hay tareas en marcha: si actualizas ahora, se detienen y tendrás que volver a lanzarlas.",
    actualizar: "Actualizar",
    actualizando: "Actualizando…",
    masTarde: "Más tarde",
    listoCerrar: "Listo. Cierra Geeper y vuelve a abrirlo para usar la versión nueva.",
  },
  en: {
    titulo: "There's a new version of Geeper",
    app: (v: string) => `Version ${v} is ready. Geeper closes and opens again by itself; your projects stay as they are.`,
    vivo: (n: number, reinicia: boolean) => `${n === 1 ? "1 change arrived." : `${n} changes arrived.`} ${reinicia ? "Geeper restarts by itself in a few seconds." : "The page reloads by itself."}`,
    clave: "Linux will ask for your computer's password.",
    moverTitulo: "Move Geeper to Applications",
    mover: "That lets it update. It closes and opens again by itself; your projects stay as they are.",
    moverBoton: "Move to Applications",
    sinVolver: "Geeper hasn't come back with the new version yet. Open it on the computer and reload this page.",
    tareas: "Tasks are running: if you update now, they stop and you'll have to start them again.",
    actualizar: "Update",
    actualizando: "Updating…",
    masTarde: "Later",
    listoCerrar: "Done. Close Geeper and open it again to use the new version.",
  },
};
type Textos = (typeof TEXTOS)[keyof typeof TEXTOS];

const CLAVE = "geeper.version.despues";
const leerDespues = () => {
  try {
    return sessionStorage.getItem(CLAVE);
  } catch {
    return null;
  }
};

/** `id`: qué versión es (lo que se guarda con «Más tarde»). `alActualizar` devuelve un texto si queda algo por hacer. */
function Tarjeta({ t, id, titulo = t.titulo, boton = t.actualizar, detalle, alerta, alActualizar }: { t: Textos; id: string; titulo?: string; boton?: string; detalle: string; alerta?: string; alActualizar: () => Promise<string | null> }) {
  const [despues, setDespues] = useState(leerDespues);
  const [ocupado, setOcupado] = useState(false);
  const [listo, setListo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (despues === id) return null;

  async function actualizar() {
    setError(null);
    setOcupado(true);
    try {
      const queda = await alActualizar();
      if (queda) {
        setListo(queda);
        setOcupado(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setOcupado(false);
    }
  }
  function posponer() {
    setDespues(id);
    try {
      sessionStorage.setItem(CLAVE, id);
    } catch {
      /* sin almacenamiento: se guarda sólo mientras dure la página */
    }
  }

  return (
    <aside aria-label={titulo} className="aviso-version fixed right-4 top-16 z-40 w-[min(22rem,calc(100vw-2rem))] space-y-2 rounded-xl border border-borde bg-panel p-4 text-sm shadow-2xl">
      <div role="status" className="space-y-2">
        <p className="font-semibold">{titulo}</p>
        <p className="text-tenue">{listo ?? detalle}</p>
        {alerta && !listo && <p className="text-amber-300">{alerta}</p>}
      </div>
      {error && <p role="alert" className="text-red-400">{error}</p>}
      <div className="flex justify-end gap-2 pt-1">
        {!ocupado && <button type="button" className="boton" onClick={posponer}>{t.masTarde}</button>}
        {!listo && (
          <button type="button" className="boton boton-primario" disabled={ocupado} onClick={() => void actualizar()}>
            {ocupado ? t.actualizando : boton}
          </button>
        )}
      </div>
    </aside>
  );
}

const API_APP = "/api/escritorio/actualizacion";
const pedirApp = (accion: "instalar" | "mover") => pedir(API_APP, { method: "POST", body: JSON.stringify({ accion }) });

/** Desde un navegador la página sigue abierta mientras Geeper se reinstala: recarga cuando vuelve con `version`. */
async function esperarVersion(version: string, t: Textos): Promise<never> {
  const limite = Date.now() + 5 * 60_000;
  while (Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 3000));
    const e = await pedir<EstadoApp>(API_APP).catch(() => null);
    if (e?.version === version) {
      location.reload();
      return new Promise<never>(() => {});
    }
  }
  throw new Error(t.sinVolver);
}

function AvisoApp({ t, version, pideClave, mover }: { t: Textos; version: string; pideClave?: boolean; mover?: boolean }) {
  const { datos } = useSondeo<{ trabajos: { estado: string }[] }>("/api/trabajos/activos", 10_000, ["trabajos"]);
  const enMarcha = datos?.trabajos.some((x) => x.estado === "pendiente" || x.estado === "corriendo");
  const alerta = enMarcha ? t.tareas : undefined;
  if (mover) {
    return (
      <Tarjeta t={t} id="mover" titulo={t.moverTitulo} boton={t.moverBoton} detalle={t.mover} alerta={alerta}
        alActualizar={async () => {
          await pedirApp("mover");
          return null; // Geeper se está cerrando.
        }} />
    );
  }
  return (
    <Tarjeta t={t} id={version} detalle={pideClave ? `${t.app(version)} ${t.clave}` : t.app(version)} alerta={alerta}
      alActualizar={async () => {
        await pedirApp("instalar");
        return esperarVersion(version, t);
      }} />
  );
}

function AvisoEnVivo({ t }: { t: Textos }) {
  const { datos } = useSondeo<EstadoActualizacion>("/api/actualizar-geeper", 5 * 60_000);
  // Mientras se actualiza el estado vuelve a cero: se conserva lo último para no quitar la tarjeta a medias.
  const [visto, setVisto] = useState<EstadoActualizacion | null>(null);
  if (datos?.puede && datos.cuantas > 0 && datos !== visto) setVisto(datos);
  const id = visto?.novedades[0]?.hash;
  if (!visto || !id) return null;
  return (
    <Tarjeta key={id} t={t} id={id} detalle={t.vivo(visto.cuantas, visto.reinicia)}
      alActualizar={async () => ((await aplicarEnVivo()) === "cerrar" ? t.listoCerrar : null)} />
  );
}

export function AvisoVersion() {
  const t = TEXTOS[useLocale().startsWith("en") ? "en" : "es"];
  const { datos } = useSondeo<EstadoApp>(API_APP, (d) => (d && !d.disponible ? 60 * 60_000 : 60_000));
  // Sin datos no se dibuja nada, así que `location` sólo se lee en el navegador.
  if (!datos) return null;
  const enEstaPc = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if (!datos.disponible) return enEstaPc ? <AvisoEnVivo t={t} /> : null;
  // Lo que se contesta en la pantalla de la PC (la contraseña, pasarlo a Aplicaciones) no se ofrece desde otro equipo.
  if (!enEstaPc && (datos.mover || datos.pideClave)) return null;
  if (datos.mover) return <AvisoApp t={t} version={datos.version ?? ""} mover />;
  return datos.sePuede && datos.fase === "lista" && datos.nueva ? <AvisoApp key={datos.nueva} t={t} version={datos.nueva} pideClave={datos.pideClave} /> : null;
}
