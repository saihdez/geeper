"use client";
/**
 * «Mis negocios → Marketing» (`/negocios/marketing?negocio=<id>`): todo lo que el equipo de marketing necesita
 * saber de un negocio. Qué vende, qué quiere lograr, dónde publica, su web, si es un cliente y cómo trabaja el
 * piloto. Se guarda solo (PUT /api/negocios/marketing), en `<datos>/marketing/<id>.json`.
 */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { UBICACIONES } from "@/lib/anuncios/catalogo";
import { OpcionesProductos } from "./opciones-productos";
import {
  ESTADOS_CLIENTE,
  METRICAS_META,
  MarketingNegocio,
  avanceMeta,
  faltaDelMarketing,
  type Meta,
  type Producto,
} from "@/lib/marketing/esquema";
import type { Negocio } from "@/lib/negocios";
import { useNegocioPedido } from "./de-negocio";
import { useCatalogoAnuncios } from "@/i18n/anuncios";
import { Aviso, Cargando, pedir, postJson, useSondeo } from "./comun";
import { Campo, Seccion } from "./anuncios/ui";
import { TraerDeMiPagina } from "./catalogo-traer";
import { useProductos } from "./use-productos";
import { PilotoNegocio } from "./marketing-piloto";
import { RespuestasWhatsapp } from "./respuestas-whatsapp";
import { GrupoVentanas, Secciones, useVentana } from "./ventanas";

const dos = (n: number) => String(n).padStart(2, "0");
const mesActual = () => {
  const d = new Date();
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}`;
};
const idNuevo = (prefijo: string) => `${prefijo}-${Math.random().toString(36).slice(2, 8)}`;

type Guardado = "guardado" | "guardando" | "pendiente" | "error";

export function PaginaMarketing() {
  const { id, listo } = useNegocioPedido();
  const t = useTranslations("ajustes.marketing");
  if (!listo) return <Cargando>{t("cargando")}</Cargando>;
  if (!id) return <Aviso tipo="error">{t("sinNegocio")}</Aviso>;
  return <MarketingDe key={id} id={id} />;
}

function MarketingDe({ id }: { id: string }) {
  const traer = useSearchParams().has("traer");
  const t = useTranslations("ajustes.marketing");
  const [negocio, setNegocio] = useState<Negocio | null>(null);
  const [m, setM] = useState<MarketingNegocio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState<Guardado>("guardado");
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ultimo = useRef<MarketingNegocio | null>(null);

  useEffect(() => {
    let vivo = true;
    pedir<{ negocio: Negocio; marketing: MarketingNegocio }>(`/api/negocios/marketing?negocio=${encodeURIComponent(id)}`).then(
      (r) => {
        if (!vivo) return;
        setNegocio(r.negocio);
        setM(r.marketing);
      },
      (e: unknown) => vivo && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      vivo = false;
    };
  }, [id]);

  async function guardarYa() {
    const datos = ultimo.current;
    if (!datos) return;
    setGuardado("guardando");
    try {
      await pedir("/api/negocios/marketing", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ negocio: id, marketing: datos }) });
      if (ultimo.current === datos) setGuardado("guardado");
    } catch (e) {
      setGuardado("error");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  // Al salir de la página se guarda lo pendiente.
  useEffect(() => () => {
    if (espera.current) {
      clearTimeout(espera.current);
      void guardarYa();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cambiar = (f: (x: MarketingNegocio) => MarketingNegocio) => {
    setM((prev) => {
      if (!prev) return prev;
      const r = MarketingNegocio.safeParse(f(prev));
      const sig = r.success ? r.data : f(prev);
      ultimo.current = sig;
      return sig;
    });
    setGuardado("pendiente");
    if (espera.current) clearTimeout(espera.current);
    espera.current = setTimeout(() => {
      espera.current = null;
      void guardarYa();
    }, 800);
  };

  if (error && !m) return <Aviso tipo="error">{error}</Aviso>;
  if (!m || !negocio) return <Cargando>{t("cargando")}</Cargando>;
  const falta = faltaDelMarketing(m, negocio);

  return (
    <div className="space-y-2.5 lg:space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/negocios" className="text-sm text-tenue hover:underline">← {t("volver")}</Link>
          <h1 className="titulo-pagina">{t("titulo", { nombre: negocio.nombre })}</h1>
          <p className="mt-1 max-w-2xl text-sm text-tenue max-sm:hidden">{t("intro")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-tenue" role="status">{t(`guardado.${guardado}`)}</span>
          <Link className="boton" href={`/anuncios/calendario?negocio=${id}`}>{t("verCalendario")}</Link>
          <Link className="boton" href={`/negocios/reporte?negocio=${id}`}>{t("verReporte")}</Link>
        </div>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <Secciones grupo="marketing" etiqueta={t("secciones")} porDefecto={traer ? "vende" : "piloto"} items={[
        { id: "piloto", titulo: t("piloto.titulo"), aviso: falta.length > 0, contenido: (
          <>
            {falta.length > 0 && (
        <div className="tarjeta space-y-1 p-4">
          <h2 className="font-semibold">{t("falta")}</h2>
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-tenue">{falta.map((f) => <li key={f}>{f}</li>)}</ul>
        </div>
      )}
            <PilotoNegocio negocioId={id} negocio={negocio} marketing={m} cambiar={cambiar} />
          </>
        ) },
        { id: "quien", titulo: t("quien.titulo"), contenido: (
          <Seccion titulo={t("quien.titulo")} descripcion={t("quien.descripcion")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta={t("quien.tipo")}>
            <select className="campo" value={m.tipo} onChange={(e) => cambiar((x) => ({ ...x, tipo: e.target.value as MarketingNegocio["tipo"] }))}>
              <option value="propio">{t("quien.propio")}</option>
              <option value="cliente">{t("quien.cliente")}</option>
            </select>
          </Campo>
          <Campo etiqueta={t("quien.productoDimerso")}>
            <select className="campo" value={m.productoDimerso ?? ""} onChange={(e) => cambiar((x) => ({ ...x, productoDimerso: (e.target.value || null) as MarketingNegocio["productoDimerso"] }))}>
              <option value="">{t("quien.noEsDimerso")}</option>
              <OpcionesProductos actual={m.productoDimerso} />
            </select>
          </Campo>
        </div>
        {m.tipo === "cliente" && <DatosCliente m={m} cambiar={cambiar} />}
      </Seccion>
        ) },
        { id: "vende", titulo: t("catalogo.titulo"), contenido: <Catalogo m={m} cambiar={cambiar} pagina={m.web.url || negocio.enlace} /> },
        { id: "whatsapp", titulo: "WhatsApp", contenido: <RespuestasWhatsapp negocio={negocio} m={m} /> },
        { id: "plan", titulo: t("plan.titulo"), contenido: <PlanYMetas m={m} cambiar={cambiar} negocio={negocio} /> },
        { id: "cuentas", titulo: t("cuentas.titulo"), contenido: <CuentasDelNegocio negocioId={id} m={m} cambiar={cambiar} /> },
        { id: "web", titulo: t("web.titulo"), contenido: <WebDelNegocio negocioId={id} m={m} cambiar={cambiar} alPublicar={(web) => setM((x) => (x ? { ...x, web } : x))} /> },
      ]} />
    </div>
  );
}

type Cambiar = (f: (x: MarketingNegocio) => MarketingNegocio) => void;

function DatosCliente({ m, cambiar }: { m: MarketingNegocio; cambiar: Cambiar }) {
  const t = useTranslations("ajustes.marketing.quien");
  const c = m.cliente;
  const { productos } = useProductos();
  const conFarol = !!c.espacioFarol || !!productos?.some((p) => p.id === "farol");
  const set = (k: keyof typeof c, v: unknown) => cambiar((x) => ({ ...x, cliente: { ...x.cliente, [k]: v } }));
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Campo etiqueta={t("contacto")} ayuda={t("contactoAyuda")}><input className="campo" value={c.contacto} maxLength={120} onChange={(e) => set("contacto", e.target.value)} /></Campo>
      {conFarol && <Campo etiqueta={t("espacioFarol")} ayuda={t("espacioFarolAyuda")}><input className="campo" value={c.espacioFarol} maxLength={80} onChange={(e) => set("espacioFarol", e.target.value)} /></Campo>}
      <Campo etiqueta={t("estado")}>
        <select className="campo" value={c.estado} onChange={(e) => set("estado", e.target.value)}>
          {ESTADOS_CLIENTE.map((s) => <option key={s} value={s}>{t(`estados.${s}`)}</option>)}
        </select>
      </Campo>
      <fieldset className="space-y-1">
        <legend className="etiqueta">{t("servicios")}</legend>
        <div className="flex flex-wrap gap-2">
          {(["campanas", "web", "videos"] as const).map((s) => {
            const sel = c.servicios.includes(s);
            return <button key={s} type="button" className="opcion" aria-pressed={sel} onClick={() => set("servicios", sel ? c.servicios.filter((x) => x !== s) : [...c.servicios, s])}>{t(`servicio.${s}`)}</button>;
          })}
        </div>
      </fieldset>
      <div className="sm:col-span-2">
        <Campo etiqueta={t("notas")}><textarea className="campo min-h-20" value={c.notas} maxLength={1000} onChange={(e) => set("notas", e.target.value)} /></Campo>
      </div>
    </div>
  );
}

function Catalogo({ m, cambiar, pagina }: { m: MarketingNegocio; cambiar: Cambiar; pagina: string }) {
  const t = useTranslations("ajustes.marketing.catalogo");
  const setP = (pid: string, cambio: Partial<Producto>) => cambiar((x) => ({ ...x, catalogo: x.catalogo.map((p) => (p.id === pid ? { ...p, ...cambio } : p)) }));
  const [, verProducto] = useVentana("producto", "");
  const nuevo = () => {
    const id = idNuevo("p");
    cambiar((x) => ({ ...x, catalogo: [...x.catalogo, { id, nombre: t("nuevoNombre"), que: "", paraQuien: "", precio: "", enlace: "", afirmaciones: [], activo: true }] }));
    verProducto(id);
  };
  return (
    <Seccion titulo={t("titulo")} descripcion={<span className="max-sm:hidden">{t("descripcion")}</span>}>
      {m.catalogo.length === 0 && <p className="text-sm text-tenue">{t("vacio")}</p>}
      <GrupoVentanas grupo="producto" etiqueta={t("titulo")} items={m.catalogo.map((p) => ({ id: p.id, titulo: p.nombre || t("nuevoNombre"), detalle: p.precio, contenido: (
          <div className={`space-y-2 sm:space-y-3 ${p.activo ? "" : "opacity-60"}`}>
            <div className="grid grid-cols-2 items-end gap-2 sm:gap-3 max-sm:[&>:nth-child(n+3)]:col-span-2">
              <Campo etiqueta={t("nombre")}><input className="campo" value={p.nombre} maxLength={80} onChange={(e) => setP(p.id, { nombre: e.target.value })} /></Campo>
              <Campo etiqueta={t("precio")} que={t("precioAyuda")}><input className="campo" value={p.precio} maxLength={60} onChange={(e) => setP(p.id, { precio: e.target.value })} /></Campo>
              <Campo etiqueta={t("que")}><input className="campo" value={p.que} maxLength={300} onChange={(e) => setP(p.id, { que: e.target.value })} /></Campo>
              <Campo etiqueta={t("paraQuien")}><input className="campo" value={p.paraQuien} maxLength={300} onChange={(e) => setP(p.id, { paraQuien: e.target.value })} /></Campo>
              <Campo etiqueta={t("enlace")} que={t("enlaceAyuda")}><input className="campo" type="url" inputMode="url" placeholder="https://" value={p.enlace} maxLength={500} onChange={(e) => setP(p.id, { enlace: e.target.value })} /></Campo>
            </div>
            <div className="space-y-2">
              <p className="etiqueta">{t("afirmaciones")}</p>
              {p.afirmaciones.map((a, i) => (
                <div key={a.id} className="grid gap-2 sm:grid-cols-[2fr_1fr_auto]">
                  <input className="campo" aria-label={t("afirmacion")} value={a.texto} maxLength={300} placeholder={t("afirmacionEjemplo")} onChange={(e) => setP(p.id, { afirmaciones: p.afirmaciones.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)) })} />
                  <input className="campo" aria-label={t("fuente")} value={a.fuente} maxLength={300} placeholder={t("fuenteEjemplo")} onChange={(e) => setP(p.id, { afirmaciones: p.afirmaciones.map((x, j) => (j === i ? { ...x, fuente: e.target.value } : x)) })} />
                  <button type="button" className="boton" onClick={() => setP(p.id, { afirmaciones: p.afirmaciones.filter((_, j) => j !== i) })}>{t("quitar")}</button>
                </div>
              ))}
              <button type="button" className="boton" onClick={() => setP(p.id, { afirmaciones: [...p.afirmaciones, { id: idNuevo("a"), texto: "", fuente: "" }] })}>{t("agregarAfirmacion")}</button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="opcion" aria-pressed={p.activo} onClick={() => setP(p.id, { activo: !p.activo })}>{t("seVende")}</button>
              <button type="button" className="boton" onClick={() => { if (confirm(t("confirmarBorrar", { nombre: p.nombre }))) cambiar((x) => ({ ...x, catalogo: x.catalogo.filter((y) => y.id !== p.id) })); }}>{t("borrar")}</button>
            </div>
          </div>
      ) }))} />
      <div className="flex flex-wrap items-start gap-2">
        <button type="button" className="boton boton-primario" onClick={nuevo}>{t("agregar")}</button>
        <TraerDeMiPagina pagina={pagina} catalogo={m.catalogo} alSumar={(f) => cambiar((x) => ({ ...x, catalogo: f(x.catalogo) }))} />
      </div>
    </Seccion>
  );
}

function PlanYMetas({ m, cambiar, negocio }: { m: MarketingNegocio; cambiar: Cambiar; negocio: Negocio }) {
  const t = useTranslations("ajustes.marketing.plan");
  const cat = useCatalogoAnuncios();
  const mes = mesActual();
  const setPlan = (cambio: Partial<MarketingNegocio["plan"]>) => cambiar((x) => ({ ...x, plan: { ...x.plan, ...cambio } }));
  const setMeta = (mid: string, cambio: Partial<Meta>) => setPlan({ metas: m.plan.metas.map((x) => (x.id === mid ? { ...x, ...cambio } : x)) });
  const ubic = m.plan.ubicaciones.length ? m.plan.ubicaciones : negocio.redes;
  return (
    <Seccion titulo={t("titulo")} descripcion={<span className="max-sm:hidden">{t("descripcion")}</span>}>
      <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3">
        <Campo etiqueta={t("porSemana")} que={t("porSemanaAyuda")}>
          <input className="campo" type="number" min={0} max={28} value={m.plan.porSemana} onChange={(e) => setPlan({ porSemana: Math.max(0, Math.min(28, Number(e.target.value) || 0)) })} />
        </Campo>
        <Campo etiqueta={t("hora")} que={t("horaAyuda")}>
          <input className="campo" type="time" value={m.plan.hora} onChange={(e) => setPlan({ hora: e.target.value })} />
        </Campo>
        <div className="max-sm:col-span-2">
        <Campo etiqueta={t("pilares")} ayuda={t("pilaresAyuda")}>
          <Temas valor={m.plan.pilares} cambiar={(pilares) => setPlan({ pilares })} />
        </Campo>
        </div>
      </div>
      <fieldset className="space-y-1">
        <legend className="etiqueta">{t("redes")}</legend>
        <div className="flex flex-wrap gap-2">
          {UBICACIONES.map((u) => {
            const sel = ubic.includes(u.id);
            return (
              <button key={u.id} type="button" className="opcion max-sm:px-2! max-sm:py-1! max-sm:text-xs!" aria-pressed={sel}
                onClick={() => setPlan({ ubicaciones: (sel ? ubic.filter((x) => x !== u.id) : [...ubic, u.id]) as MarketingNegocio["plan"]["ubicaciones"] })}>
                {cat.ubicacion(u.id)}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="space-y-2">
        <p className="etiqueta">{t("metas")}</p>
        {m.plan.metas.length === 0 && <p className="text-sm text-tenue">{t("sinMetas")}</p>}
        {m.plan.metas.map((meta) => {
          const av = avanceMeta(meta, mes);
          return (
            <div key={meta.id} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
              <Campo etiqueta={t("queMedir")}>
                <select className="campo" value={meta.metrica} onChange={(e) => setMeta(meta.id, { metrica: e.target.value as Meta["metrica"] })}>
                  {(Object.keys(METRICAS_META) as Meta["metrica"][]).map((k) => <option key={k} value={k}>{t(`metricas.${k}`)}</option>)}
                </select>
              </Campo>
              <Campo etiqueta={t("alMes")}>
                <input className="campo" type="number" min={1} value={meta.objetivo} onChange={(e) => setMeta(meta.id, { objetivo: Math.max(1, Number(e.target.value) || 1) })} />
              </Campo>
              <Campo etiqueta={t("deQue")}>
                <select className="campo" value={meta.producto ?? ""} onChange={(e) => setMeta(meta.id, { producto: e.target.value || null })}>
                  <option value="">{t("todoElNegocio")}</option>
                  {m.catalogo.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              </Campo>
              <Campo etiqueta={t("llevas")} ayuda={av.porcentaje !== null ? t("porcentaje", { n: av.porcentaje }) : undefined}>
                <input className="campo" type="number" min={0} value={av.actual ?? ""} placeholder="0"
                  onChange={(e) => setMeta(meta.id, { actual: e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0), mes })} />
              </Campo>
              <button type="button" className="boton" onClick={() => setPlan({ metas: m.plan.metas.filter((x) => x.id !== meta.id) })}>{t("quitar")}</button>
            </div>
          );
        })}
        {m.plan.metas.length < 12 && (
          <button type="button" className="boton" onClick={() => setPlan({ metas: [...m.plan.metas, { id: idNuevo("m"), metrica: "clientes", objetivo: 10, producto: null, actual: null, mes: null }] })}>{t("agregarMeta")}</button>
        )}
      </div>
    </Seccion>
  );
}

interface CuentaLista {
  id: string;
  red: string;
  usuario: string;
  alias: string | null;
}

function CuentasDelNegocio({ negocioId, m, cambiar }: { negocioId: string; m: MarketingNegocio; cambiar: Cambiar }) {
  const t = useTranslations("ajustes.marketing.cuentas");
  const { datos } = useSondeo<{ cuentas: CuentaLista[] }>("/api/cuentas", 60_000);
  const cuentas = datos?.cuentas ?? [];
  return (
    <Seccion titulo={t("titulo")} descripcion={t("descripcion")}>
      {datos && !cuentas.length && <p className="text-sm text-tenue">{t.rich("ninguna", { enlace: (c) => <Link className="underline" href={`/cuentas?negocio=${encodeURIComponent(negocioId)}`}>{c}</Link> })}</p>}
      <div className="flex flex-wrap gap-2">
        {cuentas.map((c) => {
          const sel = m.cuentas.includes(c.id);
          return (
            <button key={c.id} type="button" className="opcion" aria-pressed={sel}
              onClick={() => cambiar((x) => ({ ...x, cuentas: sel ? x.cuentas.filter((y) => y !== c.id) : [...x.cuentas, c.id] }))}>
              {c.alias?.trim() || c.usuario} · {c.red}
            </button>
          );
        })}
      </div>
      {cuentas.length > 0 && <Link className="boton py-1 text-sm" href={`/cuentas?negocio=${encodeURIComponent(negocioId)}`}>{t("conectar")}</Link>}
    </Seccion>
  );
}

function WebDelNegocio({ negocioId, m, cambiar, alPublicar }: { negocioId: string; m: MarketingNegocio; cambiar: Cambiar; alPublicar: (w: MarketingNegocio["web"]) => void }) {
  const t = useTranslations("ajustes.marketing.web");
  const { datos } = useSondeo<{ webs: { id: string; nombre: string }[] }>("/api/webs", 60_000);
  const { datos: estado } = useSondeo<{ netlify: boolean }>("/api/negocios/web", 120_000);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const setWeb = (cambio: Partial<MarketingNegocio["web"]>) => cambiar((x) => ({ ...x, web: { ...x.web, ...cambio } }));

  async function publicar() {
    setOcupado(true);
    setAviso(null);
    try {
      const r = await postJson<{ web: MarketingNegocio["web"] }>("/api/negocios/web", { negocio: negocioId });
      alPublicar(r.web);
      setAviso({ tipo: "ok", texto: t("publicada", { direccion: r.web.url }) });
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Seccion titulo={t("titulo")} descripcion={t("descripcion")}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta={t("cual")}>
          <select className="campo" value={m.web.id ?? ""} onChange={(e) => setWeb({ id: e.target.value || null })}>
            <option value="">{t("ninguna")}</option>
            {(datos?.webs ?? []).map((w) => <option key={w.id} value={w.id}>{w.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta={t("url")} ayuda={t("urlAyuda")}>
          <input className="campo" type="url" inputMode="url" placeholder="https://" value={m.web.url} maxLength={500} onChange={(e) => setWeb({ url: e.target.value })} />
        </Campo>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!m.web.id && <Link className="boton" href="/webs/nueva">{t("hacerUna")}</Link>}
        {m.web.id && <Link className="boton" href={`/webs/${m.web.id}`}>{t("abrir")}</Link>}
        {m.web.id && estado?.netlify && <button type="button" className="boton boton-primario" disabled={ocupado} onClick={() => void publicar()}>{ocupado ? t("publicando") : t("publicar")}</button>}
        {m.web.id && estado && !estado.netlify && <p className="text-xs text-tenue">{t("sinNetlify")}</p>}
      </div>
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
    </Seccion>
  );
}

/** Un tema por línea. El texto se guarda tal cual mientras se escribe y se limpia al salir del campo. */
function Temas({ valor, cambiar }: { valor: string[]; cambiar: (v: string[]) => void }) {
  const [texto, setTexto] = useState(() => valor.join("\n"));
  const limpiar = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 8);
  return (
    <textarea className="campo min-h-16 lg:min-h-24" value={texto} maxLength={800}
      onChange={(e) => { setTexto(e.target.value); cambiar(limpiar(e.target.value)); }}
      onBlur={() => setTexto(limpiar(texto).join("\n"))} />
  );
}
