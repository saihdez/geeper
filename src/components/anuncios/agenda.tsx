"use client";
/**
 * «Anuncios → Calendario» (`/anuncios/calendario`): lo planeado en cada campaña y las publicaciones reales,
 * por mes o por semana, con filtros de producto, red y campaña. En el teléfono es una agenda con sólo los días
 * que tienen algo. Datos: GET /api/anuncios/agenda (src/lib/anuncios/agenda.ts). Lo que se ve queda en la
 * dirección (?vista=&fecha=&negocio=&producto=&red=&campana=), así se puede volver o compartir la misma vista.
 */
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useCatalogoAnuncios } from "@/i18n/anuncios";
import type { Agenda, ItemAgenda } from "@/lib/anuncios/agenda";
import {
  NINGUNO,
  REDES_AGENDA,
  type RedAgenda,
  agruparPorDia,
  cuandoDe,
  esDia,
  filtrarAgenda,
  inicioDeVista,
  moverVista,
  semanasDe,
  tonoDe,
  type EnElDia,
  type FiltrosAgenda,
  type Tono,
  type VistaAgenda,
} from "@/lib/anuncios/agenda-vista";
import { SECCIONES_PIEZA } from "@/lib/paquetes/secciones";
import { IdProducto, nombreDeProducto } from "@/lib/productos";
import { useProductos } from "../use-productos";
import { Aviso, Cargando, pedir, useSondeo } from "../comun";
import { useNegociosMarketing } from "./elegir-negocio";
import { TODOS, useNegocioPedido } from "../de-negocio";

/** En el mes, cuántos videos caben por día; los demás quedan en «+N más», que abre esa semana. */
const POR_DIA_EN_EL_MES = 3;

const TONOS: Record<Tono, string> = {
  plan: "border-violet-500/60 bg-violet-500/15",
  hecho: "border-emerald-600/50 bg-emerald-600/10 opacity-70",
  programada: "border-sky-500/60 bg-sky-500/15",
  "en-curso": "border-sky-500/60 bg-sky-500/25",
  publicada: "border-emerald-500/60 bg-emerald-500/20",
  fallo: "border-red-500/70 bg-red-500/20",
  apagado: "border-slate-500/40 bg-slate-500/10 opacity-60",
};
/** Un punto de color por producto, para distinguirlos cuando se ven todos juntos (siempre el mismo para cada uno). */
const PUNTOS = ["bg-amber-400", "bg-pink-400", "bg-cyan-400", "bg-lime-400", "bg-violet-400", "bg-orange-400"] as const;
const punto = (id: string) => PUNTOS[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PUNTOS.length];
const CORTO: Record<RedAgenda, string> = { youtube: "YT", tiktok: "TT", instagram: "IG", facebook: "FB", linkedin: "IN" };

const dos = (n: number) => String(n).padStart(2, "0");
const hoyLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
};
const sinCambios = () => () => {};
const utc = (dia: string) => new Date(`${dia}T12:00:00Z`);

function useFiltros() {
  const q = useSearchParams();
  const producto = q.get("producto");
  const red = q.get("red");
  const vista: VistaAgenda = q.get("vista") === "semana" ? "semana" : "mes";
  const fecha = q.get("fecha");
  const filtros: FiltrosAgenda = {
    producto: producto === NINGUNO || IdProducto.safeParse(producto).success ? (producto as FiltrosAgenda["producto"]) : null,
    red: (REDES_AGENDA as readonly string[]).includes(red ?? "") ? (red as RedAgenda) : null,
    campana: q.get("campana") || null,
    negocio: null,
  };
  return { vista, fecha: esDia(fecha) ? fecha : null, filtros, q };
}

export function AgendaAnuncios() {
  const t = useTranslations("anuncios.agenda");
  // «Hoy» sólo en el navegador: en el servidor no se sabe la zona de quien mira.
  const hoy = useSyncExternalStore(sinCambios, hoyLocal, () => null);
  return hoy ? <Calendario hoy={hoy} /> : <Cargando>{t("cargando")}</Cargando>;
}

type Cambios = Record<string, string | null>;
type PorDia = Map<string, EnElDia[]>;
type Negocios = ReturnType<typeof useNegociosMarketing>["datos"];

/** Las campañas del filtro «Campaña»: sólo las del producto y el negocio elegidos. */
function campanasDelFiltro(campanas: Agenda["campanas"], filtros: FiltrosAgenda, pasa: (negocio: string | null) => boolean) {
  const delProducto = (c: Agenda["campanas"][number]) => filtros.producto === null || (filtros.producto === NINGUNO ? c.producto === null : c.producto === filtros.producto);
  return campanas.filter((c) => delProducto(c) && pasa(c.negocio));
}

export function Calendario({ hoy }: { hoy: string }) {
  const t = useTranslations("anuncios.agenda");
  const idioma = useLocale();
  const router = useRouter();
  const ruta = usePathname();
  const { vista, fecha, filtros, q } = useFiltros();
  const dia = inicioDeVista(vista, fecha ?? hoy);
  const semanas = useMemo(() => semanasDe(vista, dia), [vista, dia]);
  const desde = semanas[0]![0]!;
  const hasta = semanas.at(-1)![6]!;
  const url = `/api/anuncios/agenda?desde=${desde}&hasta=${hasta}`;
  const { datos, error, recargar } = useSondeo<Agenda>(url, 60_000, undefined, { recordar: true });
  const [abierto, setAbierto] = useState<ItemAgenda | null>(null);

  const ir = (cambios: Cambios) => {
    const n = new URLSearchParams(q.toString());
    for (const [k, v] of Object.entries(cambios)) {
      if (v === null) n.delete(k);
      else n.set(k, v);
    }
    const s = n.toString();
    router.replace(s ? `${ruta}?${s}` : ruta, { scroll: false });
  };

  const deNegocio = useNegocioPedido();
  const items = filtrarAgenda((datos?.items ?? []).filter((i) => deNegocio.pasa(i.negocio)), filtros);
  const { porDia, sinFecha } = agruparPorDia(items);
  const delMes = (d: string) => vista === "semana" || d.slice(0, 7) === dia.slice(0, 7);
  // Lo que cuenta es lo del mes (o la semana): los días vecinos que completan la cuadrícula no suman.
  const visibles = semanas.flat().filter(delMes).flatMap((d) => porDia.get(d) ?? []);
  const planeados = visibles.filter((x) => x.item.tipo === "plan").length;
  const publicados = visibles.filter((x) => x.item.tipo === "publicacion" && x.item.estado === "publicada").length;
  const conFiltros = filtros.producto !== null || filtros.red !== null || filtros.campana !== null || q.has("negocio");
  const { datos: negocios } = useNegociosMarketing();
  const campanas = campanasDelFiltro(datos?.campanas ?? [], filtros, deNegocio.pasa);
  const nombreCampana = useMemo(() => new Map((datos?.campanas ?? []).map((c) => [c.id, c.nombre])), [datos]);

  const titulo =
    vista === "mes"
      ? new Intl.DateTimeFormat(idioma, { month: "long", year: "numeric", timeZone: "UTC" }).format(utc(dia))
      : t("semanaDe", { fecha: new Intl.DateTimeFormat(idioma, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(utc(dia)) });
  const nombresDia = useMemo(() => semanas[0]!.map((d) => new Intl.DateTimeFormat(idioma, { weekday: "short", timeZone: "UTC" }).format(utc(d))), [semanas, idioma]);
  const diaLargo = useMemo(() => new Intl.DateTimeFormat(idioma, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }), [idioma]);

  const nadaPlaneado = datos !== null && datos.items.length === 0 && datos.campanas.length === 0;

  function agendaFiltrada() {
    return (
      datos && (
        <>
          <Cuadricula semanas={semanas} vista={vista} porDia={porDia} hoy={hoy} nombresDia={nombresDia} diaLargo={diaLargo} delMes={delMes} abrir={setAbierto} ir={ir} />
          <AgendaTelefono dias={semanas.flat().filter((d) => delMes(d) && (porDia.get(d)?.length ?? 0) > 0)} porDia={porDia} hoy={hoy} diaLargo={diaLargo} conFiltros={conFiltros} abrir={setAbierto} />
          {visibles.length === 0 && !nadaPlaneado && (
            <p className="hidden text-center text-sm text-tenue md:block">{conFiltros ? t("nadaConFiltros") : t("nada")}</p>
          )}
        </>
      )
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/anuncios" className="text-sm text-tenue hover:underline">← {t("volver")}</Link>
          <h1 className="titulo-pagina">{t("titulo")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-tenue">{t("intro")}</p>
        </div>
      </div>

      <BarraVista vista={vista} dia={dia} titulo={titulo} resumen={datos ? { planeados, publicados } : null} ir={ir} />
      <BarraFiltros filtros={filtros} negocio={deNegocio.id} negocios={negocios} campanas={campanas} conFiltros={conFiltros} ir={ir} />

      {error && <Aviso tipo="error">{t("error")}</Aviso>}
      {!datos && !error && <Cargando>{t("cargando")}</Cargando>}
      {nadaPlaneado && (
        <p className="tarjeta p-4 text-sm text-tenue">{t.rich("vacio", { modelo: (c) => <Link className="underline" href="/anuncios/plantillas">{c}</Link> })}</p>
      )}

      {datos && sinFecha.length > 0 && (
        <section aria-labelledby="agenda-sin-fecha" className="flex flex-wrap items-start gap-2">
          <h3 id="agenda-sin-fecha" className="py-1 text-xs font-semibold text-tenue">{t("sinFecha")}</h3>
          <ul className="flex min-w-0 flex-wrap gap-1">
            {sinFecha.map((i) => (
              <li key={i.id} className="max-w-60 min-w-0"><Ficha item={i} hora={null} abrir={setAbierto} /></li>
            ))}
          </ul>
        </section>
      )}

      {agendaFiltrada()}

      <Detalle item={abierto} campana={abierto?.campanaId ? nombreCampana.get(abierto.campanaId) ?? null : null} cerrar={() => setAbierto(null)} recargar={recargar} />
    </div>
  );
}

/** Mes o semana, anterior, hoy, siguiente, el título del rango y el resumen. */
function BarraVista({ vista, dia, titulo, resumen, ir }: { vista: VistaAgenda; dia: string; titulo: string; resumen: { planeados: number; publicados: number } | null; ir: (c: Cambios) => void }) {
  const t = useTranslations("anuncios.agenda");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="segmentado" role="group" aria-label={t("vista.elegir")}>
        {(["mes", "semana"] as const).map((v) => (
          <button key={v} type="button" className="segmento" aria-pressed={vista === v} onClick={() => ir({ vista: v === "mes" ? null : v })}>
            {t(`vista.${v}`)}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1">
        <button type="button" className="boton min-w-11 px-0 text-lg leading-none" aria-label={t("anterior")} onClick={() => ir({ fecha: moverVista(vista, dia, -1) })}><span aria-hidden>‹</span></button>
        <button type="button" className="boton" onClick={() => ir({ fecha: null })}>{t("hoy")}</button>
        <button type="button" className="boton min-w-11 px-0 text-lg leading-none" aria-label={t("siguiente")} onClick={() => ir({ fecha: moverVista(vista, dia, 1) })}><span aria-hidden>›</span></button>
      </div>
      <h2 className="min-w-0 text-lg font-semibold first-letter:uppercase" aria-live="polite">{titulo}</h2>
      {resumen && <p className="text-sm text-tenue tabular-nums">{t("resumen", resumen)}</p>}
    </div>
  );
}

/** Los filtros de negocio, producto, red y campaña, y «Quitar filtros». */
function BarraFiltros({ filtros, negocio, negocios, campanas, conFiltros, ir }: { filtros: FiltrosAgenda; negocio: string; negocios: Negocios; campanas: Agenda["campanas"]; conFiltros: boolean; ir: (c: Cambios) => void }) {
  const t = useTranslations("anuncios.agenda");
  const { productos } = useProductos();
  // Tus repos y, además, los productos de campañas guardadas cuyo repo ya no está en la lista.
  const ids = [...new Set([...(productos ?? []).map((p) => p.id), ...campanas.flatMap((c) => (c.producto ? [c.producto] : []))])];
  return (
    <div className="flex flex-wrap items-end gap-2">
      {(negocios?.negocios.length ?? 0) > 1 && (
        <Filtro etiqueta={t("filtros.negocio")} valor={negocio} cambiar={(v) => ir({ negocio: v || TODOS, campana: null })}
          opciones={[{ v: "", n: t("filtros.todos") }, ...(negocios?.negocios ?? []).map((x) => ({ v: x.negocio.id, n: x.negocio.nombre }))]} />
      )}
      <Filtro etiqueta={t("filtros.producto")} valor={filtros.producto ?? ""} cambiar={(v) => ir({ producto: v || null, campana: null })}
        opciones={[{ v: "", n: t("filtros.todos") }, ...ids.map((p) => ({ v: p, n: nombreDeProducto(p, productos ?? undefined) })), { v: NINGUNO, n: t("filtros.sinProducto") }]} />
      <Filtro etiqueta={t("filtros.red")} valor={filtros.red ?? ""} cambiar={(v) => ir({ red: v || null })}
        opciones={[{ v: "", n: t("filtros.todas") }, ...REDES_AGENDA.map((r) => ({ v: r, n: t(`redes.${r}`) }))]} />
      <Filtro etiqueta={t("filtros.campana")} valor={filtros.campana ?? ""} cambiar={(v) => ir({ campana: v || null })}
        opciones={[{ v: "", n: t("filtros.todas") }, ...campanas.map((c) => ({ v: c.id, n: c.nombre || t("sinTitulo") })), { v: NINGUNO, n: t("filtros.sinCampana") }]} />
      {conFiltros && <button type="button" className="boton" onClick={() => ir({ producto: null, red: null, campana: null, negocio: null })}>{t("filtros.quitar")}</button>}
    </div>
  );
}

/** Pantalla ancha: la cuadrícula. */
function Cuadricula({ semanas, vista, porDia, hoy, nombresDia, diaLargo, delMes, abrir, ir }: {
  semanas: string[][]; vista: VistaAgenda; porDia: PorDia; hoy: string; nombresDia: string[]; diaLargo: Intl.DateTimeFormat; delMes: (d: string) => boolean; abrir: (i: ItemAgenda) => void; ir: (c: Cambios) => void;
}) {
  return (
    <div className="tarjeta hidden overflow-hidden md:block">
      <div className="grid grid-cols-7 border-b border-borde text-xs font-medium text-tenue">
        {nombresDia.map((n) => <div key={n} className="px-2 py-1.5 first-letter:uppercase">{n}</div>)}
      </div>
      {semanas.map((semana) => (
        <div key={semana[0]} className="grid grid-cols-7 border-b border-borde last:border-b-0">
          {semana.map((d) => <CeldaDia key={d} d={d} lista={porDia.get(d) ?? []} vista={vista} hoy={hoy} diaLargo={diaLargo} delMes={delMes(d)} abrir={abrir} ir={ir} />)}
        </div>
      ))}
    </div>
  );
}

function CeldaDia({ d, lista, vista, hoy, diaLargo, delMes, abrir, ir }: { d: string; lista: EnElDia[]; vista: VistaAgenda; hoy: string; diaLargo: Intl.DateTimeFormat; delMes: boolean; abrir: (i: ItemAgenda) => void; ir: (c: Cambios) => void }) {
  const t = useTranslations("anuncios.agenda");
  const tope = vista === "mes" && lista.length > POR_DIA_EN_EL_MES + 1 ? POR_DIA_EN_EL_MES : lista.length;
  return (
    <div className={`min-w-0 border-r border-borde p-1 last:border-r-0 ${vista === "mes" ? "min-h-[5.5rem]" : "min-h-72"} ${delMes ? "" : "opacity-45"}`}>
      <p className={`mb-1 inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs tabular-nums ${d === hoy ? "bg-boton font-semibold text-white" : ""}`}>
        <span className="sr-only">{diaLargo.format(utc(d))}</span>
        <span aria-hidden>{Number(d.slice(8))}</span>
      </p>
      <ul className="space-y-0.5">
        {lista.slice(0, tope).map(({ item, hora }: EnElDia) => <li key={item.id}><Ficha item={item} hora={hora} abrir={abrir} entera={vista === "semana"} /></li>)}
      </ul>
      {lista.length > tope && (
        <button type="button" className="px-1.5 text-xs font-medium text-tenue hover:underline" onClick={() => ir({ vista: "semana", fecha: d })}
          aria-label={t("masAria", { fecha: diaLargo.format(utc(d)) })}>
          {t("mas", { n: lista.length - tope })}
        </button>
      )}
    </div>
  );
}

/** Teléfono: agenda con los días que tienen algo. */
function AgendaTelefono({ dias, porDia, hoy, diaLargo, conFiltros, abrir }: { dias: string[]; porDia: PorDia; hoy: string; diaLargo: Intl.DateTimeFormat; conFiltros: boolean; abrir: (i: ItemAgenda) => void }) {
  const t = useTranslations("anuncios.agenda");
  return (
    <div className="md:hidden">
      {!dias.length ? (
        <p className="tarjeta px-4 py-6 text-center text-sm text-tenue">{conFiltros ? t("nadaConFiltros") : t("nada")}</p>
      ) : (
        <ol className="space-y-3">
          {dias.map((d) => (
            <li key={d} className="tarjeta p-3">
              <p className="mb-2 text-sm font-medium first-letter:uppercase">
                {diaLargo.format(utc(d))}
                {d === hoy && <span className="ml-2 rounded-full bg-boton px-2 py-0.5 text-xs text-white">{t("hoy")}</span>}
              </p>
              <ul className="space-y-1">
                {porDia.get(d)!.map(({ item, hora }) => <li key={item.id}><Ficha item={item} hora={hora} abrir={abrir} grande /></li>)}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Filtro({ etiqueta, valor, cambiar, opciones }: { etiqueta: string; valor: string; cambiar: (v: string) => void; opciones: { v: string; n: string }[] }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="etiqueta">{etiqueta}</label>
      <select id={id} className="campo !w-auto max-w-[16rem]" value={valor} onChange={(e) => cambiar(e.target.value)}>
        {opciones.map((o) => <option key={o.v} value={o.v}>{o.n}</option>)}
      </select>
    </div>
  );
}

function useEstado() {
  const t = useTranslations("anuncios.agenda");
  return (item: ItemAgenda) => {
    if (item.tipo === "plan") return t(item.hecho ? "estados.hecho" : "estados.plan");
    if (item.estado === "pendiente") return t(item.momento ? "estados.programada" : "estados.pendiente");
    const e = item.estado as "subiendo" | "procesando" | "publicada" | "fallida" | "cancelada" | "borrador";
    return t.has(`estados.${e}` as never) ? t(`estados.${e}`) : item.estado;
  };
}

function Ficha({ item, hora, abrir, grande, entera }: { item: ItemAgenda; hora: string | null; abrir: (i: ItemAgenda) => void; grande?: boolean; /** Título completo, en varias líneas (vista de semana). */ entera?: boolean }) {
  const t = useTranslations("anuncios.agenda");
  const estado = useEstado()(item);
  const titulo = item.titulo || t("sinTitulo");
  const tono = tonoDe(item);
  const { productos } = useProductos();
  return (
    <button type="button" onClick={() => abrir(item)} title={`${titulo} · ${t(`redes.${item.red}`)} · ${estado}`}
      className={`flex w-full min-w-0 ${entera ? "flex-wrap" : ""} items-baseline gap-1 rounded-md border px-1.5 text-left transition-colors hover:brightness-125 ${grande ? "py-1.5 text-sm" : "py-0.5 text-xs"} ${TONOS[tono]}`}>
      {item.producto && <span className={`size-1.5 shrink-0 self-center rounded-full ${punto(item.producto)}`} aria-hidden />}
      {hora && <span className="shrink-0 font-medium tabular-nums">{hora}</span>}
      <span className="shrink-0 font-semibold" aria-hidden>{CORTO[item.red]}</span>
      <span className={`min-w-0 ${entera ? "break-words" : "truncate"} ${item.tipo === "publicacion" && item.estado === "cancelada" ? "line-through" : ""}`}>{titulo}</span>
      <span className="sr-only">· {t(`redes.${item.red}`)}{item.producto ? ` · ${nombreDeProducto(item.producto, productos ?? undefined)}` : ""} · {estado}</span>
    </button>
  );
}

type Td = ReturnType<typeof useTranslations<"anuncios.agenda.detalle">>;

/** «Jueves 17 de diciembre, 10:00», según sea fecha del plan, publicada o programada; sin hora si no hay. */
function textoCuando(td: Td, item: ItemAgenda | null, c: { dia: string; hora: string } | null, fecha: string): string {
  if (!item || !c) return td("sinHora");
  if (item.tipo === "plan") return td("planeado", { fecha, hora: c.hora });
  return item.estado === "publicada" ? td("publicada", { fecha, hora: c.hora }) : td("programada", { fecha, hora: c.hora });
}

export function Detalle({ item, campana, cerrar, recargar }: { item: ItemAgenda | null; campana: string | null; cerrar: () => void; recargar: () => Promise<void> }) {
  const t = useTranslations("anuncios.agenda");
  const td = useTranslations("anuncios.agenda.detalle");
  const idioma = useLocale();
  const cat = useCatalogoAnuncios();
  const estadoDe = useEstado();
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (item && !d.open) d.showModal();
    if (!item && d.open) d.close();
    setFallo(false);
  }, [item]);

  async function marcar(hecho: boolean) {
    if (!item || item.tipo !== "plan") return;
    setGuardando(true);
    setFallo(false);
    try {
      await pedir(`/api/anuncios/${item.campanaId}/calendario`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ entrada: item.entradaId, hecho }) });
      await recargar();
      cerrar();
    } catch {
      setFallo(true);
    } finally {
      setGuardando(false);
    }
  }

  const c = item ? cuandoDe(item) : null;
  const fecha = c ? new Intl.DateTimeFormat(idioma, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(utc(c.dia)) : "";
  const cuando = textoCuando(td, item, c, fecha);
  const seccion = item?.tipo === "plan" && item.seccion ? { ruta: SECCIONES_PIEZA[item.seccion].ruta, nombre: cat.seccion(item.seccion).nombre } : null;

  return (
    <dialog ref={ref} onClose={cerrar} onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }} aria-labelledby={idTitulo}
      className="ventana w-[min(30rem,calc(100vw-2rem))]">
      {item && (
        <div className="max-h-[85dvh] space-y-4 overflow-y-auto p-5">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 id={idTitulo} className="text-lg font-semibold break-words">{item.titulo || t("sinTitulo")}</h2>
              <p className="mt-1 text-sm text-tenue first-letter:uppercase">{cuando}</p>
            </div>
            <button type="button" className="boton-cerrar" onClick={cerrar} aria-label={td("cerrar")}>
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current" strokeWidth={2} strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>

          <DatosDelItem item={item} campana={campana} estado={estadoDe(item)} />

          {seccion && !item.proyectoId && (
            <p className="text-sm text-tenue">{td("sinVideo")} {td.rich("seHaceEn", { nombre: seccion.nombre, seccion: (x) => <Link className="underline" href={seccion.ruta}>{x}</Link> })}</p>
          )}
          {fallo && <Aviso tipo="error">{td("noSeGuardo")}</Aviso>}

          <AccionesDelItem item={item} guardando={guardando} marcar={(hecho) => void marcar(hecho)} />
        </div>
      )}
    </dialog>
  );
}

/** Dónde sale, su estado, la cuenta, el producto y la campaña. */
function DatosDelItem({ item, campana, estado }: { item: ItemAgenda; campana: string | null; estado: string }) {
  const t = useTranslations("anuncios.agenda");
  const td = useTranslations("anuncios.agenda.detalle");
  const cat = useCatalogoAnuncios();
  const { productos } = useProductos();
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
      <dt className="text-tenue">{td("donde")}</dt>
      <dd className="min-w-0 break-words">
        {item.tipo === "plan" ? cat.ubicacion(item.ubicacion) : t(`redes.${item.red}`)}
        <span className={`ml-2 inline-block rounded-full border px-2 text-xs ${TONOS[tonoDe(item)]}`}>{estado}</span>
      </dd>
      {item.tipo === "publicacion" && item.cuenta && (<><dt className="text-tenue">{td("cuenta")}</dt><dd className="min-w-0 break-words">{item.cuenta}</dd></>)}
      {item.producto && (<><dt className="text-tenue">{t("filtros.producto")}</dt><dd className="flex items-center gap-1.5"><span className={`size-2 rounded-full ${punto(item.producto)}`} aria-hidden />{nombreDeProducto(item.producto, productos ?? undefined)}</dd></>)}
      {campana !== null && (<><dt className="text-tenue">{td("campana")}</dt><dd className="min-w-0 break-words">{campana || t("sinTitulo")}</dd></>)}
    </dl>
  );
}

/** Marcar como hecha, ver en la red, abrir el video y abrir la campaña. */
function AccionesDelItem({ item, guardando, marcar }: { item: ItemAgenda; guardando: boolean; marcar: (hecho: boolean) => void }) {
  const t = useTranslations("anuncios.agenda");
  const td = useTranslations("anuncios.agenda.detalle");
  return (
    <div className="flex flex-wrap gap-2">
      {item.tipo === "plan" && (
        <button type="button" className={item.hecho ? "boton" : "boton boton-primario"} disabled={guardando} onClick={() => marcar(!item.hecho)}>
          {item.hecho ? td("desmarcar") : td("marcarHecho")}
        </button>
      )}
      {item.tipo === "publicacion" && item.url && (
        <a className="boton boton-primario" href={item.url} target="_blank" rel="noopener noreferrer">{td("verEnRed", { red: t(`redes.${item.red}`) })}</a>
      )}
      {item.proyectoId && <Link className="boton" href={`/proyectos/${item.proyectoId}`}>{td("abrirVideo")}</Link>}
      {item.campanaId && <Link className="boton" href={`/anuncios/${item.campanaId}?pestana=calendario`}>{td("abrirCampana")}</Link>}
    </div>
  );
}
