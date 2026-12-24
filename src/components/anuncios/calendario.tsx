"use client";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCatalogoAnuncios } from "@/i18n/anuncios";
import { SECCIONES_PIEZA } from "@/lib/paquetes/secciones";
import type { Ctx } from "./campana";
import { Seccion } from "./ui";
import { usePaginado } from "../ventanas";

function diaDe(fecha: string, idioma: string): string {
  return new Date(`${fecha}T12:00:00Z`).toLocaleDateString(idioma, { weekday: "long", timeZone: "UTC" });
}

/** El orden en que se publica: cada fila es una publicación planeada; no sube nada por sí sola. */
export function PestanaCalendario({ ctx }: { ctx: Ctx }) {
  const t = useTranslations("anuncios.calendario");
  const idioma = useLocale();
  const cat = useCatalogoAnuncios();
  const { datos, cambiar } = ctx;
  const entradas = [...datos.calendario].sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`));
  const { pagina, botones } = usePaginado(entradas, [5, 2]);
  if (!entradas.length) {
    return (
      <Seccion titulo={t("titulo")} descripcion={t("vacioDescripcion")}>
        <p className="text-sm text-tenue">{t.rich("vacio", { modelo: (c) => <Link className="underline" href="/anuncios/plantillas">{c}</Link> })}</p>
      </Seccion>
    );
  }
  const hechas = entradas.filter((e) => e.hecho).length;
  const editar = (id: string, cambio: Partial<(typeof entradas)[number]>) =>
    cambiar((d) => ({ ...d, calendario: d.calendario.map((e) => (e.id === id ? { ...e, ...cambio } : e)) }));

  return (
    <Seccion titulo={t("titulo")} descripcion={t("descripcion", { hechas, total: entradas.length })}>
      <ol className="divide-y divide-borde">
        {pagina.map((e) => {
          const c = datos.conceptos.find((x) => x.id === e.conceptoId);
          const idSec = c?.seccion ?? "nuevo-video";
          const sec = { ruta: SECCIONES_PIEZA[idSec].ruta, nombre: cat.seccion(idSec).nombre };
          return (
            <li key={e.id} className={`grid gap-2 py-3 md:grid-cols-[auto_1fr_auto] md:items-start ${e.hecho ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                <input type="checkbox" className="h-5 w-5" checked={e.hecho} aria-label={t("yaHecho", { nombre: c?.nombre ?? e.id })} onChange={(ev) => editar(e.id, { hecho: ev.target.checked })} />
                <input type="date" className="campo !w-auto" value={e.fecha} aria-label={t("fecha")} onChange={(ev) => ev.target.value && editar(e.id, { fecha: ev.target.value })} />
                <input type="time" className="campo !w-auto" value={e.hora} aria-label={t("hora")} onChange={(ev) => ev.target.value && editar(e.id, { hora: ev.target.value })} />
                <span className="text-xs text-tenue">{diaDe(e.fecha, idioma)}</span>
              </div>
              <div className="min-w-0">
                <p className="font-medium">{c?.nombre ?? t("ideaBorrada")}</p>
                <p className="text-sm text-tenue">{cat.ubicacion(e.ubicacion)} · {t.rich("seHaceEn", { nombre: sec.nombre, seccion: (c) => <Link className="underline" href={sec.ruta}>{c}</Link> })}</p>
                {e.nota && <p className="mt-1 text-sm text-slate-300">{e.nota}</p>}
              </div>
              <div className="text-sm">
                {c?.proyectoId ? <Link className="boton" href={`/proyectos/${c.proyectoId}`}>{t("abrirVideo")}</Link> : <span className="text-xs text-tenue">{t("sinVideo")}</span>}
              </div>
            </li>
          );
        })}
      </ol>
      {botones}
    </Seccion>
  );
}
