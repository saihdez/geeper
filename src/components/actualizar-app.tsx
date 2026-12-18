"use client";
/**
 * Configuración → Actualizaciones → «Geeper»: la versión instalada, «Buscar ahora» y «Reiniciar y actualizar»
 * para la app de escritorio (src/lib/actualizar-app.ts). En Geeper en vivo muestra los cambios nuevos del repo
 * (src/lib/actualizar-geeper.ts) con «Buscar ahora» y «Actualizar ahora». En la web no se muestra.
 */
import { useLocale } from "next-intl";
import { useState } from "react";
import type { EstadoApp } from "@/lib/actualizar-app";
import type { EstadoActualizacion, ResultadoActualizar } from "@/lib/actualizar-geeper";
import { esperarYRecargar } from "./actualizar-geeper";
import { pedir, useSondeo } from "./comun";
import { BOTON, Caja, Fila } from "./media-piezas";

const TEXTOS = {
  es: {
    titulo: "Geeper",
    version: (v: string) => `Tienes la versión ${v}.`,
    sinCanal: "Esta instalación no se actualiza sola. Para tener la versión nueva, instálala encima: tus proyectos no se tocan.",
    alDia: "Estás al día.",
    revisado: (f: string) => `Revisado ${f}.`,
    buscando: "Buscando una versión nueva…",
    bajando: (v: string, p: number | null) => `Bajando la versión ${v}${p ? ` (${p} %)` : ""}. Puedes seguir trabajando.`,
    lista: (v: string) => `La versión ${v} está lista. Al reiniciar, Geeper se cierra y vuelve a abrir solo; tus proyectos no se tocan.`,
    fallo: "No se pudo mirar si hay una versión nueva. Revisa la conexión a internet y vuelve a intentarlo.",
    buscar: "Buscar ahora",
    instalar: "Reiniciar y actualizar",
    reiniciando: "Reiniciando…",
    vivoAlDia: "Tienes los últimos cambios de Geeper.",
    vivoHay: (n: number) => (n === 1 ? "Hay 1 cambio nuevo para Geeper." : `Hay ${n} cambios nuevos para Geeper.`),
    vivoAyuda: (reinicia: boolean) => (reinicia ? "Al actualizar, Geeper se reinicia solo en unos segundos." : "Al actualizar, la página se recarga sola."),
    vivoMas: (n: number) => `y ${n} más`,
    actualizar: "Actualizar ahora",
    actualizando: "Actualizando…",
    listoCerrar: "Listo. Cierra Geeper y vuelve a abrirlo para usar la versión nueva.",
  },
  en: {
    titulo: "Geeper",
    version: (v: string) => `You have version ${v}.`,
    sinCanal: "This install doesn't update itself. To get the new version, install it on top: your projects stay as they are.",
    alDia: "You're up to date.",
    revisado: (f: string) => `Checked ${f}.`,
    buscando: "Looking for a new version…",
    bajando: (v: string, p: number | null) => `Downloading version ${v}${p ? ` (${p}%)` : ""}. You can keep working.`,
    lista: (v: string) => `Version ${v} is ready. Restarting closes Geeper and opens it again; your projects stay as they are.`,
    fallo: "Couldn't check for a new version. Check your internet connection and try again.",
    buscar: "Check now",
    instalar: "Restart and update",
    reiniciando: "Restarting…",
    vivoAlDia: "You have the latest Geeper changes.",
    vivoHay: (n: number) => (n === 1 ? "There is 1 new change for Geeper." : `There are ${n} new changes for Geeper.`),
    vivoAyuda: (reinicia: boolean) => (reinicia ? "Updating restarts Geeper by itself in a few seconds." : "Updating reloads the page by itself."),
    vivoMas: (n: number) => `and ${n} more`,
    actualizar: "Update now",
    actualizando: "Updating…",
    listoCerrar: "Done. Close Geeper and open it again to use the new version.",
  },
};

type Textos = (typeof TEXTOS)[keyof typeof TEXTOS];

/** Geeper en vivo: los cambios nuevos que llegaron al repo, y aplicarlos con un toque. */
function ActualizarEnVivo({ t, idioma }: { t: Textos; idioma: string }) {
  const { datos, recargar } = useSondeo<EstadoActualizacion>("/api/actualizar-geeper", 5 * 60_000);
  const [ocupado, setOcupado] = useState<"buscar" | "actualizar" | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!datos?.puede) return null;

  async function buscar() {
    setError(null);
    setOcupado("buscar");
    try {
      await pedir("/api/actualizar-geeper?ahora=1");
      await recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
    }
  }

  async function actualizar() {
    setError(null);
    setOcupado("actualizar");
    try {
      const r = await pedir<ResultadoActualizar>("/api/actualizar-geeper", { method: "POST" });
      if (r.fin === "cerrar") {
        setOcupado(null);
        setAviso(t.listoCerrar);
      } else if (r.fin === "reiniciando") await esperarYRecargar();
      else setTimeout(() => location.reload(), 2500);
    } catch (e) {
      setOcupado(null);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const fecha = datos.revisado ? new Date(datos.revisado).toLocaleString(idioma, { dateStyle: "medium", timeStyle: "short" }) : null;
  const hay = datos.cuantas > 0;
  return (
    <Caja titulo={t.titulo}>
      <Fila titulo={hay ? t.vivoHay(datos.cuantas) : t.vivoAlDia}
        ayuda={hay ? t.vivoAyuda(datos.reinicia) : fecha ? t.revisado(fecha) : undefined}>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={BOTON} disabled={ocupado !== null || datos.enCurso} onClick={() => void buscar()}>
            {ocupado === "buscar" ? t.buscando : t.buscar}
          </button>
          {hay && (
            <button type="button" className={`${BOTON} boton-primario`} disabled={ocupado !== null || datos.enCurso} onClick={() => void actualizar()}>
              {ocupado === "actualizar" ? t.actualizando : t.actualizar}
            </button>
          )}
        </div>
      </Fila>
      {hay && (
        <ul className="space-y-1 px-4 pb-3.5 text-sm text-tenue">
          {datos.novedades.slice(0, 5).map((n) => <li key={n.hash} className="truncate" title={n.titulo}>· {n.titulo}</li>)}
          {datos.cuantas > 5 && <li>{t.vivoMas(datos.cuantas - 5)}</li>}
        </ul>
      )}
      {aviso && <p role="status" className="px-4 pb-3.5 text-sm">{aviso}</p>}
      {(error || datos.error) && <p role="alert" className="px-4 pb-3.5 text-sm text-red-400">{error ?? datos.error}</p>}
    </Caja>
  );
}

export function ActualizarApp() {
  const idioma = useLocale().startsWith("en") ? "en" : "es";
  const t = TEXTOS[idioma];
  // Mientras busca o baja se pregunta seguido; si no, cada minuto.
  const { datos, recargar } = useSondeo<EstadoApp>("/api/escritorio/actualizacion", (d) => (d?.fase === "buscando" || d?.fase === "bajando" ? 1500 : 60_000));
  const [reiniciando, setReiniciando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!datos) return null;
  if (!datos.disponible || !datos.version) return <ActualizarEnVivo t={t} idioma={idioma} />;

  async function hacer(accion: "buscar" | "instalar") {
    setError(null);
    if (accion === "instalar") setReiniciando(true);
    try {
      await pedir("/api/escritorio/actualizacion", { method: "POST", body: JSON.stringify({ accion }) });
      await recargar();
    } catch (e) {
      setReiniciando(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const nueva = datos.nueva ?? "";
  const fecha = datos.revisado ? new Date(datos.revisado).toLocaleString(idioma, { dateStyle: "medium", timeStyle: "short" }) : null;
  const ayuda = !datos.sePuede
    ? t.sinCanal
    : datos.fase === "buscando"
      ? t.buscando
      : datos.fase === "bajando"
        ? t.bajando(nueva, datos.progreso ?? null)
        : datos.fase === "lista"
          ? t.lista(nueva)
          : datos.fase === "fallo"
            ? t.fallo
            : datos.fase === "al-dia"
              ? `${t.alDia}${fecha ? ` ${t.revisado(fecha)}` : ""}`
              : t.version(datos.version);

  const { version } = datos;
  const accionesActualizacion = function () {
    return (
      <Fila titulo={t.version(version)} ayuda={ayuda}>
        {datos.sePuede && datos.fase === "lista" ? (
          <button type="button" className={`${BOTON} boton-primario`} disabled={reiniciando} onClick={() => void hacer("instalar")}>
            {reiniciando ? t.reiniciando : t.instalar}
          </button>
        ) : datos.sePuede ? (
          <button type="button" className={BOTON} disabled={datos.fase === "buscando" || datos.fase === "bajando"} onClick={() => void hacer("buscar")}>
            {t.buscar}
          </button>
        ) : null}
      </Fila>
    );
  };

  return (
    <Caja titulo={t.titulo}>
      {accionesActualizacion()}
      {datos.fase === "bajando" && (
        <div className="px-4 pb-3.5" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={datos.progreso ?? 0} aria-label={t.bajando(nueva, null)}>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-acento transition-[width] duration-300" style={{ width: `${datos.progreso ?? 0}%` }} />
          </div>
        </div>
      )}
      {error && <p role="alert" className="px-4 pb-3.5 text-sm text-red-400">{error}</p>}
    </Caja>
  );
}
