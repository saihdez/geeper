"use client";
/** «Webs»: un paso a la vez, de «¿para qué es?» al sitio descargado (docs/PLAN-WEBS.md). */
import { encargarWeb, TareasWeb } from "./tareas-web";
import { PuntoDePartida } from "./base-web";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useCatalogoWebs } from "@/i18n/invitaciones";
import type { Negocio } from "@/lib/negocios";
import { IDS_PRESET, type IdPreset } from "@/lib/perfil";
import { ruta } from "@/lib/web";
import { DIBUJOS } from "@/lib/webs/dibujos";
import { CATALOGO, ESTILOS, temasPara } from "@/lib/webs/catalogo";
import { numeroWhatsapp } from "@/lib/webs/contacto";
import { estiloEnUso, OBJETIVOS, TIPOS_SECCION, type IdEstiloWeb, type IdObjetivo, type IdTema, type Item, type NegocioWeb, type Seccion, type Web } from "@/lib/webs/esquema";
import { limpiarWeb } from "@/lib/webs/limpieza";
import { pendientes } from "@/lib/webs/revisar";
import { useDeNegocio } from "./de-negocio";
import { Aviso, CIRCULO_PASO, CLASE_PASO, pedir, postJson, useSondeo } from "./comun";
import { PartirDeOtraWeb, ReferenciaWeb } from "./partir-de-web";
import { archivoLibre, BuscarLibre } from "./buscar-libre";
import { Dibujo } from "./dibujo";
import { useNegocios } from "./use-negocios";
import { Vacio } from "./vacio";
import { GrupoVentanas, PartesAngosta, usePaginado } from "./ventanas";

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ── Lista ────────────────────────────────────────────────────────────────────────────────────────

interface Resumen {
  id: string;
  nombre: string;
  tema: IdTema;
  /** Los colores de la marca, si usa su identidad. */
  marca?: { fondo: string; acento: string };
  elegido: boolean;
  libre: boolean;
  actualizada: string;
  negocioId?: string | null;
}

export function PaginaWebs() {
  const t = useTranslations("invitaciones.webLista");
  const sites = useTranslations("shadySites");
  const cw = useCatalogoWebs();
  const formato = useFormatter();
  const { datos, error, recargar } = useSondeo<{ webs: Resumen[] }>("/api/webs", 30_000);
  const { visibles, barra, vacio } = useDeNegocio(datos?.webs);
  const { pagina, botones } = usePaginado(visibles ?? [], [10, 6], "", undefined, "geeper:por-ventana:webs");
  const [borrando, setBorrando] = useState<string | null>(null);
  const [falla, setFalla] = useState<string | null>(null);

  async function borrar(w: Resumen) {
    if (!confirm(t("confirmarBorrar", { nombre: w.nombre }))) return;
    setBorrando(w.id);
    setFalla(null);
    try {
      await pedir(`/api/webs/${w.id}`, { method: "DELETE" });
      await recargar();
    } catch (e) {
      setFalla(mensaje(e));
    } finally {
      setBorrando(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        {!!datos?.webs.length && <Link href="/webs/nueva" className="boton boton-primario">{t("nueva")}</Link>}
      </div>
      <p className="text-sm text-tenue">{t("intro")}</p>
      <TareasWeb alTerminar={recargar} />
      {(falla ?? error) && <Aviso tipo="error">{falla ?? error}</Aviso>}
      {datos && !datos.webs.length && (
        <Vacio dibujo="laptop" texto={t("vacio")} accion={{ texto: t("crearPrimera"), href: "/webs/nueva" }} ejemplo={t("vacioEjemplo")} />
      )}
      <PartirDeOtraWeb />
      {barra}
      {vacio}
      <ul className="grid gap-3 sm:grid-cols-2">
        {pagina.map((w) => (
          <li key={w.id} className="tarjeta flex flex-wrap items-center gap-2 p-2 pr-3">
            <Link href={`/webs/${w.id}`} className="flex min-w-0 flex-[1_1_12rem] items-center gap-3 rounded-[10px] p-1 hover:bg-white/5">
              <span className="h-12 w-12 shrink-0 rounded-lg border border-borde" style={{ background: `linear-gradient(135deg, ${(w.marca ?? ESTILOS[w.tema]).fondo} 55%, ${(w.marca ?? ESTILOS[w.tema]).acento} 55%)` }} aria-hidden />
              <span className="min-w-0">
                <span className="block truncate font-medium">{w.nombre}</span>
                <span className="block text-xs text-tenue">{w.libre ? t("aMano") : w.elegido ? t("estilo", { nombre: cw.estilo(w.marca ? "marca" : w.tema) }) : t("faltaEstilo")}</span>
                <span className="block text-xs text-tenue">{t("cambiada", { fecha: formato.dateTime(new Date(w.actualizada), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) })}</span>
              </span>
            </Link>
            <Link href={`/webs/${w.id}/disenar${w.libre ? "" : "?plantillas=1"}`} className="boton shrink-0">{w.libre ? t("abrirDisenador") : t("disenarAMano")}</Link>
            <Link className="boton" href={`/webs/nueva?base=${encodeURIComponent(w.id)}`}>{sites("usarBase")}</Link>
            <button type="button" className="boton shrink-0" disabled={borrando === w.id} aria-label={t("borrarNombre", { nombre: w.nombre })} onClick={() => void borrar(w)}>{t("borrar")}</button>
          </li>
        ))}
      </ul>
      {botones}
    </div>
  );
}

// ── Pasos ────────────────────────────────────────────────────────────────────────────────────────

const PASOS = ["paraQue", "eligeEstilo", "revisa", "publica"] as const;

function Pasos({ actual, ir }: { actual: number; ir?: (n: number) => void }) {
  const t = useTranslations("invitaciones.webPasos");
  return (
    <ol className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
      {PASOS.map((p, i) => {
        const estado = i === actual ? "actual" : i < actual ? "hecho" : "pendiente";
        const puede = !!ir && i >= 1 && i !== actual;
        return (
          <li key={p}>
            <button type="button" disabled={!puede} aria-current={i === actual ? "step" : undefined} className={`zona-toque flex items-center gap-1.5 ${CLASE_PASO[estado]}`} onClick={() => ir?.(i)}>
              <span className={`grid h-5 w-5 place-items-center rounded-full text-xs font-bold ${CIRCULO_PASO[estado]}`}>{estado === "hecho" ? "✓" : i + 1}</span>
              {t(p)}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// ── Paso 1 ───────────────────────────────────────────────────────────────────────────────────────

type Borrador = Omit<NegocioWeb, "logo">;
const SIN_DATOS: Borrador = { nombre: "", preset: "generico", idioma: "es" };

/** Lo que «Mis negocios» ya sabe, repartido en los campos de la web. */
function desdeNegocio(n: Negocio): Borrador {
  const esNumero = /wa\.me|whatsapp|^\+?[\d\s-]{8,}$/i.test(n.enlace);
  return {
    nombre: n.nombre,
    preset: n.preset,
    idioma: n.idioma,
    ciudad: n.ciudad,
    color: n.colores?.principal,
    whatsapp: esNumero ? (numeroWhatsapp(n.enlace) ?? undefined) : undefined,
    enlace: esNumero || n.enlace === "-" ? undefined : n.enlace,
  };
}

function Campo({ etiqueta, valor, poner, largo, ...resto }: { etiqueta: string; valor: string | undefined; poner: (v: string) => void; largo?: boolean } & { placeholder?: string; maxLength?: number; inputMode?: "tel" | "email" | "url" }) {
  return (
    <label className="block">
      <span className="etiqueta">{etiqueta}</span>
      {largo
        ? <textarea className="campo" rows={3} value={valor ?? ""} onChange={(e) => poner(e.target.value)} {...resto} />
        : <input className="campo" value={valor ?? ""} onChange={(e) => poner(e.target.value)} {...resto} />}
    </label>
  );
}

function CamposContacto({ d, cambiar }: { d: Borrador; cambiar: (c: Partial<Borrador>) => void }) {
  const t = useTranslations("invitaciones.webContacto");
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Campo etiqueta={t("whatsapp")} valor={d.whatsapp} poner={(whatsapp) => cambiar({ whatsapp })} inputMode="tel" placeholder={t("whatsappEjemplo")} maxLength={30} />
      <Campo etiqueta={t("correo")} valor={d.correo} poner={(correo) => cambiar({ correo })} inputMode="email" />
      <Campo etiqueta={t("ciudad")} valor={d.ciudad} poner={(ciudad) => cambiar({ ciudad })} maxLength={80} />
      <Campo etiqueta={t("direccion")} valor={d.direccion} poner={(direccion) => cambiar({ direccion })} maxLength={160} />
      <Campo etiqueta={t("enlace")} valor={d.enlace} poner={(enlace) => cambiar({ enlace })} inputMode="url" maxLength={300} />
    </div>
  );
}

export function NuevaWeb() {
  const inicial = useSearchParams().get("base") ?? "";
  const [base, elegirBase] = useState(inicial);
  const listaWebs = useTranslations("invitaciones.webLista");
  const { datos: guardadas, recargar: recargarBases } = useSondeo<{ webs: Resumen[] }>("/api/webs", 30_000);
  const t = useTranslations("invitaciones.webNueva");
  const cw = useCatalogoWebs();
  const { lista } = useNegocios();
  const [origen, setOrigen] = useState<string | null>(null);
  const [propio, setPropio] = useState<{ de: string; datos: Borrador; logo?: string } | null>(null);
  const [objetivo, setObjetivo] = useState<IdObjetivo>("escriban");
  const [link, setLink] = useState("");
  const [ocupado, setOcupado] = useState<"leer" | "crear" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Su negocio ya puesto; «otro» para escribirlo o traerlo de un enlace.
  const elegido = origen ?? lista?.activo ?? "otro";
  const negocio = lista?.negocios.find((n) => n.id === elegido);
  const tocado = propio?.de === elegido ? propio : null;
  const d = tocado?.datos ?? (negocio ? desdeNegocio(negocio) : SIN_DATOS);
  const logo = tocado ? tocado.logo : negocio?.logo;
  const cambiar = (c: Partial<Borrador>) => setPropio({ de: elegido, datos: { ...d, ...c }, logo });

  async function leer() {
    setOcupado("leer");
    setError(null);
    try {
      const r = await postJson<{ nombre?: string; descripcion?: string; preset?: IdPreset; enlace: string; idioma?: string; ciudad?: string; color?: string; logo?: string; whatsapp?: string }>("/api/perfil/analizar", { url: link });
      setPropio({
        de: "otro",
        logo: r.logo,
        datos: { nombre: r.nombre ?? "", descripcion: r.descripcion, preset: r.preset ?? "generico", enlace: r.enlace, idioma: r.idioma ?? "es", ciudad: r.ciudad, color: r.color, whatsapp: r.whatsapp },
      });
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setOcupado(null);
    }
  }

  async function crear() {
    setOcupado("crear");
    setError(null);
    try {
      await encargarWeb("/api/webs?fondo=ajustes", { negocio: d, objetivo, logo, marca: elegido === "otro" ? undefined : elegido });
      setOcupado(null);
    } catch (e) {
      setError(mensaje(e));
      setOcupado(null);
    }
  }

  const desdeBase = guardadas?.webs.some(w => w.id === base);
  if (!lista && origen === null) return <p className="text-sm text-tenue">{t("cargando")}</p>;
  return (
    <div className="space-y-3 max-lg:space-y-2">
      <div className="space-y-2 lg:flex lg:items-center lg:gap-6 lg:space-y-0">
        <Link href="/webs" className="zona-toque block w-fit text-xs text-tenue hover:text-white">{t("volver")}</Link>
        {!desdeBase && <Pasos actual={0} />}
      </div>
      <h1 className="titulo-pagina">{desdeBase ? listaWebs("nueva") : t("titulo")}</h1>

      <TareasWeb alTerminar={recargarBases} />
      <PuntoDePartida seleccion={[base, elegirBase]} webs={guardadas?.webs} ocupado={ocupado !== null}>
        {/* En el teléfono, el negocio y cómo contactarlo van en dos pestañas. */}
        <PartesAngosta grupo="webNueva" etiqueta={t("titulo")} items={[
          { id: "negocio", titulo: t("pestanaNegocio"), contenido: (
            <>
              <fieldset className="space-y-2">
                <legend className="etiqueta">{t("deQueNegocio")}</legend>
                <div className="flex flex-wrap gap-2">
                  {lista?.negocios.map((n) => (
                    <button key={n.id} type="button" className="opcion" aria-pressed={elegido === n.id} onClick={() => setOrigen(n.id)}>{n.nombre}</button>
                  ))}
                  <button type="button" className="opcion" aria-pressed={elegido === "otro"} onClick={() => setOrigen("otro")}>{t("otro")}</button>
                </div>
              </fieldset>

              {elegido === "otro" && (
                <div className="tarjeta space-y-2 p-4">
                  <p className="text-sm text-tenue">{t("yaTiene")}</p>
                  <div className="flex flex-wrap gap-2">
                    <input aria-label={t("enlaceEtiqueta")} className="campo flex-1" inputMode="url" placeholder={t("enlaceEjemplo")} value={link} onChange={(e) => setLink(e.target.value)} />
                    <button type="button" className="boton" disabled={!link.trim() || ocupado !== null} onClick={() => void leer()}>{ocupado === "leer" ? t("leyendo") : t("leer")}</button>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <Campo etiqueta={t("nombre")} valor={d.nombre} poner={(nombre) => cambiar({ nombre })} maxLength={80} />
                <Campo etiqueta={t("queHacen")} valor={d.descripcion} poner={(descripcion) => cambiar({ descripcion })} largo maxLength={400} placeholder={t("queHacenEjemplo")} />
                <label className="block">
                  <span className="etiqueta">{t("tipo")}</span>
                  <select className="campo" value={d.preset} onChange={(e) => cambiar({ preset: e.target.value as IdPreset })}>
                    {IDS_PRESET.map((id) => <option key={id} value={id}>{cw.negocio(id)}</option>)}
                  </select>
                </label>
              </div>
            </>
          ) },
          { id: "contacto", titulo: t("pestanaContacto"), contenido: (
            <>
              <CamposContacto d={d} cambiar={cambiar} />
              <fieldset className="space-y-2">
                <legend className="etiqueta">{t("lograr")}</legend>
                <div className="flex flex-wrap gap-2">
                  {OBJETIVOS.map((o) => <button key={o} type="button" className="opcion max-sm:px-2.5 max-sm:py-1.5" aria-pressed={objetivo === o} onClick={() => setObjetivo(o)}>{cw.objetivo(o)}</button>)}
                </div>
              </fieldset>
            </>
          ) },
        ]} />

        {error && <Aviso tipo="error">{error}</Aviso>}
        <button type="button" className="boton boton-primario" disabled={!d.nombre.trim() || ocupado !== null} onClick={() => void crear()}>
          {ocupado === "crear" ? t(elegido === "otro" ? "momento" : "leyendoMarca") : d.nombre.trim() ? t("verEstilos") : t("faltaNombre")}
        </button>
      </PuntoDePartida>
    </div>
  );
}

// ── La web ───────────────────────────────────────────────────────────────────────────────────────

const urlVista = (w: Web, extra = "") => `/api/webs/${w.id}/vista?v=${encodeURIComponent(w.actualizada)}${extra}`;

/** La página dentro de un marco del ancho pedido, achicado para que quepa. */
function Marco({ src, titulo, ancho, alto }: { src: string; titulo: string; ancho: number; alto: number }) {
  const caja = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const o = new ResizeObserver(() => setEscala(Math.min(1, el.clientWidth / ancho)));
    o.observe(el);
    return () => o.disconnect();
  }, [ancho]);
  return (
    <div ref={caja} className="w-full overflow-hidden" style={{ height: alto }}>
      <iframe title={titulo} src={ruta(src)} sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" className="mx-auto block rounded-lg border border-borde bg-white"
        style={{ width: ancho, height: alto / escala, transform: `scale(${escala})`, transformOrigin: "top left" }} />
    </div>
  );
}

/** Primero los estilos que mejor le van a este negocio, de a tres; los demás, en las páginas que siguen. */
function ElegirEstilo({ web, ocupado, usar }: { web: Web; ocupado: boolean; usar: (tema: IdEstiloWeb) => void }) {
  const t = useTranslations("invitaciones.webVista");
  const cw = useCatalogoWebs();
  const estilos: IdEstiloWeb[] = [...(web.estilo.marca ? ["marca" as const] : []), ...temasPara(web.negocio)];
  const { pagina, botones } = usePaginado(estilos, [3, 1]);
  return (
    <div className="space-y-4">
      <ul className="grid gap-4 md:grid-cols-3">
        {pagina.map((tema) => (
          <li key={tema} className="tarjeta min-w-0 space-y-2 p-3">
            <Marco src={urlVista(web, `&tema=${tema}`)} titulo={t("vistaEstilo", { nombre: cw.estilo(tema) })} ancho={390} alto={420} />
            <p className="text-sm">
              <b>{cw.estilo(tema)}</b> · {cw.estiloDesc(tema)}
              {tema === estilos[0] && <span className="ml-1 text-xs text-acento">{t("recomendado")}</span>}
            </p>
            <button type="button" className={`boton ${tema === estiloEnUso(web) ? "boton-primario" : ""}`} disabled={ocupado} onClick={() => usar(tema)}>
              {t("usar", { nombre: cw.estilo(tema) })}
            </button>
          </li>
        ))}
      </ul>
      {botones}
    </div>
  );
}

export function VistaWeb({ id }: { id: string }) {
  const t = useTranslations("invitaciones.webVista");
  const cw = useCatalogoWebs();
  const router = useRouter();
  const { datos, error, recargar } = useSondeo<{ web: Web; deshacer: boolean; relleno?: boolean; adornos?: boolean }>(`/api/webs/${id}`, 600_000);
  // «Listo: publicar» del diseñador llega con ?paso=3. Mientras carga se ve «Cargando…»: no hay salto.
  const [paso, setPaso] = useState<number | null>(() => (typeof location !== "undefined" && new URLSearchParams(location.search).get("paso") === "3" ? 3 : null));
  const [vista, setVista] = useState<"telefono" | "computadora" | "original">("telefono");
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const [ancla, setAncla] = useState("");
  const web = datos?.web;
  if (error) return <Aviso tipo="error">{error}</Aviso>;
  if (!web) return <p className="text-sm text-tenue">{t("cargando")}</p>;
  const actual = paso ?? (web.elegido ? 2 : 1);
  // La vista entra en la ventana, sin bajar.
  const altoVista = Math.min(720, Math.max(480, window.innerHeight - 270));

  async function hacer(cambio: object, seccion?: string): Promise<boolean> {
    setOcupado(true);
    setFalla(null);
    try {
      await pedir(`/api/webs/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(cambio) });
      if (seccion) setAncla(`#s-${seccion}`);
      await recargar();
      return true;
    } catch (e) {
      setFalla(mensaje(e));
      return false;
    } finally {
      setOcupado(false);
    }
  }

  async function borrar() {
    if (!confirm(t("confirmarBorrar"))) return;
    await pedir(`/api/webs/${id}`, { method: "DELETE" });
    router.push("/webs");
  }

  const accionesWeb = function () {
    return (
      actual === 2 && !web.libre && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-3">
            <div className="tarjeta flex flex-wrap items-center justify-between gap-2 p-3">
              <p className="min-w-0 flex-1 text-sm text-tenue">{t("quieresMoverlo")}</p>
              <Link href={`/webs/${id}/disenar`} className="boton">{t("disenarAMano")}</Link>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="boton" disabled={!datos.deshacer || ocupado} onClick={() => void hacer({ accion: "deshacer" })}>{t("deshacer")}</button>
            </div>
            <div className="space-y-1">
              <span className="etiqueta">{t("movimiento")}</span>
              <div className="segmentado" role="group" aria-label={t("movimiento")}>
                {(["ninguno", "suave", "vivo", "profundo"] as const).map((m) => (
                  <button key={m} type="button" className="segmento" disabled={ocupado} aria-pressed={web.estilo.movimiento === m} onClick={() => void hacer({ accion: "movimiento", movimiento: m })}>{t(`movimientos.${m}`)}</button>
                ))}
              </div>
            </div>
            <GrupoVentanas grupo={`web-${id}`} etiqueta={t("partes")} arriba items={web.secciones.map((s, i) => ({ id: s.id, titulo: cw.seccion(s.tipo), aviso: !!s.borrador, contenido: (
              <TarjetaSeccion webId={id} s={s} ocupado={ocupado} hacer={hacer}
                sube={!CATALOGO[web.secciones[i - 1]?.tipo ?? "menu"].fija} baja={!CATALOGO[web.secciones[i + 1]?.tipo ?? "pie"].fija} />
            ) }))} />
            <Agregar web={web} ocupado={ocupado} hacer={hacer} />
            <button type="button" className="boton boton-primario" onClick={() => setPaso(3)}>{t("seguirPublicar")}</button>
          </div>
          <div className="min-w-0 space-y-2">
            <div className="flex gap-2">
              <button type="button" className="opcion" aria-pressed={vista === "telefono"} onClick={() => setVista("telefono")}>{t("telefono")}</button>
              <button type="button" className="opcion" aria-pressed={vista === "computadora"} onClick={() => setVista("computadora")}>{t("computadora")}</button>
              {web.origen && <button type="button" className="opcion" aria-pressed={vista === "original"} onClick={() => setVista("original")}>{t("original")}</button>}
            </div>
            <div className="lg:sticky lg:top-4">
              {vista === "original" ? <ReferenciaWeb web={web} /> : <Marco key={vista} src={urlVista(web) + ancla} titulo={t("vistaWeb")} ancho={vista === "telefono" ? 390 : 1280} alto={altoVista} />}
            </div>
          </div>
        </div>
      )
    );
  };

  return (
    <div className="space-y-5">
      <Link href="/webs" className="zona-toque text-xs text-tenue hover:text-white">{t("volver")}</Link>
      <Pasos actual={actual} ir={setPaso} />
      <h1 className="titulo-pagina">{web.negocio.nombre}</h1>
      {falla && <Aviso tipo="error">{falla}</Aviso>}

      {actual === 1 && (
        <>
          <p className="text-sm text-tenue">{t("asiQuedaria")}</p>
          <ElegirEstilo web={web} ocupado={ocupado} usar={async (tema) => { if (await hacer({ accion: "estilo", tema })) setPaso(2); }} />
          <div className="tarjeta flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0 flex-1">
              <h2 className="font-medium">{t("prefieres")}</h2>
              <p className="text-sm text-tenue">{t("prefieresAyuda")}</p>
            </div>
            <Link href={`/webs/${id}/disenar?plantillas=1`} className="boton">{t("disenarAMano")}</Link>
          </div>
        </>
      )}

      {actual === 2 && web.libre && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <div className="tarjeta min-w-0 space-y-3 p-4">
            <h2 className="font-medium">{t("libreTitulo")}</h2>
            <p className="text-sm text-tenue">{t("libreAyuda")}</p>
            <div className="flex flex-wrap gap-2">
              <Link href={`/webs/${id}/disenar`} className="boton boton-primario">{t("abrirDisenador")}</Link>
              <button type="button" className="boton" onClick={() => setPaso(3)}>{t("seguirPublicar")}</button>
            </div>
          </div>
          <div className="min-w-0 space-y-2">
            <div className="flex gap-2">
              <button type="button" className="opcion" aria-pressed={vista === "telefono"} onClick={() => setVista("telefono")}>{t("telefono")}</button>
              <button type="button" className="opcion" aria-pressed={vista === "computadora"} onClick={() => setVista("computadora")}>{t("computadora")}</button>
              {web.origen && <button type="button" className="opcion" aria-pressed={vista === "original"} onClick={() => setVista("original")}>{t("original")}</button>}
            </div>
            {vista === "original" ? <ReferenciaWeb web={web} /> : <Marco key={vista} src={urlVista(web)} titulo={t("vistaWeb")} ancho={vista === "telefono" ? 390 : 1280} alto={altoVista} />}
          </div>
        </div>
      )}

      {accionesWeb()}

      {actual === 3 && <Publicar web={web} revision={datos} ocupado={ocupado} hacer={hacer} irA={() => setPaso(2)} borrar={borrar} />}
    </div>
  );
}

type Hacer = (cambio: object, seccion?: string) => Promise<boolean>;

const CON_FOTO: readonly string[] = ["equipo", "galeria", "aliados"];
const CON_ETIQUETA: readonly string[] = ["precios", "muestra", "opiniones", "equipo"];
/** Partes con nombres propios para sus campos: «Nombre» y «Puesto» en vez de «Título del punto». */
const CON_NOMBRES = ["opiniones", "equipo", "galeria", "aliados", "lugar"] as const;
type ConNombres = (typeof CON_NOMBRES)[number];

type UsarFotos = (nombres: string[]) => void | Promise<unknown>;
type SubirFotos = (archivos: FileList | null, usar: UsarFotos) => Promise<void>;

/** Una foto libre que no pide nombrar al autor: en la página no hay dónde ponerlo. */
function FotoDeInternet({ webId, sugerida = "", ocupado, usar }: { webId: string; sugerida?: string; ocupado: boolean; usar: UsarFotos }) {
  const tl = useTranslations("mediosLibres");
  return (
    <BuscarLibre tipo="imagen" sinCredito texto={tl("enEscena")} usar={tl("usarFoto")} sugerida={sugerida} ocupado={ocupado}
      elegir={async (m) => usar(await subirFotos(webId, [await archivoLibre(m)]))} />
  );
}

function FotoItem({ webId, tipo, x, ocupado, subir, poner }: { webId: string; tipo: Seccion["tipo"]; x: Item; ocupado: boolean; subir: SubirFotos; poner: (c: Partial<Item>) => void }) {
  const t = useTranslations("invitaciones.webSeccion");
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- archivo local de la web, ya achicado */}
      {x.imagen && <img src={`/api/webs/${webId}/medios/${x.imagen}`} alt="" className="h-14 w-14 rounded-lg border border-borde object-cover" />}
      <BotonFoto texto={t(x.imagen ? "cambiarFoto" : tipo === "aliados" ? "ponerLogo" : "ponerFoto")} ocupado={ocupado} elegir={(a) => void subir(a, ([imagen]) => poner({ imagen }))} />
      {tipo !== "aliados" && tipo !== "equipo" && tipo !== "opiniones" && <FotoDeInternet webId={webId} sugerida={x.titulo} ocupado={ocupado} usar={([imagen]) => poner({ imagen })} />}
      {x.imagen && tipo !== "galeria" && <button type="button" className="boton" onClick={() => poner({ imagen: undefined })}>{t("quitarFoto")}</button>}
    </div>
  );
}

/** Los campos de un punto de la sección (un precio, una persona, una foto…). */
function CampoItem({ webId, s: { tipo }, x, i, ocupado, subir, poner, quitar }: { webId: string; s: Seccion; x: Item; i: number; ocupado: boolean; subir: SubirFotos; poner: (c: Partial<Item>) => void; quitar: () => void }) {
  const t = useTranslations("invitaciones.webSeccion");
  const propios = CON_NOMBRES.find((x): x is ConNombres => x === tipo);
  // Una foto o un aliado llevan sólo su nombre.
  const conTexto = propios === "galeria" || propios === "aliados" ? undefined : propios;
  return (
    <fieldset className="space-y-1 rounded-lg border border-borde p-2">
      <legend className="etiqueta">{t("punto", { n: i + 1 })}</legend>
      <input aria-label={propios ? `${t(`campos.${propios}.titulo`)} (${i + 1})` : t("tituloPunto", { n: i + 1 })} placeholder={propios && t(`campos.${propios}.titulo`)} className="campo" maxLength={160} value={x.titulo} onChange={(e) => poner({ titulo: e.target.value })} />
      {tipo !== "galeria" && tipo !== "aliados" && <textarea aria-label={conTexto ? `${t(`campos.${conTexto}.texto`)} (${i + 1})` : t("textoPunto", { n: i + 1 })} placeholder={conTexto && t(`campos.${conTexto}.texto`)} className="campo" rows={2} maxLength={600} value={x.texto} onChange={(e) => poner({ texto: e.target.value })} />}
      {CON_ETIQUETA.includes(tipo) && <Campo etiqueta={t(tipo === "precios" ? "precio" : tipo === "opiniones" ? "quienEs" : tipo === "equipo" ? "puesto" : "textoArriba")} valor={x.etiqueta} poner={(etiqueta) => poner({ etiqueta })} maxLength={60} />}
      {(tipo === "precios" || tipo === "muestra" || tipo === "detalle") && <Campo etiqueta={t("incluye")} valor={x.puntos?.join("\n")} poner={(v) => poner({ puntos: v.split("\n") })} largo />}
      {CON_FOTO.includes(tipo) && <FotoItem webId={webId} tipo={tipo} x={x} ocupado={ocupado} subir={subir} poner={poner} />}
      <button type="button" className="boton" onClick={quitar}>{t(tipo === "galeria" ? "quitarFoto" : "quitarPunto")}</button>
    </fieldset>
  );
}

function FotoPortada({ webId, s, ocupado, subiendo, subir, hacer }: { webId: string; s: Seccion; ocupado: boolean; subiendo: boolean; subir: SubirFotos; hacer: Hacer }) {
  const t = useTranslations("invitaciones.webSeccion");
  return (
      <>
        <BotonFoto texto={t(s.datos.imagenes?.length ? "cambiarFoto" : "ponerFoto")} ocupado={ocupado || subiendo} elegir={(a) => void subir(a, ([imagen]) => hacer({ accion: "foto", seccion: s.id, imagen }, s.id))} />
        <FotoDeInternet webId={webId} ocupado={ocupado || subiendo} usar={([imagen]) => hacer({ accion: "foto", seccion: s.id, imagen }, s.id)} />
        {!!s.datos.imagenes?.length && <button type="button" className="boton" disabled={ocupado} onClick={() => void hacer({ accion: "foto", seccion: s.id, imagen: null }, s.id)}>{t("quitarFoto")}</button>}
      </>
  );
}

function MoverSeccion({ s, sube, baja, ocupado, hacer }: { s: Seccion; sube: boolean; baja: boolean; ocupado: boolean; hacer: Hacer }) {
  const t = useTranslations("invitaciones.webSeccion");
  return (
    <>
      <button type="button" className="boton" disabled={ocupado || !sube} onClick={() => void hacer({ accion: "mover", seccion: s.id, hacia: "arriba" }, s.id)}>{t("subir")}</button>
      <button type="button" className="boton" disabled={ocupado || !baja} onClick={() => void hacer({ accion: "mover", seccion: s.id, hacia: "abajo" }, s.id)}>{t("bajar")}</button>
      <button type="button" className="boton" disabled={ocupado} onClick={() => void hacer({ accion: "quitar", seccion: s.id })}>{t("quitar")}</button>
    </>
  );
}

function ElegirDibujo({ s, ocupado, hacer }: { s: Seccion; ocupado: boolean; hacer: Hacer }) {
  const t = useTranslations("invitaciones.webSeccion");
  const cw = useCatalogoWebs();
  return (
    <div className="space-y-2 border-t border-borde pt-3">
      <p className="text-xs text-tenue">{t("dibujoAyuda")}</p>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" role="group" aria-label={t("dibujo")}>
        {DIBUJOS.map((d) => (
          <button key={d} type="button" className="opcion-tarjeta min-w-0 px-1 pb-2 pt-1 text-xs" disabled={ocupado} aria-pressed={s.datos.dibujo === d}
            onClick={() => void hacer({ accion: "dibujo", seccion: s.id, dibujo: d }, s.id)}>
            <Dibujo nombre={d} />
            <span className="block text-center">{cw.dibujo(d)}</span>
          </button>
        ))}
      </div>
      {s.datos.dibujo && <button type="button" className="boton" disabled={ocupado} onClick={() => void hacer({ accion: "dibujo", seccion: s.id, dibujo: null }, s.id)}>{t("sinDibujo")}</button>}
    </div>
  );
}

/** `children`: los puntos de la sección, que van donde los pide su catálogo. */
function EditarTextos({ s, editando, cambiar, ocupado, guardar, children }: { s: Seccion; editando: Seccion["datos"]; cambiar: (d: Seccion["datos"]) => void; ocupado: boolean; guardar: () => void; children: React.ReactNode }) {
  const t = useTranslations("invitaciones.webSeccion");
  const cw = useCatalogoWebs();
  const items: Item[] = editando.items ?? [];
  return (
    <form className="space-y-2 border-t border-borde pt-3" onSubmit={(e) => { e.preventDefault(); guardar(); }}>
      {CATALOGO[s.tipo].campos.map((c) =>
        c === "items" ? (
          <div key={c} className="space-y-2">
            {children}
            {s.tipo !== "galeria" && <button type="button" className="boton" disabled={items.length >= 12} onClick={() => cambiar({ ...editando, items: [...items, { titulo: "", texto: "" }] })}>{t(s.tipo === "lugar" ? "agregarHorario" : "agregarPunto")}</button>}
          </div>
        ) : (
          <Campo key={c} etiqueta={s.tipo === "menu" && c === "sobretitulo" ? t("franja") : cw.campo(c)} valor={editando[c]} poner={(v) => cambiar({ ...editando, [c]: v })} largo={c === "texto"}
            maxLength={c === "texto" ? 600 : c === "titulo" ? 160 : c === "sobretitulo" ? 80 : 30} />
        ),
      )}
      <button type="submit" className="boton boton-primario" disabled={ocupado}>{t("guardarTextos")}</button>
    </form>
  );
}

function TarjetaSeccion({ webId, s, sube, baja, ocupado, hacer }: { webId: string; s: Seccion; sube: boolean; baja: boolean; ocupado: boolean; hacer: Hacer }) {
  const t = useTranslations("invitaciones.webSeccion");
  const cw = useCatalogoWebs();
  const info = CATALOGO[s.tipo];
  const [editando, setEditando] = useState<Seccion["datos"] | null>(null);
  const [eligiendo, setEligiendo] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [fallaFoto, setFallaFoto] = useState<string | null>(null);
  const items: Item[] = editando?.items ?? [];
  const ponerItem = (i: number, c: Partial<Item>) => setEditando({ ...editando, items: items.map((x, j) => (j === i ? { ...x, ...c } : x)) });

  async function subir(archivos: FileList | null, usar: UsarFotos) {
    if (!archivos?.length) return;
    setSubiendo(true);
    setFallaFoto(null);
    try {
      await usar(await subirFotos(webId, [...archivos].slice(0, 12)));
    } catch (e) {
      setFallaFoto(mensaje(e));
    } finally {
      setSubiendo(false);
    }
  }

  const sumarAGaleria = (nombres: string[]) =>
    hacer({ accion: "textos", seccion: s.id, datos: { items: [...(s.datos.items ?? []), ...nombres.map((imagen) => ({ titulo: "", texto: "", imagen }))].slice(0, 12) } }, s.id);
  async function guardar({ imagenes: _imagenes, ...textos }: Seccion["datos"]) {
    const items = textos.items?.map((x) => ({ ...x, puntos: x.puntos?.filter((p) => p.trim()) })).filter((x) => x.titulo.trim() || x.imagen || x.puntos?.length);
    const limpio = items ? { ...textos, items } : textos;
    if (await hacer({ accion: "textos", seccion: s.id, datos: limpio }, s.id)) setEditando(null);
  }

  return (
    <div id={`edita-${s.id}`} className="tarjeta space-y-2 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-medium">{cw.seccion(s.tipo)}</h2>
        {s.borrador && <span className="text-xs text-tenue">{t("sinRevisar")}</span>}
      </div>
      {s.datos.titulo && <p className="truncate text-sm text-tenue">{s.datos.titulo}</p>}
      <div className="flex flex-wrap gap-2">
        {info.variantes.length > 1 && <button type="button" className="boton" disabled={ocupado} onClick={() => void hacer({ accion: "variante", seccion: s.id }, s.id)}>{t("otraVersion")}</button>}
        <button type="button" className="boton" aria-expanded={!!editando} onClick={() => setEditando(editando ? null : s.datos)}>{t("cambiarTexto")}</button>
        {s.tipo === "portada" && !s.datos.telon && <FotoPortada webId={webId} s={s} ocupado={ocupado} subiendo={subiendo} subir={subir} hacer={hacer} />}
        {s.tipo === "galeria" && !editando && (s.datos.items?.length ?? 0) < 12 && (
          <>
            <BotonFoto varias texto={t("subirFotos")} ocupado={ocupado || subiendo} elegir={(a) => void subir(a, sumarAGaleria)} />
            <FotoDeInternet webId={webId} ocupado={ocupado || subiendo} usar={sumarAGaleria} />
          </>
        )}
        {/* Con foto, la portada muestra la foto. */}
        {s.tipo === "portada" && !s.datos.imagenes?.length && !s.datos.telon && (
          <button type="button" className="boton" aria-expanded={eligiendo} onClick={() => setEligiendo(!eligiendo)}>{t(s.datos.dibujo ? "cambiarDibujo" : "ponerDibujo")}</button>
        )}
        {!info.fija && <MoverSeccion s={s} sube={sube} baja={baja} ocupado={ocupado} hacer={hacer} />}
      </div>
      {subiendo && <p role="status" className="text-sm text-tenue">{t("subiendoFoto")}</p>}
      {fallaFoto && <Aviso tipo="error">{fallaFoto}</Aviso>}
      {eligiendo && <ElegirDibujo s={s} ocupado={ocupado} hacer={hacer} />}
      {editando && (
        <EditarTextos s={s} editando={editando} cambiar={setEditando} ocupado={ocupado} guardar={() => void guardar(editando)}>
          {items.map((x, i) => (
            <CampoItem key={i} webId={webId} s={s} x={x} i={i} ocupado={ocupado || subiendo} subir={subir} poner={(c) => ponerItem(i, c)}
              quitar={() => setEditando({ ...editando, items: items.filter((_, j) => j !== i) })} />
          ))}
        </EditarTextos>
      )}
    </div>
  );
}

/** Las fotos del teléfono pesan varios megas: se achican aquí, y de paso se quita de ellas el lugar donde se tomaron. */
async function achicar(a: File): Promise<File> {
  if (a.type === "image/svg+xml") return a;
  const mapa = await createImageBitmap(a);
  const escala = Math.min(1, 1600 / Math.max(mapa.width, mapa.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.max(1, Math.round(mapa.width * escala));
  lienzo.height = Math.max(1, Math.round(mapa.height * escala));
  lienzo.getContext("2d")!.drawImage(mapa, 0, 0, lienzo.width, lienzo.height);
  mapa.close();
  const blob = await new Promise<Blob | null>((si) => lienzo.toBlob(si, "image/webp", 0.82));
  if (!blob) return a;
  // Un navegador que no escribe WebP entrega PNG: el nombre va con lo que de verdad es.
  return new File([blob], a.name.replace(/\.[^.]+$/, "") + (blob.type === "image/webp" ? ".webp" : ".png"), { type: blob.type });
}

async function subirFotos(webId: string, archivos: File[]): Promise<string[]> {
  const cuerpo = new FormData();
  for (const a of archivos) cuerpo.append("archivos", await achicar(a));
  return (await pedir<{ data: { name: string }[] }>(`/api/webs/${webId}/medios`, { method: "POST", body: cuerpo })).data.map((x) => x.name);
}

function BotonFoto({ texto, ocupado, varias, elegir }: { texto: string; ocupado: boolean; varias?: boolean; elegir: (a: FileList | null) => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="boton" disabled={ocupado} onClick={() => entrada.current?.click()}>{texto}</button>
      <input ref={entrada} type="file" hidden multiple={varias} accept="image/webp,image/png,image/jpeg,image/svg+xml" onChange={(e) => { elegir(e.target.files); e.target.value = ""; }} />
    </>
  );
}

function Agregar({ web, ocupado, hacer }: { web: Web; ocupado: boolean; hacer: Hacer }) {
  const t = useTranslations("invitaciones.webSeccion");
  const cw = useCatalogoWebs();
  const faltan = TIPOS_SECCION.filter((k) => !CATALOGO[k].oculta && !CATALOGO[k].fija && !web.secciones.some((s) => s.tipo === k));
  if (!faltan.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-tenue">{t("agregarSeccion")}</span>
      {faltan.map((k) => <button key={k} type="button" className="boton" disabled={ocupado} onClick={() => void hacer({ accion: "agregar", tipo: k }, k)}>+ {cw.seccion(k)}</button>)}
    </div>
  );
}

/** Lo que se puede dejar más cuidado con un toque: se ve cómo queda antes de tocar y se puede volver atrás. */
function Limpieza({ web, ocupado, hacer }: { web: Web; ocupado: boolean; hacer: Hacer }) {
  const t = useTranslations("invitaciones.webPublicar.limpieza");
  // «Deshacer» vuelve atrás el último cambio: si después se guardó el contacto, ya no es éste.
  const [hecho, setHecho] = useState<string | null>(null);
  const contacto = JSON.stringify(web.negocio);
  const cambios = web.libre || web.origen?.propia ? [] : limpiarWeb(web).cambios;
  const VISTOS = 4;
  if (!cambios.length) {
    return hecho === contacto ? (
      <div role="status" className="tarjeta flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
        <span className="text-verde">{t("listo")}</span>
        <button type="button" className="boton" disabled={ocupado} onClick={async () => { if (await hacer({ accion: "deshacer" })) setHecho(null); }}>{t("deshacer")}</button>
      </div>
    ) : null;
  }
  return (
    <section className="tarjeta space-y-3 p-4">
      <div>
        <h2 className="font-medium">{t("titulo")}</h2>
        <p className="text-sm text-tenue">{t("ayuda")}</p>
      </div>
      <ul className="space-y-2 text-sm">
        {cambios.slice(0, VISTOS).map((c, i) => (
          <li key={i} className="min-w-0 [overflow-wrap:anywhere]">
            <del className="line-clamp-2 text-tenue no-underline"><span className="sr-only">{t("antes")} </span>{c.antes}</del>
            <ins className="line-clamp-2 no-underline"><span className="sr-only">{t("despues")} </span>{c.despues}</ins>
          </li>
        ))}
        {cambios.length > VISTOS && <li className="text-tenue">{t("mas", { n: cambios.length - VISTOS })}</li>}
      </ul>
      <button type="button" className="boton boton-primario" disabled={ocupado} onClick={async () => { if (await hacer({ accion: "limpiar" })) setHecho(contacto); }}>{t("arreglar", { n: cambios.length })}</button>
    </section>
  );
}

type RevisionSitio = Awaited<ReturnType<typeof import("@/servicios/webs/disco").revisarSitio>>;

function FilaRevision({ web, p }: { web: Web; p: RevisionSitio["paginas"][number] }) {
  const t = useTranslations("shadySites");
  return <li className="space-y-1 break-words py-2">
    <a className="text-enlace underline" href={ruta(urlVista(web, "&pagina=" + p.archivo))} target="_blank" rel="noopener">{p.archivo}</a>
    {p.precios && <span> · {t("conPrecios")}</span>}
    {!!p.contactos.length && <p>{t("verContactos")} · {p.contactos.join(", ")}</p>}
    {!!p.externos.length && <p>{t("verEnlaces")} · {p.externos.join(", ")}</p>}
    {!!p.faltan.length && <p className="font-medium">{t("verFaltantes")} · {p.faltan.join(", ")}</p>}
  </li>;
}

function RevisionPaginas({ web }: { web: Web }) {
  const t = useTranslations("shadySites");
  const comun = useTranslations("comun");
  const { datos, error, recargar } = useSondeo<RevisionSitio>(`/api/webs/${web.id}?revision=1`, 600_000);
  if (error) return <Aviso tipo="error">{error} <button type="button" className="boton" onClick={() => void recargar()}>{comun("volverAIntentar")}</button></Aviso>;
  if (!datos) return <p role="status">{comun("cargando")}</p>;
  const faltan = datos.paginas.filter(p => p.faltan.length).length;
  return <div className="space-y-2 text-sm">
    {web.partida && <p>{t(web.partida === "copia" ? "heredada" : "adaptada")}</p>}
    {datos.faltaInicio && <Aviso tipo="error">{t("sinInicio")}</Aviso>}
    {!!faltan && <Aviso tipo="error">{t("faltantes", { n: faltan })}</Aviso>}
    {!!datos.omitidas && <p>{t("omitidasRevision", { n: datos.omitidas })}</p>}
    <details open={!!faltan}>
      <summary className="cursor-pointer">{t("comprobar", { n: datos.paginas.length })}</summary>
      <ul className="max-h-72 divide-y divide-borde overflow-auto">
        {datos.paginas.map(p => <FilaRevision key={p.archivo} web={web} p={p} />)}
      </ul>
    </details>
  </div>;
}

function Publicar({ web, revision, ocupado, hacer, irA, borrar }: { web: Web; revision: { relleno?: boolean; adornos?: boolean }; ocupado: boolean; hacer: Hacer; irA: () => void; borrar: () => void }) {
  const t = useTranslations("invitaciones.webPublicar");
  const cw = useCatalogoWebs();
  const { logo: _logo, ...inicial } = web.negocio;
  const [d, setD] = useState<Borrador>(inicial);
  const falta = pendientes(web, revision);
  const sites = useTranslations("shadySites");
  return (
    <div className="space-y-5">
      <section className="tarjeta space-y-2 p-4">
        <h2 className="font-medium">{web.negocio.nombre} · {web.negocio.idioma.toUpperCase()}</h2>
        <p className="text-sm text-tenue">{sites("revision")}</p>
        <RevisionPaginas key={web.actualizada} web={web} />
        {web.origen && <p className="break-all text-sm">{sites("origenWeb", { nombre: web.origen.titulo || web.origen.url })}</p>}
        <p className="break-words text-sm">{[web.negocio.correo, web.negocio.whatsapp].filter(Boolean).join(" · ")}</p>
        <a className="boton" target="_blank" rel="noopener" href={ruta('/api/webs/' + web.id + '/vista')}>{sites("verla")}</a>
      </section>
      {falta.length ? (
        <section className="tarjeta space-y-2 p-4">
          <h2 className="font-medium">{t("antes")}</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {falta.map((p) => <li key={p.texto} className={p.importante ? "text-amber-300" : "text-tenue"}>{t(`pendiente.${p.clave}`, { nombre: p.tipo ? cw.seccion(p.tipo) : "", frase: p.frase ?? "" })}</li>)}
          </ul>
          <button type="button" className="boton" onClick={irA}>{t("volverSecciones")}</button>
        </section>
      ) : <Aviso tipo="ok">{t("lista")}</Aviso>}
      <Limpieza web={web} ocupado={ocupado} hacer={hacer} />

      <details className="tarjeta p-4" open={falta.some((p) => p.importante)}>
        <summary className="cursor-pointer font-medium">{t("comoEscriben")}</summary>
        <div className="mt-3 space-y-3">
          <CamposContacto d={d} cambiar={(c) => setD({ ...d, ...c })} />
          <button type="button" className="boton" disabled={ocupado} onClick={() => void hacer({ accion: "negocio", negocio: d })}>{t("guardarContacto")}</button>
        </div>
      </details>

      <section className="tarjeta space-y-3 p-4">
        <h2 className="font-medium">{t("internet")}</h2>
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>{t.rich("paso1", { b: (c) => <b>{c}</b> })}</li>
          <li>{t.rich("paso2", { enlace: (c) => <a className="underline" href="https://app.netlify.com/drop" target="_blank" rel="noopener">{c}</a> })}</li>
          <li>{t("paso3")}</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <a className="boton boton-primario" href={ruta(`/api/webs/${web.id}/zip`)}>{t("descargar")}</a>
          <a className="boton" href={ruta(urlVista(web))} target="_blank" rel="noopener">{t("verla")}</a>
        </div>
      </section>

      <button type="button" className="boton" onClick={borrar}>{t("borrar")}</button>
    </div>
  );
}
