"use client";
/**
 * «Uso ahora» en Sistema: procesador, memoria, tarjeta de video y disco, y qué parte usa Geeper.
 * Sólo mira. Se actualiza sola mientras la página está a la vista.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { bytesEn, type Traductor } from "@/i18n/ajustes";
import { useNombreTipo } from "@/i18n/textos";
import { idiomaFormato } from "@/lib/formato";
import type { Tarjeta, UsoEquipo } from "@/lib/uso-equipo";
import { Aviso, Cargando, useSondeo } from "./comun";

type T = Traductor<"ajustes.usoEquipo">;

interface Datos extends UsoEquipo {
  trabajos: { id: string; tipo: string; usaTarjeta: boolean; proyecto: { id: string; nombre: string } | null }[];
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
/** Memoria en GB de 1024, como la escriben las cajas («16 GB»). */
const gb = (n: number) => `${(n / 2 ** 30).toLocaleString(idiomaFormato(), { maximumFractionDigits: 1 })} GB`;

const LLENA = 0.92;
const CALIENTE_C = 87;
/** Un programa que no gasta procesador ni llega a esta memoria no se nombra. */
const POCO = 50 * 2 ** 20;

/** Qué conviene hacer, si algo está al límite; vacío si todo va bien. */
export function consejos(d: Pick<UsoEquipo, "memoria" | "tarjeta"> & { trabajos: { usaTarjeta: boolean }[] }, t: T): string[] {
  const { temperatura, memoriaUsada, memoriaTotal } = d.tarjeta;
  const salida: string[] = [];
  if (d.memoria.usada / d.memoria.total >= LLENA) salida.push(t("consejos.memoria"));
  if (temperatura !== null && temperatura >= CALIENTE_C) salida.push(t("consejos.caliente", { grados: temperatura }));
  // Con un trabajo en curso es normal que esté llena: sólo avisa si la llenó otro programa.
  if (memoriaUsada !== null && memoriaTotal && memoriaUsada / memoriaTotal >= 0.6 && !d.trabajos.some((x) => x.usaTarjeta)) salida.push(t("consejos.otro"));
  return salida;
}

/** Lo que va bajo «Tarjeta de video». */
export function detalleTarjeta(c: Tarjeta, t: T): string {
  if (c.estado === "sin-medir") return t("tarjetaSinMedir");
  if (c.estado === "ocupada") return t("tarjetaOcupada");
  const cuanto = c.memoriaUsada === null ? null : c.memoriaTotal ? t("deTotal", { usada: gb(c.memoriaUsada), total: gb(c.memoriaTotal) }) : gb(c.memoriaUsada);
  return [c.nombre, cuanto && t("tarjetaMemoria", { cuanto }), c.temperatura === null ? null : `${c.temperatura} °C`].filter(Boolean).join(" · ");
}

function Medida({ titulo, valor, detalle }: { titulo: string; valor: number | null; detalle: string }) {
  return (
    <div className="space-y-1">
      <dt className="flex items-baseline justify-between gap-2"><span className="font-medium">{titulo}</span><span className="tabular-nums">{valor === null ? "—" : pct(valor)}</span></dt>
      <dd className="space-y-1">
        {valor !== null && (
          <div className="h-1.5 w-full overflow-hidden rounded bg-slate-800" aria-hidden>
            <div className={`h-full ${valor >= LLENA ? "bg-amber-400" : "bg-acento"}`} style={{ width: pct(valor) }} />
          </div>
        )}
        <p className="text-xs text-tenue">{detalle}</p>
      </dd>
    </div>
  );
}

/** En Windows cada medida abre un programa del sistema: se pide más despacio. */
const cada = (d: Datos | null) => (d?.sistema === "windows" ? 10_000 : 4000);

interface Medido { datos: Datos | null; error: string | null }

/** Pide las medidas mientras está montado. Aparte, para quitarlo cuando la sección no se ve. */
function Medidor({ alMedir }: { alMedir: (m: Medido) => void }) {
  const { datos, error } = useSondeo<Datos>("/api/sistema/uso", cada);
  useEffect(() => {
    if (datos || error) alMedir({ datos, error });
  }, [datos, error, alMedir]);
  return null;
}

export function UsoDelEquipo() {
  const t = useTranslations("ajustes.usoEquipo");
  const nombreTipo = useNombreTipo();
  const [{ datos: d, error }, setMedido] = useState<Medido>({ datos: null, error: null });
  // Las secciones ya abiertas siguen montadas al pasar a otra: sin esto seguiría midiendo escondida.
  const caja = useRef<HTMLElement>(null);
  const [aLaVista, setALaVista] = useState(false);
  useEffect(() => {
    if (!caja.current) return;
    const o = new IntersectionObserver((es) => setALaVista(es.at(-1)!.isIntersecting));
    o.observe(caja.current);
    return () => o.disconnect();
  }, []);
  return (
    <section ref={caja} className="tarjeta space-y-3 p-3 text-sm" aria-labelledby="uso-equipo">
      {aLaVista && <Medidor alMedir={setMedido} />}
      <h2 id="uso-equipo" className="font-medium">{t("titulo")}</h2>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!d && !error && <Cargando>{t("midiendo")}</Cargando>}
      {d && (
        <>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Medida titulo={t("procesador")} valor={d.cpu.uso} detalle={t("nucleos", { n: d.cpu.nucleos })} />
            <Medida titulo={t("memoria")} valor={d.memoria.usada / d.memoria.total} detalle={t("deTotal", { usada: gb(d.memoria.usada), total: gb(d.memoria.total) })} />
            <Medida titulo={t("tarjeta")} valor={d.tarjeta.uso} detalle={detalleTarjeta(d.tarjeta, t)} />
            {/* En WSL lo libre es del disco de Windows y el total es del de Linux: no hay un porcentaje honesto. */}
            {d.disco && <Medida titulo={d.disco.disco === "el disco" ? t("disco") : t("discoLetra", { letra: d.disco.disco })} valor={d.disco.enWindows ? null : 1 - d.disco.libre / d.disco.total} detalle={t("libres", { peso: bytesEn(d.disco.libre) })} />}
          </dl>
          {consejos(d, t).map((c) => <Aviso key={c} tipo="alerta">{c}</Aviso>)}
          <div className="space-y-1 border-t border-white/10 pt-3">
            {d.trabajos.length === 0 ? <p>{t("sinTrabajos")}</p> : (
              <>
                <p>{t("trabajandoEn")}</p>
                <ul className="list-disc pl-5">
                  {d.trabajos.map((x) => (
                    <li key={x.id}>
                      {nombreTipo(x.tipo)}{x.proyecto && <>: <Link href={`/proyectos/${x.proyecto.id}`} className="underline">{x.proyecto.nombre}</Link></>}
                      {x.usaTarjeta && <span className="text-tenue"> {t("usaTarjeta")}</span>}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {d.geeper && (
              <details>
                <summary className="cursor-pointer text-tenue">{t("geeperUsa", { cpu: pct(d.geeper.cpu), memoria: gb(d.geeper.memoria) })}</summary>
                <ul className="mt-1 space-y-0.5 text-xs text-tenue">
                  {d.geeper.programas.filter((p) => p.cpu >= 0.01 || p.memoria >= POCO).map((p) => <li key={p.tipo}>{t("programa", { nombre: t(`programas.${p.tipo}`), cpu: pct(p.cpu), memoria: gb(p.memoria) })}</li>)}
                </ul>
              </details>
            )}
            {d.wsl && <p className="text-xs text-tenue">{t("windows")}</p>}
          </div>
        </>
      )}
    </section>
  );
}
