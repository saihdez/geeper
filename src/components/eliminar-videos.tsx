"use client";
/** Eliminar uno o varios videos desde la Biblioteca: se marcan en su tarjeta, van a la papelera y se puede deshacer. */
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { ElementoBiblioteca } from "@/servicios/biblioteca";
import { Aviso, pedir } from "./comun";

type Video = Pick<ElementoBiblioteca, "clave" | "titulo" | "categoria">;
const esSuelto = (v: Video) => v.clave.startsWith("medio:");
/** Un proyecto de video o un video suelto (hecho con las herramientas): cada uno se guarda en su lugar. */
const rutaDe = (v: Video) => `/api/${esSuelto(v) ? "biblioteca" : "proyectos"}/${encodeURIComponent(v.clave.slice(v.clave.indexOf(":") + 1))}`;

export function useEliminarVideos(recargar: () => Promise<unknown>) {
  const t = useTranslations("media.biblioteca.eliminar");
  const [marcados, setMarcados] = useState<string[]>([]);
  // Se quitan al instante; la lista del servidor los saca en su próxima vuelta.
  const [eliminados, setEliminados] = useState<Video[]>([]);
  const [ultimos, setUltimos] = useState<Video[]>([]);
  const [fallos, setFallos] = useState<string[]>([]);
  const [avance, setAvance] = useState<{ i: number; n: number } | undefined>(undefined);

  /** De a uno: si un video no se puede mover (tiene un trabajo en marcha), los demás siguen. */
  async function cada(videos: Video[], pedido: RequestInit): Promise<Video[]> {
    const hechos: Video[] = [];
    const errores: string[] = [];
    for (const [i, v] of videos.entries()) {
      setAvance({ i: i + 1, n: videos.length });
      try {
        await pedir(rutaDe(v), pedido);
        hechos.push(v);
      } catch (e) {
        errores.push(t("fallo", { nombre: v.titulo, error: (e as Error).message }));
      }
    }
    setFallos(errores);
    return hechos;
  }

  async function eliminar(videos: Video[]) {
    if (!window.confirm(t("confirmar", { n: videos.length, nombre: videos[0]!.titulo, sueltos: videos.filter(esSuelto).length }))) return;
    const hechos = await cada(videos, { method: "DELETE" });
    setEliminados((x) => [...x, ...hechos]);
    setUltimos(hechos);
    setMarcados([]);
    await recargar();
    setAvance(undefined);
  }

  async function deshacer() {
    const hechos = await cada(ultimos, { method: "PATCH", body: JSON.stringify({ accion: "restaurar" }) });
    setEliminados((x) => x.filter((v) => !hechos.includes(v)));
    setUltimos((x) => x.filter((v) => !hechos.includes(v)));
    await recargar();
    setAvance(undefined);
  }

  return {
    quedan: <T extends Video>(lista: T[] | undefined) => lista?.filter((x) => !eliminados.some((v) => v.clave === x.clave)),
    marcado: (v: Video) => marcados.includes(v.clave),
    /** La casilla de la tarjeta; sólo en los videos. */
    casilla: (v: Video) => v.categoria === "videos" && (
      <label className="absolute left-0 top-0 grid size-11 cursor-pointer place-items-center">
        <input type="checkbox" className="size-5 cursor-pointer accent-[var(--color-acento)]" aria-label={t("elegir", { nombre: v.titulo })} disabled={!!avance}
          checked={marcados.includes(v.clave)} onChange={(e) => { const si = e.target.checked; setMarcados((x) => (si ? [...x, v.clave] : x.filter((c) => c !== v.clave))); }} />
      </label>
    ),
    /** Los botones para la lista que se está viendo: sólo cuentan los marcados que siguen a la vista. */
    barra: (visibles: Video[]) => {
      const videos = visibles.filter((v) => v.categoria === "videos");
      const elegidos = videos.filter((v) => marcados.includes(v.clave));
      return (
        <>
          {videos.length > 0 && (
            <div className="flex min-h-10 flex-wrap items-center gap-2">
              {elegidos.length < videos.length && <button type="button" className="boton" disabled={!!avance} onClick={() => setMarcados(videos.map((v) => v.clave))}>{t("todos", { n: videos.length })}</button>}
              {elegidos.length > 0
                ? <>
                    <button type="button" className="boton" disabled={!!avance} onClick={() => setMarcados([])}>{t("ninguno")}</button>
                    <button type="button" className="boton boton-peligro" disabled={!!avance} onClick={() => void eliminar(elegidos)}>{t("boton", { n: elegidos.length })}</button>
                  </>
                : <span className="text-sm text-tenue">{t("ayuda")}</span>}
            </div>
          )}
          {avance && <p className="text-sm text-tenue" role="status">{t("avance", avance)}</p>}
          {!avance && ultimos.length > 0 && (
            <p className="flex flex-wrap items-center gap-3 text-sm" role="status">
              {t("hecho", { n: ultimos.length, nombre: ultimos[0]!.titulo })}
              <button type="button" className="boton" onClick={() => void deshacer()}>{t("deshacer")}</button>
            </p>
          )}
          {fallos.length > 0 && <Aviso tipo="error">{fallos.map((f) => <span key={f} className="block">{f}</span>)}</Aviso>}
        </>
      );
    },
  };
}
