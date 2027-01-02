"use client";
/**
 * «Cómo le va» (/negocios/reporte?negocio=&mes=): lo que el negocio publicó en el mes, sus cifras, los videos
 * que más rinden, cada campaña y sus metas. Datos de src/lib/marketing/reporte.ts.
 */
import Link from "next/link";
import { useNegocioPedido } from "./de-negocio";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useSyncExternalStore } from "react";
import type { Reporte } from "@/lib/marketing/reporte";
import { Aviso, Barra, Cargando, useSondeo } from "./comun";
import { Seccion } from "./anuncios/ui";

const dos = (n: number) => String(n).padStart(2, "0");
const mesHoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}`;
};
const sinCambios = () => () => {};
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
function moverMes(mes: string, n: number) {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}`;
}

export function ReporteNegocio() {
  const t = useTranslations("ajustes.reporte");
  const hoy = useSyncExternalStore(sinCambios, mesHoy, () => null);
  const { id: negocio, listo } = useNegocioPedido();
  if (!listo) return <Cargando>{t("cargando")}</Cargando>;
  if (!negocio) return <Aviso>{t("sinNegocio")}</Aviso>;
  return hoy ? <Contenido negocio={negocio} hoy={hoy} /> : <Cargando>{t("cargando")}</Cargando>;
}

function Contenido({ negocio, hoy }: { negocio: string; hoy: string }) {
  const t = useTranslations("ajustes.reporte");
  const idioma = useLocale();
  const q = useSearchParams();
  const router = useRouter();
  const ruta = usePathname();
  const pedido = q.get("mes");
  const mes = pedido && MES.test(pedido) ? pedido : hoy;
  const { datos, error } = useSondeo<{ negocio: { id: string; nombre: string }; reporte: Reporte }>(
    `/api/negocios/reporte?negocio=${encodeURIComponent(negocio)}&mes=${mes}`, 120_000,
  );
  const num = useMemo(() => new Intl.NumberFormat(idioma), [idioma]);
  const nombreMes = useMemo(() => new Intl.DateTimeFormat(idioma, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${mes}-15T12:00:00Z`)), [idioma, mes]);
  const ir = (m: string | null) => {
    const n = new URLSearchParams(q.toString());
    if (m) n.set("mes", m);
    else n.delete("mes");
    router.replace(`${ruta}?${n.toString()}`, { scroll: false });
  };

  if (error && !datos) return <Aviso tipo="error">{error}</Aviso>;
  if (!datos) return <Cargando>{t("cargando")}</Cargando>;
  const r = datos.reporte;
  const sinCifras = r.publicadas > 0 && r.cifras.medidas === 0;

  const metasDelMes = function () {
    return (
      <Seccion titulo={t("metas")} descripcion={t("metasAyuda")}>
        {!r.metas.length && <p className="text-sm text-tenue">{t.rich("sinMetas", { enlace: (c) => <Link className="underline" href={`/negocios/marketing?negocio=${negocio}`}>{c}</Link> })}</p>}
        <ul className="space-y-3">
          {r.metas.map((m) => (
            <li key={m.id} className="space-y-1">
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <span className="font-medium">{t(`metricas.${m.metrica}`)}</span>
                <span className="tabular-nums text-tenue">
                  {m.actual === null ? t("sinAnotar", { objetivo: num.format(m.objetivo) }) : t("deMeta", { actual: num.format(m.actual), objetivo: num.format(m.objetivo) })}
                  {m.sola ? ` · ${t("contadoSolo")}` : ""}
                </span>
              </div>
              <Barra valor={(m.porcentaje ?? 0) / 100} etiqueta={t(`metricas.${m.metrica}`)} />
            </li>
          ))}
        </ul>
      </Seccion>
    );
  };

  const campanasDelMes = function () {
    return (
      <Seccion titulo={t("campanas")}>
        {!r.campanas.length && <p className="text-sm text-tenue">{t("sinCampanas")}</p>}
        <ul className="divide-y divide-borde">
          {r.campanas.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <div className="min-w-0">
                <Link className="font-medium hover:underline" href={`/anuncios/${c.id}`}>{c.nombre || t("sinTitulo")}</Link>
                <p className="text-xs text-tenue">{t("campanaLinea", { conVideo: c.conVideo, ideas: c.ideas, publicadas: c.publicadas, planeadas: c.planeadas })}</p>
              </div>
              <div className="text-right text-xs text-tenue">
                {c.cifras.conVistas > 0 && <p>{t("vistasN", { n: num.format(c.cifras.vistas) })}</p>}
                {c.conversiones !== null && <p>{t("conversiones", { n: num.format(c.conversiones) })}</p>}
                {c.gasto && <p>{t("gasto", { monto: new Intl.NumberFormat(idioma, { style: "currency", currency: c.gasto.moneda }).format(c.gasto.monto) })}</p>}
              </div>
            </li>
          ))}
        </ul>
      </Seccion>
    );
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/negocios/marketing?negocio=${negocio}`} className="text-sm text-tenue hover:underline">← {t("volver")}</Link>
          <h1 className="titulo-pagina">{t("titulo", { nombre: datos.negocio.nombre })}</h1>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="boton" aria-label={t("anterior")} onClick={() => ir(moverMes(mes, -1))}>←</button>
          <span className="min-w-36 text-center font-medium first-letter:uppercase">{nombreMes}</span>
          <button type="button" className="boton" aria-label={t("siguiente")} disabled={mes >= hoy} onClick={() => ir(moverMes(mes, 1))}>→</button>
          {mes !== hoy && <button type="button" className="boton" onClick={() => ir(null)}>{t("esteMes")}</button>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Dato n={num.format(r.publicadas)} etiqueta={t("publicadas")} />
        <Dato n={r.cifras.conVistas ? num.format(r.cifras.vistas) : "—"} etiqueta={t("vistas")} />
        <Dato n={r.cifras.conInteracciones ? num.format(r.cifras.meGusta + r.cifras.comentarios + r.cifras.compartidos) : "—"} etiqueta={t("interacciones")} />
        <Dato n={num.format(r.pendientes + r.programadas)} etiqueta={t("porSalir")} />
      </div>
      {r.fallidas > 0 && <Aviso tipo="alerta">{t("fallidas", { n: r.fallidas })}</Aviso>}
      {sinCifras && <Aviso>{t("sinCifras")}</Aviso>}

      {metasDelMes()}

      {r.porRed.length > 0 && (
        <Seccion titulo={t("porRed")}>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {r.porRed.map((x) => (
              <li key={x.red} className="tarjeta p-3 text-sm">
                <p className="font-medium capitalize">{x.red}</p>
                <p className="text-tenue">{t("redLinea", { publicadas: x.publicadas, vistas: x.vistas === null ? "—" : num.format(x.vistas) })}</p>
              </li>
            ))}
          </ul>
        </Seccion>
      )}

      <Seccion titulo={t("mejores")} descripcion={t("mejoresAyuda")}>
        {!r.mejores.length && <p className="text-sm text-tenue">{t("sinMejores")}</p>}
        <ol className="space-y-2">
          {r.mejores.map((v, i) => (
            <li key={v.id} className="flex flex-wrap items-center gap-3 text-sm">
              <span className="w-5 text-right tabular-nums text-tenue">{i + 1}</span>
              <Link className="min-w-0 flex-1 truncate hover:underline" href={`/proyectos/${v.proyectoId}`}>{v.titulo || t("sinTitulo")}</Link>
              <span className="capitalize text-tenue">{v.red}</span>
              <span className="tabular-nums">{t("vistasN", { n: num.format(v.vistas) })}</span>
              {v.url && <a className="underline" href={v.url} target="_blank" rel="noreferrer">{t("verEnRed")}</a>}
            </li>
          ))}
        </ol>
      </Seccion>

      {campanasDelMes()}
    </section>
  );
}

function Dato({ n, etiqueta }: { n: string; etiqueta: string }) {
  return (
    <div className="tarjeta p-3 sm:p-4">
      <p className="text-xl font-semibold tabular-nums sm:text-2xl">{n}</p>
      <p className="text-sm text-tenue">{etiqueta}</p>
    </div>
  );
}
