"use client";
import { mostrarLugar } from "./ventanas";
import { SegundaMirada } from "@/components/segunda-mirada";
import { SelectorModelo } from "@/components/selector-modelo";
import { lineaBasadoEn } from "@/lib/estadisticas/aprendizaje";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import type { Recomendacion } from "@/lib/recomendaciones";
import { postJson, useSondeo } from "./comun";
import { UsarDatos } from "./usar-datos";

const PRIORIDAD: Record<Recomendacion["prioridad"], { clase: string }> = {
  bloquea: { clase: "bg-red-900 text-red-100" },
  mejora: { clase: "bg-sky-800 text-sky-100" },
  idea: { clase: "bg-slate-700 text-slate-100" },
};
const VISIBLES = 3;

/**
 * «Asistente»: lo que mejoraría este video, de lo más urgente a lo opcional, con una acción cada cosa.
 * Las recomendaciones salen de src/lib/recomendaciones.ts (sin GPU). «Ahora no» se recuerda en este
 * navegador por proyecto.
 */
export type DatosAsistente = { recomendaciones: Recomendacion[] };

/**
 * Las recomendaciones del asistente. Se piden desde que se abre el editor, a la vez que el video (y no
 * cuando el video ya llegó): así el panel aparece con el resto de la página en lugar de entrar después y
 * empujar «1. Mira tu video» fuera de la pantalla. La versión en la URL las recalcula al guardar un cambio.
 */
export function useAsistente(proyectoId: string, version: number | undefined) {
  const { datos, error } = useSondeo<DatosAsistente>(`/api/proyectos/${proyectoId}/asistente?v=${version ?? 0}`, 15_000);
  return { datos, listo: datos !== null || error !== null };
}

export function PanelAsistente({ proyectoId, datos, version, ocupado, editarVarias, renderizar, alinearMusica, volverA }: {
  proyectoId: string;
  /** Las recomendaciones; las pide el editor junto con el video (useAsistente), así llegan a la vez. */
  datos: DatosAsistente | null;
  version: number;
  ocupado: boolean;
  editarVarias: (eds: object[]) => Promise<void>;
  renderizar: () => Promise<void>;
  alinearMusica: () => Promise<void>;
  /** Vuelve a una versión anterior (queda como versión nueva). */
  volverA: (numero: number) => Promise<void>;
}) {
  const t = useTranslations("editor.panelAsistente");
  const fr = useFraseServidor();
  const clave = `geeper:asistente:${proyectoId}`;
  // El panel no se pinta hasta tener datos (sólo en el navegador), así que leer aquí no desincroniza.
  const [descartadas, setDescartadas] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      return JSON.parse(localStorage.getItem(clave) ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  const [todas, setTodas] = useState(false);
  /** Lo último que se hizo desde aquí: si la versión subió, se ofrece deshacerlo. */
  const [hecho, setHecho] = useState<{ titulo: string; antes: number } | null>(null);
  /** Lo que la persona escribe en las recomendaciones con campo (p. ej. el gancho), por id. */
  const [escrito, setEscrito] = useState<Record<string, string>>({});
  /** Ideas de la IA local por recomendación (o el error en palabras simples). */
  const [ideas, setIdeas] = useState<Record<string, { cargando?: boolean; ganchos?: string[]; basadoEn?: number; error?: string }>>({});
  const [usarDatos, setUsarDatos] = useState(true);
  const pedirIdeas = async (id: string, ruta: string) => {
    setIdeas((x) => ({ ...x, [id]: { cargando: true } }));
    try {
      const r = await postJson<{ ganchos: string[]; basadoEn?: number; aviso?: string }>(`/api/proyectos/${proyectoId}/${ruta}`, { usarDatos });
      setIdeas((x) => ({ ...x, [id]: { ganchos: r.ganchos, basadoEn: r.basadoEn, error: r.aviso } }));
    } catch (e) {
      setIdeas((x) => ({ ...x, [id]: { error: e instanceof Error ? e.message : String(e) } }));
    }
  };
  const descartar = (id: string) => {
    const nuevas = [...new Set([...descartadas, id])];
    setDescartadas(nuevas);
    localStorage.setItem(clave, JSON.stringify(nuevas));
  };
  const restaurar = () => {
    setDescartadas([]);
    localStorage.removeItem(clave);
  };

  // Desde «Hoy» de Inicio se llega con #asistente-titulo: el panel aparece después de traer los
  // datos, así que el navegador no alcanza a bajar solo.
  const bajado = useRef(false);
  const hayDatos = !!datos;
  useEffect(() => {
    if (!hayDatos || bajado.current) return;
    bajado.current = true;
    if (location.hash === "#asistente-titulo") document.getElementById("asistente-titulo")?.scrollIntoView({ block: "start" });
  }, [hayDatos]);

  if (!datos) return null;
  const lista = datos.recomendaciones.filter((r) => !descartadas.includes(r.id));
  const ocultas = datos.recomendaciones.length - lista.length;
  const mostradas = todas ? lista : lista.slice(0, VISIBLES);

  const aplicar = (titulo: string, eds: object[]) => {
    setHecho({ titulo, antes: version });
    return editarVarias(eds);
  };
  /** Las ediciones con lo escrito en lugar de `{texto}` (se reemplaza en los textos, no en el JSON crudo). */
  const conTexto = (eds: object[], texto: string): object[] =>
    JSON.parse(JSON.stringify(eds), (_k, v: unknown) => (typeof v === "string" ? v.replaceAll("{texto}", texto) : v)) as object[];
  const hacer = async (r: Recomendacion) => {
    if (r.ediciones?.length || r.accion === "alinearMusica") setHecho({ titulo: t("hechoTitulo", { titulo: fr(r.titulo) }), antes: version });
    if (r.ediciones?.length) return editarVarias(r.ediciones);
    if (r.accion === "renderizar") return renderizar();
    if (r.accion === "alinearMusica") return alinearMusica();
  };
  /** Lleva a la parte de la página y la marca un momento, para que se vea dónde hay que mirar. */
  const irA = (e: React.MouseEvent, destino: string) => {
    if (!destino.startsWith("#")) return;
    e.preventDefault();
    // Si está dentro de una ventana cerrada (los pasos del editor), primero se abre.
    if (!mostrarLugar(destino, (el) => {
      el.classList.add("ring-2", "ring-sky-400", "rounded-lg");
      setTimeout(() => el.classList.remove("ring-2", "ring-sky-400", "rounded-lg"), 2500);
    })) return;
    history.replaceState(null, "", destino);
  };
  const deshacible = hecho && version > hecho.antes ? hecho : null;

  return (
    <section className="tarjeta space-y-3 p-4" aria-labelledby="asistente-titulo">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 id="asistente-titulo" className="font-medium">{t("titulo")}</h2>
        <span className="text-xs text-tenue">
          {lista.length ? t("sugerencias", { n: lista.length }) : t("nadaPendiente")}
        </span>
      </div>
      {deshacible && (
        <div className="flex flex-wrap items-center gap-2 rounded border border-emerald-800 bg-emerald-950/50 px-3 py-2 text-sm" role="status">
          <span>{t("hecho", { titulo: deshacible.titulo })}</span>
          <button type="button" className="boton ml-auto py-1 text-sm" disabled={ocupado}
            onClick={() => void volverA(deshacible.antes).then(() => setHecho(null))}>{t("deshacer")}</button>
          <button type="button" className="boton py-1 text-sm" onClick={() => setHecho(null)}>{t("listo")}</button>
        </div>
      )}
      {!lista.length && <p className="text-sm text-tenue">{t("nadaQueMejorar")}</p>}
      <ul className="space-y-2">
        {mostradas.map((r) => {
          const pr = PRIORIDAD[r.prioridad];
          const puedeHacer = !!(r.ediciones?.length || r.accion);
          return (
            <li key={r.id} className="rounded border border-borde p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded px-1.5 py-0.5 text-xs ${pr.clase}`}>{t(`prioridad.${r.prioridad}`)}</span>
                <span className="font-medium">{fr(r.titulo)}</span>
                {r.efecto && <span className="text-xs text-emerald-300">{fr(r.efecto)}</span>}
                {r.gpu && <span className="text-xs text-amber-300" title={t("usaTarjetaTitle")}>{t("usaTarjeta")}</span>}
              </div>
              <p className="mt-1 text-sm text-tenue">{fr(r.porque)}</p>
              {r.tecnico && (
                <details className="mt-1 text-xs text-tenue">
                  <summary className="cursor-pointer">{t("detalleTecnico")}</summary>
                  <p className="mt-1 break-words font-mono">{r.tecnico}</p>
                </details>
              )}
              {r.escribir && (() => {
                const esc = r.escribir;
                const texto = (escrito[r.id] ?? "").trim();
                return (
                  <form className="mt-2 flex flex-wrap items-end gap-2"
                    onSubmit={(ev) => { ev.preventDefault(); if (texto) void aplicar(t("pusisteGancho", { texto }), conTexto(esc.ediciones, texto)); }}>
                    <label className="grow text-sm">
                      <span className="etiqueta">{esc.etiqueta}</span>
                      <input className="campo w-full" value={escrito[r.id] ?? ""} maxLength={esc.max} placeholder={t("porEjemplo", { ejemplo: esc.ejemplo })}
                        onChange={(ev) => setEscrito({ ...escrito, [r.id]: ev.target.value })} />
                    </label>
                    <button type="submit" className="boton boton-primario py-1 text-sm" disabled={ocupado || !texto}>{t("ponerlo")}</button>
                    {esc.sugerir && (
                      <button type="button" className="boton py-1 text-sm" disabled={ideas[r.id]?.cargando}
                        title={t("iaLee")}
                        onClick={() => void pedirIdeas(r.id, esc.sugerir!)}>
                        {ideas[r.id]?.cargando ? t("pensando") : ideas[r.id]?.ganchos ? t("otras3") : t("sugiereme")}
                      </button>
                    )}
                    {esc.sugerir && <SelectorModelo tarea="ganchos" className="w-full" />}
                    {esc.sugerir && <UsarDatos para="ganchos" proyecto={proyectoId} usar={usarDatos} alCambiar={setUsarDatos} />}
                    {esc.sugerir && !ideas[r.id] && <p className="w-full text-xs text-tenue">{t("sugiereme3Aviso")}</p>}
                    {ideas[r.id]?.error && <p className="w-full text-xs text-red-300" role="alert">{ideas[r.id]!.error}</p>}
                    {ideas[r.id]?.ganchos && (
                      <div className="flex w-full flex-wrap items-center gap-2 text-sm" role="group" aria-label={t("ideasGancho")}>
                        <span className="text-xs text-tenue">{t("eligeUna")}</span>
                        {lineaBasadoEn(ideas[r.id]!.basadoEn) && <span className="w-full text-xs text-emerald-300">{lineaBasadoEn(ideas[r.id]!.basadoEn)}</span>}
                        {ideas[r.id]!.ganchos!.map((g) => (
                          <button key={g} type="button" className={`rounded border px-2 py-1 ${texto === g ? "border-sky-400 bg-sky-950/50" : "border-borde hover:bg-white/5"}`}
                            onClick={() => setEscrito({ ...escrito, [r.id]: g })}>{g}</button>
                        ))}
                      </div>
                    )}
                  </form>
                );
              })()}
              {r.opciones && (
                <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={fr(r.titulo)}>
                  {r.opciones.map((o) => (
                    <button key={o.etiqueta} type="button" className="boton py-1 text-sm" disabled={ocupado}
                      onClick={() => void aplicar(t("elegiste", { etiqueta: o.etiqueta }), o.ediciones)}>{o.etiqueta}</button>
                  ))}
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {puedeHacer && (
                  <button type="button" className="boton boton-primario py-1 text-sm" disabled={ocupado} onClick={() => void hacer(r)}>
                    {r.accion === "renderizar" ? t("armar") : r.accion === "alinearMusica" ? t("alinear") : t("hacerlo")}
                  </button>
                )}
                {r.ir && <a className="boton py-1 text-sm" href={r.ir} onClick={(e) => irA(e, r.ir!)}>{puedeHacer || r.opciones || r.escribir ? t("verDonde") : t("irAhi")}</a>}
                {r.prioridad !== "bloquea" && r.area !== "flujo" && <button type="button" className="boton py-1 text-sm" onClick={() => descartar(r.id)}>{t("ahoraNo")}</button>}
              </div>
            </li>
          );
        })}
      </ul>
      {/* La versión como clave: al cambiar el video, lo que se entendió antes ya no vale. */}
      <SegundaMirada key={version} proyectoId={proyectoId} />
      <div className="flex flex-wrap gap-3 text-xs">
        {lista.length > VISIBLES && (
          <button type="button" className="text-acento hover:underline" onClick={() => setTodas(!todas)}>
            {todas ? t("soloImportantes") : t("verTodas", { n: lista.length })}
          </button>
        )}
        {ocultas > 0 && <button type="button" className="text-tenue hover:underline" onClick={restaurar}>{t("mostrarOcultas", { n: ocultas })}</button>}
        <span className="text-tenue">{t("versionNueva")}</span>
      </div>
    </section>
  );
}
