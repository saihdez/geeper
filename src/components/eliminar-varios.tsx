"use client";
/** Eliminar una o varias cosas de una lista: se marcan en su tarjeta, van a la papelera y se puede deshacer. */
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { ElementoBiblioteca } from "@/servicios/biblioteca";
import { Aviso, postJson } from "./comun";

type Cosa = Pick<ElementoBiblioteca, "clave" | "titulo">;

export function useEliminarVarios(recargar: () => Promise<unknown>) {
  const t = useTranslations("media.biblioteca.eliminar");
  const [marcados, setMarcados] = useState<string[]>([]);
  // Se quitan al instante; la lista del servidor los saca en su próxima vuelta.
  const [eliminados, setEliminados] = useState<Cosa[]>([]);
  const [ultimos, setUltimos] = useState<Cosa[]>([]);
  const [fallos, setFallos] = useState<string[]>([]);
  const [avance, setAvance] = useState<{ i: number; n: number } | undefined>(undefined);

  /** De a uno: si algo no se puede mover (un trabajo en marcha lo usa), lo demás sigue. */
  async function cada(cosas: Cosa[], accion: "eliminar" | "restaurar"): Promise<Cosa[]> {
    const hechos: Cosa[] = [];
    const errores: string[] = [];
    for (const [i, v] of cosas.entries()) {
      setAvance({ i: i + 1, n: cosas.length });
      try {
        await postJson("/api/biblioteca/papelera", { accion, clave: v.clave });
        hechos.push(v);
      } catch (e) {
        errores.push(t("fallo", { nombre: v.titulo, error: (e as Error).message }));
      }
    }
    setFallos(errores);
    return hechos;
  }

  async function eliminar(cosas: Cosa[]) {
    if (!window.confirm(t("confirmar", { n: cosas.length, nombre: cosas[0]!.titulo, videos: cosas.filter((c) => c.clave.startsWith("videos:")).length }))) return;
    const hechos = await cada(cosas, "eliminar");
    setEliminados((x) => [...x, ...hechos]);
    setUltimos(hechos);
    setMarcados([]);
    await recargar();
    setAvance(undefined);
  }

  async function deshacer() {
    const hechos = await cada(ultimos, "restaurar");
    setEliminados((x) => x.filter((v) => !hechos.includes(v)));
    setUltimos((x) => x.filter((v) => !hechos.includes(v)));
    await recargar();
    setAvance(undefined);
  }

  return {
    quedan: <T extends Cosa>(lista: T[] | undefined) => lista?.filter((x) => !eliminados.some((v) => v.clave === x.clave)),
    marcado: (v: Cosa) => marcados.includes(v.clave),
    /** La casilla de la tarjeta (que tiene que ser `relative`). */
    casilla: (v: Cosa, donde = "left-0 top-0") => (
      <label className={`absolute ${donde} grid size-11 cursor-pointer place-items-center`}>
        <input type="checkbox" className="size-5 cursor-pointer accent-[var(--color-acento)]" aria-label={t("elegir", { nombre: v.titulo })} disabled={!!avance}
          checked={marcados.includes(v.clave)} onChange={(e) => { const si = e.target.checked; setMarcados((x) => (si ? [...x, v.clave] : x.filter((c) => c !== v.clave))); }} />
      </label>
    ),
    /** Los botones para la lista que se está viendo: sólo cuentan los marcados que siguen a la vista. */
    barra: (visibles: Cosa[]) => {
      const elegidos = visibles.filter((v) => marcados.includes(v.clave));
      return (
        <>
          {visibles.length > 0 && (
            <div className="flex min-h-10 flex-wrap items-center gap-2">
              {elegidos.length < visibles.length && <button type="button" className="boton" disabled={!!avance} onClick={() => setMarcados(visibles.map((v) => v.clave))}>{t("todos", { n: visibles.length })}</button>}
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
