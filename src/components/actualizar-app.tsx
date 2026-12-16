"use client";
/**
 * Configuración → Actualizaciones → «Geeper»: la versión instalada, «Buscar ahora» y «Reiniciar y actualizar»
 * para la app de escritorio (src/lib/actualizar-app.ts). En Geeper en vivo y en la web no se muestra.
 */
import { useLocale } from "next-intl";
import { useState } from "react";
import type { EstadoApp } from "@/lib/actualizar-app";
import { pedir, useSondeo } from "./comun";
import { BOTON, Caja, Fila } from "./media-ajustes";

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
  },
};

export function ActualizarApp() {
  const idioma = useLocale().startsWith("en") ? "en" : "es";
  const t = TEXTOS[idioma];
  // Mientras busca o baja se pregunta seguido; si no, cada minuto.
  const { datos, recargar } = useSondeo<EstadoApp>("/api/escritorio/actualizacion", (d) => (d?.fase === "buscando" || d?.fase === "bajando" ? 1500 : 60_000));
  const [reiniciando, setReiniciando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!datos?.disponible || !datos.version) return null;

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

  return (
    <Caja titulo={t.titulo}>
      <Fila titulo={t.version(datos.version)} ayuda={ayuda}>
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
