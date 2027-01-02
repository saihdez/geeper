"use client";
/**
 * «Liberar espacio» en Sistema (UX-33): cuánto ocupa cada video y qué se puede borrar. Nada se borra solo:
 * cada botón pregunta antes, con cuánto se libera y que no se puede deshacer.
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { bytesEn, type Traductor } from "@/i18n/ajustes";
import { bytesLegibles, faltaParaUsar, type MedidaDisco } from "@/lib/espacio-texto";
import type { Espacio, QueLiberar } from "@/lib/liberar-espacio";
import { Aviso, Cargando, pedir, postJson } from "./comun";
import { usePaginado } from "./ventanas";

export { bytesLegibles };

/** Qué se puede borrar; sus nombres y explicaciones están en «ajustes.liberarEspacio.que.<id>». */
export const QUE_LIBERAR: readonly QueLiberar[] = ["renders", "crudos", "papelera", "fuentes", "copias"];

/** La pregunta antes de borrar: nombra cuánto y avisa que no tiene vuelta atrás. */
export function preguntaBorrar(que: QueLiberar, cuantos: number, bytes: number, t: Traductor<"ajustes.liberarEspacio">): string {
  return t("pregunta", { cuantos, uno: t(`que.${que}.uno`), varios: t(`que.${que}.varios`), peso: bytesEn(bytes) });
}

/** «Quedan 148 GB libres en el disco C:.» con la aclaración de WSL si hace falta. */
export function textoLibre(m: MedidaDisco, t: Traductor<"ajustes.liberarEspacio">): string {
  const donde = m.disco === "el disco" ? t("dondeElDisco") : t("dondeDisco", { disco: m.disco });
  const base = t("libre", { peso: bytesEn(m.libre), donde });
  return m.enWindows ? `${base} ${t("linuxAqui")}` : base;
}

/** Con `angosto` (una columna de Configuración, que ya dice el título) va una debajo de otra y de a tres. */
export function LiberarEspacio({ angosto = false }: { angosto?: boolean }) {
  const t = useTranslations("ajustes.liberarEspacio");
  const [datos, setDatos] = useState<Espacio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<QueLiberar | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setDatos(await pedir<Espacio>("/api/sistema/espacio"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  const { pagina, botones } = usePaginado(QUE_LIBERAR, angosto ? [3, 2] : [5, 3]);
  const videos = usePaginado(datos?.proyectos ?? [], 5);

  async function borrar(que: QueLiberar) {
    const b = datos?.borrable[que];
    if (!b || b.cuantos === 0) return;
    if (!confirm(preguntaBorrar(que, b.cuantos, b.bytes, t))) return;
    setOcupado(que);
    setHecho(null);
    try {
      const r = await postJson<{ cuantos: number; bytes: number }>("/api/sistema/espacio", { que, confirmo: true });
      setHecho(t("liberados", { peso: bytesEn(r.bytes) }));
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
    }
  }

  return (
    <section className="tarjeta space-y-2 p-3" aria-labelledby="liberar-espacio">
      <h2 id="liberar-espacio" className={`font-medium max-sm:hidden ${angosto ? "sr-only" : ""}`}>{t("titulo")}</h2>
      <p className="text-sm text-tenue max-sm:hidden">{t("intro")}</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {hecho && <Aviso tipo="ok">{hecho}</Aviso>}
      {!datos && !error && <Cargando>{t("midiendo")}</Cargando>}
      {datos?.disco && (
        <Aviso tipo={faltaParaUsar(datos.disco, 0) > 0 ? "alerta" : "info"}>
          <p className="font-medium">{textoLibre(datos.disco, t)}</p>
          {faltaParaUsar(datos.disco, 0) > 0 && <p className="text-tenue">{t("muyPoco")}</p>}
        </Aviso>
      )}
      {datos && (
        <>
          <ul className={`grid gap-2 ${angosto ? "" : "lg:grid-cols-2"}`}>
            {pagina.map((que) => {
              const b = datos.borrable[que];
              return (
                <li key={que} className="flex flex-wrap items-center gap-3 rounded-md border border-borde p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{t("tituloItem", { titulo: t(`que.${que}.titulo`), estado: b.cuantos === 0 ? t("nadaParaBorrar") : bytesEn(b.bytes) })}</p>
                    <p className="text-xs text-tenue">{t(`que.${que}.detalle`, { dias: datos.dias })}</p>
                  </div>
                  <button type="button" className="boton" disabled={b.cuantos === 0 || ocupado !== null} onClick={() => void borrar(que)}>
                    {ocupado === que ? t("borrando") : t("borrar")}
                  </button>
                </li>
              );
            })}
          </ul>
          {botones}
          {datos.proyectos.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-tenue hover:text-inherit">{t("cuantoOcupa")}</summary>
              <ul className="mt-2 space-y-1">
                {videos.pagina.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-baseline gap-2">
                    <Link className="min-w-0 underline" href={`/proyectos/${p.id}`}>{p.nombre}</Link>
                    <span className="tabular-nums">{bytesEn(p.total)}</span>
                    <span className="text-xs text-tenue">{t("detalleVideo", { videos: bytesEn(p.videos), crudos: bytesEn(p.crudos) })}</span>
                  </li>
                ))}
              </ul>
              {videos.botones}
              <p className="mt-2 text-xs text-tenue">{t("paraQuitar")}</p>
            </details>
          )}
          {datos.papelera.elementos.length > 0 && (
            <p className="text-xs text-tenue">{t("enPapelera", { n: datos.papelera.elementos.length, peso: bytesEn(datos.papelera.total) })}</p>
          )}
        </>
      )}
    </section>
  );
}
