"use client";
/**
 * «Aprueba la semana» (/anuncios/semana): todo lo que el plan de las campañas quiere publicar en una semana,
 * con su video, su cuenta y su texto. Se aprueba lo que esté listo y el worker lo publica solo cuando llega
 * su hora (src/servicios/marketing/piloto.ts). Nada sale sin este «sí».
 */
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState, useSyncExternalStore } from "react";
import { esDia, lunesDe, sumarDias } from "@/lib/anuncios/agenda-vista";
import type { EstadoFecha, FechaPiloto } from "@/servicios/marketing/piloto";
import { archivo, Aviso, Barra, Cargando, postJson, useSondeo } from "../comun";
import { useNegociosMarketing } from "./elegir-negocio";

const dos = (n: number) => String(n).padStart(2, "0");
const hoyLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
};
const sinCambios = () => () => {};

const TONO: Record<EstadoFecha, string> = {
  "sin-video": "bg-slate-800 text-slate-300",
  "otra-seccion": "bg-slate-800 text-slate-300",
  haciendose: "bg-sky-900/60 text-sky-200",
  revisar: "bg-amber-900/60 text-amber-200",
  listo: "bg-violet-900/60 text-violet-200",
  aprobada: "bg-sky-900/60 text-sky-200",
  enCola: "bg-sky-900/60 text-sky-200",
  procesando: "bg-sky-900/60 text-sky-200",
  cancelada: "bg-slate-800 text-slate-300",
  borrador: "bg-amber-900/60 text-amber-200",
  publicada: "bg-emerald-900/60 text-emerald-200",
  fallo: "bg-red-900/60 text-red-200",
  pasada: "bg-slate-800 text-slate-400",
};

interface Cambio {
  cuentaId: string | null;
  titulo: string;
  descripcion: string;
}

export function ApruebaSemana() {
  const t = useTranslations("anuncios.semana");
  const hoy = useSyncExternalStore(sinCambios, hoyLocal, () => null);
  return hoy ? <Semana hoy={hoy} /> : <Cargando>{t("cargando")}</Cargando>;
}

function Semana({ hoy }: { hoy: string }) {
  const t = useTranslations("anuncios.semana");
  const idioma = useLocale();
  const q = useSearchParams();
  const router = useRouter();
  const ruta = usePathname();
  const pedido = q.get("desde");
  const negocio = q.get("negocio") || null;
  const desde = lunesDe(esDia(pedido) ? pedido : hoy);
  const hasta = sumarDias(desde, 6);
  const { datos, error, recargar } = useSondeo<{ fechas: FechaPiloto[] }>(`/api/anuncios/piloto?desde=${desde}&hasta=${hasta}`, 30_000);
  const { datos: negocios } = useNegociosMarketing();
  const [cambios, setCambios] = useState<Record<string, Cambio>>({});
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const [abierta, setAbierta] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  const ir = (c: Record<string, string | null>) => {
    const n = new URLSearchParams(q.toString());
    for (const [k, v] of Object.entries(c)) {
      if (v === null) n.delete(k);
      else n.set(k, v);
    }
    const s = n.toString();
    router.replace(s ? `${ruta}?${s}` : ruta, { scroll: false });
    setElegidas(new Set());
  };

  const clave = (f: FechaPiloto) => `${f.campanaId}:${f.entradaId}:${f.cuentas.map((c) => c.sello).join(".")}`;
  const fechas = useMemo(() => (datos?.fechas ?? []).filter((f) => !negocio || f.negocioId === negocio), [datos, negocio]);
  const valor = (f: FechaPiloto): Cambio => cambios[clave(f)] ?? { cuentaId: f.cuentaId, titulo: f.titulo, descripcion: f.descripcion };
  const listas = fechas.filter((f) => f.estado === "listo" && valor(f).cuentaId);
  const seleccionadas = listas.filter((f) => elegidas.has(clave(f)));
  const cuenta = (e: EstadoFecha) => fechas.filter((f) => f.estado === e).length;
  const diaLargo = useMemo(() => new Intl.DateTimeFormat(idioma, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }), [idioma]);
  const porDia = useMemo(() => {
    const m = new Map<string, FechaPiloto[]>();
    for (const f of fechas) m.set(f.dia, [...(m.get(f.dia) ?? []), f]);
    return [...m.entries()];
  }, [fechas]);

  async function mandar(lista: { f: FechaPiloto; quitar?: boolean }[]) {
    if (!lista.length) return;
    setOcupado(true);
    setAviso(null);
    try {
      const r = await postJson<{ aprobadas: number }>("/api/anuncios/piloto", {
        aprobaciones: lista.map(({ f, quitar }) => {
          const v = valor(f);
          return { campanaId: f.campanaId, entradaId: f.entradaId, renderId: f.renderId, sello: f.cuentas.find((c) => c.id === v.cuentaId)?.sello, cuentaId: quitar ? null : v.cuentaId, titulo: v.titulo, descripcion: v.descripcion };
        }),
      });
      setAviso({ tipo: "ok", texto: lista.some((x) => x.quitar) ? t("quitada") : t("aprobadas", { n: r.aprobadas }) });
      setElegidas(new Set());
      await recargar();
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setOcupado(false);
    }
  }

  const aprobarElegidas = () => void mandar(seleccionadas.map((f) => ({ f })));
  const fmtDia = (d: string) => diaLargo.format(new Date(`${d}T12:00:00Z`));

  function resumenSemana() {
    return (
      datos && (
        <div className="tarjeta flex flex-wrap items-center gap-x-4 gap-y-2 p-3 text-sm">
          {fechas.length > 0 && (
            <div className="w-full space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span>{t("avance", { n: cuenta("publicada"), total: fechas.length })}</span>
                <span className="font-medium tabular-nums">{Math.floor(100 * cuenta("publicada") / fechas.length)}%</span>
              </div>
              <Barra etiqueta={t("avance", { n: cuenta("publicada"), total: fechas.length })} valor={Math.floor(100 * cuenta("publicada") / fechas.length) / 100} />
            </div>
          )}
          <span>{t("resumen.listas", { n: cuenta("listo") })}</span>
          <span className="text-tenue">{t("resumen.aprobadas", { n: cuenta("aprobada") })}</span>
          <span className="text-tenue">{t("resumen.faltan", { n: cuenta("sin-video") + cuenta("revisar") + cuenta("haciendose") })}</span>
          {listas.length > 0 && (
            <div className="ml-auto flex flex-wrap gap-2">
              <button type="button" className="boton" onClick={() => setElegidas(seleccionadas.length === listas.length ? new Set() : new Set(listas.map(clave)))}>
                {seleccionadas.length === listas.length ? t("ningunaElegida") : t("elegirTodas")}
              </button>
              <button type="button" className="boton boton-primario" disabled={ocupado || !seleccionadas.length} onClick={aprobarElegidas}>
                {ocupado ? t("aprobando") : t("aprobarElegidas", { n: seleccionadas.length })}
              </button>
            </div>
          )}
        </div>
      )
    );
  }

  function publicacionesSemana() {
    return (
      porDia.map(([dia, lista]) => (
        <div key={dia} className="space-y-2">
          <h2 className="font-semibold first-letter:uppercase">{fmtDia(dia)}</h2>
          <ul className="space-y-2">
            {lista.map((f) => {
              const k = clave(f);
              const v = valor(f);
              const destino = f.cuentas.find((c) => c.id === v.cuentaId);
              const set = (c: Partial<Cambio>) => setCambios((x) => ({ ...x, [k]: { ...v, ...c } }));
              const abiertaEsta = abierta === k;
              return (
                <li key={k} className="tarjeta space-y-2 p-3">
                  <div className="flex flex-wrap items-start gap-3">
                    {f.estado === "listo" && v.cuentaId && (
                      <input type="checkbox" className="mt-1 size-5" aria-label={t("elegir", { idea: f.idea })} checked={elegidas.has(k)}
                        onChange={(e) => setElegidas((s) => { const n = new Set(s); if (e.target.checked) n.add(k); else n.delete(k); return n; })} />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-medium">{f.idea || t("sinNombre")}</p>
                      <p className="text-xs text-tenue">
                        {f.hora} · {t(`redes.${f.red}` as "redes.youtube")} · <Link className="hover:underline" href={`/anuncios/${f.campanaId}?pestana=calendario`}>{f.campana}</Link>
                      </p>
                      {destino && (f.estado === "listo" || f.estado === "aprobada") && (
                        <p className="mt-1 break-words text-sm">
                          {destino.nombre} · {t(`acceso.${destino.privacidad}` as "acceso.privado")} · v{f.version}
                        </p>
                      )}
                      {f.error && <p className="mt-1 text-xs text-red-300">{f.error}</p>}
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${TONO[f.estado]}`}>{t(`estados.${f.estado}`)}</span>
                  </div>
                  <Acciones f={f} v={v} abierta={abiertaEsta} alAbrir={() => setAbierta(abiertaEsta ? null : k)} ocupado={ocupado}
                    aprobar={() => void mandar([{ f }])} quitar={() => void mandar([{ f, quitar: true }])} />
                  {abiertaEsta && (f.estado === "listo" || f.estado === "aprobada") && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {f.archivo && <video controls preload="metadata" aria-label={f.idea} className="max-h-72 w-full rounded-lg bg-black sm:col-span-2" src={archivo(f.archivo)} />}
                      {destino?.pie && <p className="whitespace-pre-wrap break-words text-sm text-tenue sm:col-span-2">{t("pieCuenta", { pie: destino.pie })}</p>}
                      <label className="space-y-1 text-sm">
                        <span className="etiqueta">{t("cuenta")}</span>
                        <select className="campo" value={v.cuentaId ?? ""} disabled={f.estado === "aprobada"} onChange={(e) => set({ cuentaId: e.target.value || null })}>
                          {!f.cuentas.length && <option value="">{t("sinCuenta")}</option>}
                          {f.cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.delNegocio ? ` · ${t("delNegocio")}` : ""}</option>)}
                        </select>
                      </label>
                      <label className="space-y-1 text-sm">
                        <span className="etiqueta">{t("tituloPub")}</span>
                        <input className="campo" maxLength={100} value={v.titulo} disabled={f.estado === "aprobada"} onChange={(e) => set({ titulo: e.target.value })} />
                      </label>
                      <label className="space-y-1 text-sm sm:col-span-2">
                        <span className="etiqueta">{t("texto")}</span>
                        <textarea className="campo min-h-24" maxLength={5000} value={v.descripcion} disabled={f.estado === "aprobada"} onChange={(e) => set({ descripcion: e.target.value })} />
                      </label>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <Link href="/anuncios" className="text-sm text-tenue hover:underline">← {t("volver")}</Link>
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <p className="mt-1 max-w-2xl text-sm text-tenue">{t("intro")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton" aria-label={t("anterior")} onClick={() => ir({ desde: sumarDias(desde, -7) })}>←</button>
        <button type="button" className="boton" onClick={() => ir({ desde: null })}>{t("estaSemana")}</button>
        <button type="button" className="boton" aria-label={t("siguiente")} onClick={() => ir({ desde: sumarDias(desde, 7) })}>→</button>
        <span className="text-sm font-medium first-letter:uppercase">{t("rango", { desde: fmtDia(desde), hasta: fmtDia(hasta) })}</span>
        {(negocios?.negocios.length ?? 0) > 1 && (
          <select className="campo !w-auto" aria-label={t("negocio")} value={negocio ?? ""} onChange={(e) => ir({ negocio: e.target.value || null })}>
            <option value="">{t("todos")}</option>
            {negocios!.negocios.map((x) => <option key={x.negocio.id} value={x.negocio.id}>{x.negocio.nombre}</option>)}
          </select>
        )}
        <Link className="boton ml-auto" href="/anuncios/calendario?vista=semana">{t("verCalendario")}</Link>
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {!datos && !error && <Cargando>{t("cargando")}</Cargando>}

      {resumenSemana()}

      {datos && !fechas.length && (
        <div className="tarjeta space-y-2 p-6 text-center">
          <p className="text-tenue">{t("vacia")}</p>
          <Link className="boton" href="/negocios">{t("irANegocios")}</Link>
        </div>
      )}

      {publicacionesSemana()}
    </section>
  );
}

function Acciones({ f, v, abierta, alAbrir, ocupado, aprobar, quitar }: {
  f: FechaPiloto; v: Cambio; abierta: boolean; alAbrir: () => void; ocupado: boolean; aprobar: () => void; quitar: () => void;
}) {
  const t = useTranslations("anuncios.semana");
  const campana = `/anuncios/${f.campanaId}`;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {f.estado === "listo" && (
        <>
          {v.cuentaId ? (
            <button type="button" className="boton boton-primario" disabled={ocupado} onClick={aprobar}>{t("aprobar")}</button>
          ) : (
            <Link className="boton" href="/cuentas">{t("conectarCuenta")}</Link>
          )}
          <button type="button" className="boton" aria-expanded={abierta} onClick={alAbrir}>{abierta ? t("cerrar") : t("revisarTexto")}</button>
        </>
      )}
      {f.estado === "aprobada" && (
        <>
          <span className="text-tenue">{t("seVaSola")}</span>
          <button type="button" className="boton" aria-expanded={abierta} onClick={alAbrir}>{abierta ? t("cerrar") : t("verTexto")}</button>
          <button type="button" className="boton" disabled={ocupado} onClick={quitar}>{t("quitar")}</button>
        </>
      )}
      {f.estado === "sin-video" && <Link className="boton" href={campana}>{t("hacerVideo")}</Link>}
      {f.estado === "otra-seccion" && <Link className="boton" href={campana}>{t("abrirCampana")}</Link>}
      {(f.estado === "revisar" || f.estado === "haciendose") && f.proyectoId && <Link className="boton" href={`/proyectos/${f.proyectoId}`}>{t("abrirVideo")}</Link>}
      {f.estado === "fallo" && f.revocable && <button type="button" className="boton" disabled={ocupado} onClick={quitar}>{t("quitar")}</button>}
      {f.estado === "fallo" && f.proyectoId && <Link className="boton" href={`/proyectos/${f.proyectoId}`}>{t("verQuePaso")}</Link>}
    </div>
  );
}
