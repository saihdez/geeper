"use client";
/* eslint-disable @next/next/no-img-element -- imágenes locales de la invitación, servidas por la API */
import { SelectorModelo } from "@/components/selector-modelo";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { MOVIMIENTOS, type Invitacion, type Movimiento } from "@/lib/invitaciones/esquema";
import { movimientoDe } from "@/lib/invitaciones/efecto-sobre";
import { Aviso, AvisoTarjeta, Barra, LineaFalta, faltanConGuardar, pedir, postJson, useGuardeAntes, useSondeo } from "./comun";
import { ElegirFoto } from "./elegir-foto";
import { usePaginado } from "./ventanas";
import { Icono } from "./iconos-secciones";

interface TrabajoImagen {
  id: string;
  que: "foto" | "fondo" | "efecto" | "qr";
  estado: string;
  etapa: string | null;
  progreso: number;
  error: string | null;
}
interface DatosImagenes {
  fotos: string[];
  fondos: string[];
  efectos: string[];
  qrs: { archivo: string; lecturas: number }[];
  trabajos: TrabajoImagen[];
}

const propuesta = (slug: string, nombre: string) => `/api/invitaciones/${slug}/propuesta/${nombre}`;
const archivo = (slug: string, nombre: string, v: string, descargar = false) => `/api/invitaciones/${slug}/archivo/${nombre}?v=${encodeURIComponent(v)}${descargar ? "&descargar=1" : ""}`;

function lecturaTexto(n: number, t: (clave: "qr.lecturaMuyBien" | "qr.lecturaBien" | "qr.lecturaPrueba") => string) {
  return n >= 3 ? t("qr.lecturaMuyBien") : n === 2 ? t("qr.lecturaBien") : t("qr.lecturaPrueba");
}

function useImagenes(slug: string) {
  const [rapido, setRapido] = useState(false);
  const s = useSondeo<DatosImagenes>(`/api/invitaciones/${slug}/imagenes`, rapido ? 3000 : 30_000);
  const enCurso = (s.datos?.trabajos ?? []).filter((t) => t.estado === "pendiente" || t.estado === "corriendo");
  if (enCurso.length > 0 !== rapido) setRapido(enCurso.length > 0);
  return { ...s, enCurso };
}

function Progreso({ t }: { t: TrabajoImagen }) {
  const tx = useTranslations("invitaciones.imagenes");
  return (
    <div className="space-y-1 text-sm">
      <p>{t.estado === "pendiente" ? tx("enFila") : (t.etapa ?? tx("trabajando"))}</p>
      <Barra valor={t.progreso} />
      <p className="text-xs text-tenue">{tx("puedesSeguir")}</p>
    </div>
  );
}

function Falla({ t }: { t?: TrabajoImagen }) {
  const tx = useTranslations("invitaciones.imagenes");
  if (!t || (t.estado !== "fallido" && t.estado !== "interrumpido")) return null;
  return <Aviso tipo="error">{t.estado === "interrumpido" ? tx("interrumpido") : (t.error ?? tx("noSePudo"))}</Aviso>;
}

interface Ajustes {
  zoom: number;
  x: number;
  y: number;
  brillo: number;
  contraste: number;
  color: number;
}
const SIN_AJUSTES: Ajustes = { zoom: 1, x: 50, y: 50, brillo: 0, contraste: 1, color: 1 };

async function descartar(url: string, confirmar?: string) {
  if (confirmar && !confirm(confirmar)) return false;
  await pedir(url, { method: "DELETE" });
  return true;
}

function Deslizador({ etiqueta, valor, min, max, paso, alCambiar, texto }: { etiqueta: string; valor: number; min: number; max: number; paso: number; alCambiar: (v: number) => void; texto: string }) {
  return (
    <label className="block text-sm">
      <span className="flex justify-between"><span>{etiqueta}</span><span className="text-tenue">{texto}</span></span>
      <input type="range" className="w-full" min={min} max={max} step={paso} value={valor} onChange={(e) => alCambiar(Number(e.target.value))} />
    </label>
  );
}

/**
 * Ajustar la foto del sobre antes de usarla: encuadre en la forma de la carta (arrastrar para mover, acercar)
 * y luz, contraste y color. La vista previa usa las mismas cuentas que el servidor (imagenes.ts: filtroAjustes).
 */
function EditorFoto({ src, alUsar, alCancelar, ocupado }: { src: string; alUsar: (a: Ajustes) => void; alCancelar: () => void; ocupado: boolean }) {
  const t = useTranslations("invitaciones.imagenes");
  const [a, setA] = useState<Ajustes>(SIN_AJUSTES);
  const arrastre = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const marco = useRef<HTMLDivElement>(null);
  const cambiar = (p: Partial<Ajustes>) => setA((v) => ({ ...v, ...p }));
  const limitar = (v: number) => Math.max(0, Math.min(100, v));

  function mover(e: React.PointerEvent) {
    const d = arrastre.current;
    const m = marco.current;
    if (!d || !m) return;
    // Arrastrar la foto a la derecha muestra lo de la izquierda (como en el teléfono).
    const k = 100 / (m.clientWidth * 0.6);
    cambiar({ x: limitar(d.x - (e.clientX - d.px) * k), y: limitar(d.y - (e.clientY - d.py) * k) });
  }

  return (
    <div className="space-y-3 rounded-xl border border-white/10 p-3">
      <p className="text-sm font-medium">{t("editor.titulo")}</p>
      <div
        ref={marco}
        className="relative mx-auto aspect-[3/2] w-full max-w-sm cursor-grab touch-none overflow-hidden rounded-lg bg-black active:cursor-grabbing"
        onPointerDown={(e) => { arrastre.current = { px: e.clientX, py: e.clientY, x: a.x, y: a.y }; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); }}
        onPointerMove={mover}
        onPointerUp={() => { arrastre.current = null; }}
        onPointerCancel={() => { arrastre.current = null; }}
      >
        <img src={src} alt={t("editor.vistaPrevia")} draggable={false} className="pointer-events-none h-full w-full select-none object-cover"
          style={{ objectPosition: `${a.x}% ${a.y}%`, transform: `scale(${a.zoom})`, transformOrigin: `${a.x}% ${a.y}%`, filter: `brightness(${1 + a.brillo}) contrast(${a.contraste}) saturate(${a.color})` }} />
      </div>
      <p className="text-center text-xs text-tenue">{t("editor.arrastra")}</p>
      <div className="grid grid-cols-2 gap-3">
        <Deslizador etiqueta={t("editor.acercar")} valor={a.zoom} min={1} max={3} paso={0.05} alCambiar={(zoom) => cambiar({ zoom })} texto={`${Math.round(a.zoom * 100)} %`} />
        <Deslizador etiqueta={t("editor.luz")} valor={a.brillo} min={-0.5} max={0.5} paso={0.02} alCambiar={(brillo) => cambiar({ brillo })} texto={a.brillo > 0 ? t("editor.masClara") : a.brillo < 0 ? t("editor.masOscura") : t("editor.igual")} />
        <Deslizador etiqueta={t("editor.contraste")} valor={a.contraste} min={0.5} max={1.6} paso={0.02} alCambiar={(contraste) => cambiar({ contraste })} texto={a.contraste > 1 ? t("editor.masMarcado") : a.contraste < 1 ? t("editor.masSuave") : t("editor.igual")} />
        <Deslizador etiqueta={t("editor.color")} valor={a.color} min={0} max={2} paso={0.05} alCambiar={(color) => cambiar({ color })} texto={a.color === 0 ? t("editor.blancoNegro") : a.color > 1 ? t("editor.masVivo") : a.color < 1 ? t("editor.masApagado") : t("editor.igual")} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="boton boton-primario" disabled={ocupado} onClick={() => alUsar(a)}>{ocupado ? t("guardando") : t("editor.usar")}</button>
        <button type="button" className="boton" disabled={ocupado} onClick={() => setA(SIN_AJUSTES)}>{t("editor.comoEstaba")}</button>
        <button type="button" className="boton" disabled={ocupado} onClick={alCancelar}>{t("cancelar")}</button>
      </div>
    </div>
  );
}

/** QR de la invitación: tocarlo abre la página. Y el QR con dibujo del tema. */
export function PanelQr({ inv, alCambiar }: { inv: Invitacion; alCambiar: (avisos: string[]) => void }) {
  const t = useTranslations("invitaciones.imagenes");
  const url = inv.urlPublica!;
  const { datos, enCurso, recargar } = useImagenes(inv.slug);
  const { pagina, botones } = usePaginado(datos?.qrs ?? [], 3);
  const [legible, setLegible] = useState(false);
  const guardeQr = useGuardeAntes();
  const faltanQr = faltanConGuardar(guardeQr);
  const [extra, setExtra] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const trabajo = enCurso.find((t) => t.que === "qr");
  const ultimo = datos?.trabajos.find((t) => t.que === "qr");
  const usado = inv.qrArte?.url === url;
  const [cambiandoVista, setCambiandoVista] = useState(false);

  async function vistaPrevia(v: "sobre" | "portada" | "qr") {
    setFalla(null);
    setCambiandoVista(true);
    try {
      const r = await pedir<{ avisos: string[] }>(`/api/invitaciones/${inv.slug}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ vistaPrevia: v }) });
      alCambiar(r.avisos);
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setCambiandoVista(false);
    }
  }

  async function pedirQr() {
    setOcupado(true);
    setFalla(null);
    try {
      await postJson(`/api/invitaciones/${inv.slug}/imagenes`, { que: "qr", legible, descripcion: extra });
      await recargar();
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  async function usar(nombre: string) {
    setFalla(null);
    try {
      const r = await pedir<{ avisos: string[] }>(`/api/invitaciones/${inv.slug}/imagenes`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ archivo: nombre }) });
      alCambiar(r.avisos);
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <a href={url} target="_blank" rel="noopener" title={t("qr.abrir")} className="group block rounded-xl bg-white p-1.5 shadow-lg transition hover:scale-[1.02] focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-500">
          <img src={archivo(inv.slug, "qr.png", inv.actualizada)} alt={t("qr.alt", { nombres: inv.nombres })} className="h-40 w-40 rounded-lg" />
        </a>
        <div className="space-y-2 text-sm">
          <p>{usado ? t("qr.conDibujo") : t("qr.tuQr")} {t("qr.tocalo")}</p>
          <div className="flex flex-wrap gap-2">
            <a className="boton" href={archivo(inv.slug, "qr.png", inv.actualizada, true)}>{t("qr.descargar")}</a>
            <a className="boton" href={`https://wa.me/?text=${encodeURIComponent(url)}`} target="_blank" rel="noopener">{t("qr.whatsapp")}</a>
          </div>
          <fieldset className="space-y-1" disabled={cambiandoVista}>
              <legend className="text-xs text-tenue">{t("qr.imagenWhatsapp")}</legend>
              <label className="flex items-center gap-2"><input type="radio" name={`vista-${inv.slug}`} checked={(inv.vistaPrevia ?? "sobre") === "sobre"} onChange={() => void vistaPrevia("sobre")} />{t("qr.vistaSobre")}</label>
              <label className="flex items-center gap-2"><input type="radio" name={`vista-${inv.slug}`} checked={inv.vistaPrevia === "portada"} onChange={() => void vistaPrevia("portada")} />{t("qr.vistaPortada")}</label>
              {usado && <label className="flex items-center gap-2"><input type="radio" name={`vista-${inv.slug}`} checked={inv.vistaPrevia === "qr"} onChange={() => void vistaPrevia("qr")} />{t("qr.vistaQr")}</label>}
              <p className="text-xs text-tenue">{cambiandoVista ? t("qr.rehaciendo") : t("qr.despues")}</p>
            </fieldset>
        </div>
      </div>

      <details className="tarjeta space-y-3 p-3">
        <summary className="cursor-pointer font-medium">{t("qr.titulo")}</summary>
        <p className="text-xs text-tenue">{t("qr.intro")}</p>
        {trabajo ? <Progreso t={trabajo} /> : (
          <>
            <input aria-label={t("qr.extra")} className="campo" maxLength={300} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder={t("qr.extraEjemplo")} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={legible} onChange={(e) => setLegible(e.target.checked)} />{t("qr.legible")}</label>
            <AvisoTarjeta g={guardeQr}>{t("qr.tarjeta")}</AvisoTarjeta>
            <SelectorModelo tarea="invitacion-qr" />
            <button type="button" className="boton boton-primario" disabled={ocupado || faltanQr.length > 0} aria-describedby={faltanQr.length ? guardeQr.idFalta : undefined} onClick={pedirQr}>
              {datos?.qrs.length ? t("qr.otras") : t("qr.hacer")}
            </button>
            <LineaFalta id={guardeQr.idFalta} faltan={faltanQr} />
          </>
        )}
        {!trabajo && <Falla t={ultimo} />}
        {falla && <Aviso tipo="error">{falla}</Aviso>}
        {!!datos?.qrs.length && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {pagina.map((q) => (
              <li key={q.archivo} className="space-y-1.5">
                <a href={url} target="_blank" rel="noopener" title={t("qr.abrir")} className="block">
                  <img src={propuesta(inv.slug, q.archivo)} alt={t("qr.altDibujo")} className="aspect-square w-full rounded-lg" loading="lazy" />
                </a>
                <p className={`text-xs ${q.lecturas >= 2 ? "text-emerald-400" : "text-amber-400"}`}>{lecturaTexto(q.lecturas, t)}</p>
                <div className="flex gap-1.5">
                  <button type="button" className="boton flex-1" onClick={() => usar(q.archivo)}>{t("usarEste")}</button>
                  <button type="button" className="boton" title={t("qr.descartar")} aria-label={t("qr.descartar")} onClick={() => void descartar(propuesta(inv.slug, q.archivo)).then(() => recargar(), (e: unknown) => setFalla(e instanceof Error ? e.message : String(e)))}><Icono ruta="papelera" className="mx-auto size-4" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {botones}
        {(datos?.qrs.length ?? 0) > 1 && (
          <button type="button" className="text-xs text-tenue underline" onClick={() => void descartar(`/api/invitaciones/${inv.slug}/imagenes?que=qr`, t("qr.confirmarDescartarTodos")).then(() => recargar())}>{t("descartarTodos")}</button>
        )}
      </details>
    </div>
  );
}

/** Pedir otras o elegir entre las que ya hay: una cosa a la vez. */
function CrearOElegir({ modo, cambiar, n }: { modo: "crear" | "elegir"; cambiar: (m: "crear" | "elegir") => void; n: number }) {
  const t = useTranslations("invitaciones.imagenes.modos");
  return (
    <div className="segmentado" role="group" aria-label={t("etiqueta")}>
      <button type="button" className="segmento" aria-pressed={modo === "elegir"} onClick={() => cambiar("elegir")}>{t("elegir", { n })}</button>
      <button type="button" className="segmento" aria-pressed={modo === "crear"} onClick={() => cambiar("crear")}>{t("crear")}</button>
    </div>
  );
}

/** Foto del sobre creada con IA (Z-Image): se describe y se elige entre 4. */
export function PanelFoto({ inv, alCambiar, inicial = "" }: { inv: Invitacion; alCambiar: (avisos: string[]) => void; inicial?: string }) {
  const t = useTranslations("invitaciones.imagenes");
  const { datos, enCurso, recargar } = useImagenes(inv.slug);
  const [descripcion, setDescripcion] = useState(inicial);
  const guarde = useGuardeAntes();
  const faltan = faltanConGuardar(guarde);
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const trabajo = enCurso.find((t) => t.que === "foto");
  const ultimo = datos?.trabajos.find((t) => t.que === "foto");
  /** Qué foto se está ajustando: una propuesta, la actual («actual») o ninguna. */
  const [ajustando, setAjustando] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const fotos = datos?.fotos ?? [];
  const { pagina, botones } = usePaginado(fotos, 4);
  const [parte, setParte] = useState<"crear" | "elegir" | null>(null);
  const modo = !fotos.length ? "crear" : (parte ?? (inicial ? "crear" : "elegir"));

  async function usarAjustada(a: Ajustes) {
    setGuardando(true);
    setFalla(null);
    try {
      const cuerpo = ajustando === "actual" ? { ajustes: a } : { archivo: ajustando, ajustes: a };
      const r = await pedir<{ avisos: string[] }>(`/api/invitaciones/${inv.slug}/imagenes`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
      setAjustando(null);
      alCambiar(r.avisos);
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setGuardando(false);
    }
  }

  async function crear() {
    setOcupado(true);
    setFalla(null);
    try {
      await postJson(`/api/invitaciones/${inv.slug}/imagenes`, { que: "foto", descripcion });
      await recargar();
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  async function usar(nombre: string) {
    setFalla(null);
    try {
      const r = await pedir<{ avisos: string[] }>(`/api/invitaciones/${inv.slug}/imagenes`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ archivo: nombre }) });
      alCambiar(r.avisos);
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    }
  }

  /** Pedir otras: la idea, el modelo y el botón. */
  function describirFoto() {
    return (
      <>
        <textarea aria-label={t("foto.describe")} className="campo min-h-20" maxLength={400} value={descripcion} onChange={(e) => setDescripcion(e.target.value)}
          placeholder={inv.tema ? t("ejemploTema", { idea: inv.tema.idea || inv.tema.nombre }) : t("foto.ejemplo")} />
        <AvisoTarjeta g={guarde}>{t("foto.tarjeta")}</AvisoTarjeta>
        <SelectorModelo tarea="invitacion-foto" />
        <button type="button" className="boton boton-primario" disabled={ocupado || faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={crear}>
          {fotos.length ? t("foto.otras") : t("foto.crear")}
        </button>
        <LineaFalta id={guarde.idFalta} faltan={faltan} />
        <p className="text-xs text-tenue">{t("foto.vacio")}</p>
      </>
    );
  }

  /** Las que ya hay, para usar, ajustar o descartar. */
  function propuestas() {
    return (
      <>
        <ul className="grid gap-3 sm:grid-cols-2">
          {pagina.map((f) => (
            <li key={f} className="space-y-1.5">
              <img src={propuesta(inv.slug, f)} alt={t("foto.propuesta")} className="aspect-[5/2] w-full sm:aspect-[3/2] rounded-lg object-cover" loading="lazy" />
              <div className="flex gap-1.5">
                <button type="button" className="boton flex-1" onClick={() => usar(f)}>{t("foto.usarEsta")}</button>
                <button type="button" className="boton" onClick={() => setAjustando(f)}>{t("foto.ajustar")}</button>
                <button type="button" className="boton" title={t("foto.descartar")} aria-label={t("foto.descartar")} onClick={() => void descartar(propuesta(inv.slug, f)).then(() => { if (ajustando === f) setAjustando(null); return recargar(); }, (e: unknown) => setFalla(e instanceof Error ? e.message : String(e)))}><Icono ruta="papelera" className="mx-auto size-4" /></button>
              </div>
            </li>
          ))}
        </ul>
        {botones}
        {fotos.length > 1 && (
          <button type="button" className="text-xs text-tenue underline" onClick={() => void descartar(`/api/invitaciones/${inv.slug}/imagenes?que=foto`, t("foto.confirmarDescartarTodas")).then(() => { setAjustando(null); return recargar(); })}>{t("descartarTodas")}</button>
        )}
      </>
    );
  }

  return (
    <section id="foto-ia" className={`tarjeta space-y-3 p-4 ${inicial ? "ring-2 ring-cyan-600" : ""}`}>
      <h2 className="font-medium max-lg:hidden">{t("foto.titulo")}</h2>
      {!ajustando && <p className={`text-sm text-tenue ${modo === "elegir" ? "max-lg:hidden" : ""}`}>{t("foto.intro")}</p>}
      {fotos.length > 0 && !ajustando && <CrearOElegir modo={modo} cambiar={setParte} n={fotos.length} />}
      {trabajo ? <Progreso t={trabajo} /> : modo === "crear" && !ajustando && describirFoto()}
      {!trabajo && <Falla t={ultimo} />}
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      {ajustando && (
        <EditorFoto key={ajustando} src={ajustando === "actual" ? `/api/invitaciones/${inv.slug}/foto-original?v=${encodeURIComponent(inv.actualizada)}` : propuesta(inv.slug, ajustando)}
          ocupado={guardando} alUsar={usarAjustada} alCancelar={() => setAjustando(null)} />
      )}
      {inv.foto && !ajustando && (
        <button type="button" className="boton" onClick={() => setAjustando("actual")}>{t("foto.ajustarActual")}</button>
      )}
      {modo === "elegir" && !ajustando && propuestas()}
    </section>
  );
}

/**
 * Fondo realista de toda la página: reemplaza las siluetas dibujadas. Una foto real de Poly Haven (al
 * momento, sin la tarjeta) o una imagen dibujada con IA (Z-Image, vertical).
 */
export function PanelFondo({ inv, alCambiar }: { inv: Invitacion; alCambiar: (avisos: string[]) => void }) {
  const t = useTranslations("invitaciones.imagenes");
  const { datos, enCurso, recargar } = useImagenes(inv.slug);
  const [descripcion, setDescripcion] = useState("");
  const [modo, setModo] = useState<"foto" | "ia" | "elegir">("foto");
  const [foto, setFoto] = useState<string | null>(null);
  const guarde = useGuardeAntes();
  const faltan = faltanConGuardar(guarde);
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const trabajo = enCurso.find((t) => t.que === "fondo");
  const ultimo = datos?.trabajos.find((t) => t.que === "fondo");
  const fondos = datos?.fondos ?? [];
  const { pagina, botones } = usePaginado(fondos, [4, 2]);

  async function crear() {
    setOcupado(true);
    setFalla(null);
    try {
      await postJson(`/api/invitaciones/${inv.slug}/imagenes`, { que: "fondo", descripcion });
      await recargar();
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  async function poner(cuerpo: { archivo: string } | { quitar: "fondo" } | { fotoLugar: string }) {
    setOcupado(true);
    setFalla(null);
    try {
      const r = await pedir<{ avisos: string[] }>(`/api/invitaciones/${inv.slug}/imagenes`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
      alCambiar(r.avisos);
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  /** Pedir otros: la idea, el modelo y el botón. */
  function describirFondo() {
    return (
      <>
        <textarea aria-label={t("fondo.describe")} className="campo min-h-20" maxLength={400} value={descripcion} onChange={(e) => setDescripcion(e.target.value)}
          placeholder={inv.tema?.idea ? t("ejemploTema", { idea: inv.tema.idea }) : t("fondo.ejemplo")} />
        <AvisoTarjeta g={guarde}>{t("fondo.tarjeta")}</AvisoTarjeta>
        <SelectorModelo tarea="invitacion-foto" />
        <button type="button" className="boton boton-primario" disabled={ocupado || faltan.length > 0} aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={crear}>
          {fondos.length ? t("fondo.otros") : t("fondo.crear")}
        </button>
        <LineaFalta id={guarde.idFalta} faltan={faltan} />
        <p className="text-xs text-tenue">{t("fondo.vacio")}</p>
      </>
    );
  }

  return (
    <section id="fondo-ia" className="tarjeta space-y-3 p-4">
      <h2 className="font-medium max-lg:hidden">{t("fondo.titulo")}</h2>
      {!inv.fondo && <p className="text-sm text-tenue max-lg:hidden">{t("fondo.intro")}</p>}
      <div className="flex flex-wrap gap-1" role="group" aria-label={t("fondo.deDonde")}>
        {(["foto", "ia", ...(fondos.length ? ["elegir" as const] : [])] as const).map((id) => (
          <button key={id} type="button" aria-pressed={modo === id} onClick={() => setModo(id)}
            className={`rounded-full border px-3 py-1 text-sm ${modo === id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>
            {id === "elegir" ? t("modos.elegir", { n: fondos.length }) : t(`fondo.modo.${id}`)}
          </button>
        ))}
      </div>
      {modo === "foto" && (
        <div className="space-y-2">
          <p className="text-xs text-tenue max-lg:hidden">{t("fondo.fotosAyuda")}</p>
          <ElegirFoto valor={foto} cambiar={setFoto} vertical />
          {foto && (
            <button type="button" className="boton boton-primario" disabled={ocupado} onClick={() => void poner({ fotoLugar: foto })}>
              {ocupado ? t("fondo.poniendo") : t("fondo.usarFoto")}
            </button>
          )}
        </div>
      )}
      {modo === "ia" && <p className="text-xs text-tenue">{t("fondo.iaAyuda")}</p>}
      {modo === "foto" ? null : trabajo ? <Progreso t={trabajo} /> : modo === "ia" && describirFondo()}
      {modo === "ia" && !trabajo && <Falla t={ultimo} />}
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      {inv.fondo && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="max-sm:hidden">{t("fondo.yaUsa")}</span>
          <button type="button" className="boton" disabled={ocupado} onClick={() => void poner({ quitar: "fondo" })}>{t("fondo.volver")}</button>
        </div>
      )}
      {modo === "elegir" && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {pagina.map((f) => (
            <li key={f} className="space-y-1.5">
              <img src={propuesta(inv.slug, f)} alt={t("fondo.propuesto")} className="aspect-[9/16] w-full rounded-lg object-cover" loading="lazy" />
              <div className="flex gap-1.5">
                <button type="button" className="boton flex-1" disabled={ocupado} onClick={() => void poner({ archivo: f })}>{t("usarEste")}</button>
                <button type="button" className="boton" title={t("fondo.descartar")} aria-label={t("fondo.descartar")} onClick={() => void descartar(propuesta(inv.slug, f)).then(() => recargar(), (e: unknown) => setFalla(e instanceof Error ? e.message : String(e)))}><Icono ruta="papelera" className="mx-auto size-4" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {modo === "elegir" && botones}
      {modo === "elegir" && fondos.length > 1 && (
        <button type="button" className="text-xs text-tenue underline" onClick={() => void descartar(`/api/invitaciones/${inv.slug}/imagenes?que=fondo`, t("fondo.confirmarDescartarTodos")).then(() => recargar())}>{t("descartarTodos")}</button>
      )}
    </section>
  );
}

/** Efecto propio del sobre: se describe, Geeper dibuja 4 figuras, las recorta y salen volando del sobre. */
export function PanelEfecto({ inv, alCambiar }: { inv: Invitacion; alCambiar: (avisos: string[]) => void }) {
  const t = useTranslations("invitaciones.imagenes");
  const { datos, enCurso, recargar } = useImagenes(inv.slug);
  const [descripcion, setDescripcion] = useState(inv.efectoPropio?.descripcion ?? "");
  const [movimiento, setMovimiento] = useState<Movimiento | "auto">(inv.efectoPropio?.movimiento ?? "auto");
  const [elegidas, setElegidas] = useState<string[] | null>(null);
  const guarde = useGuardeAntes();
  const faltan = faltanConGuardar(guarde);
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const trabajo = enCurso.find((t) => t.que === "efecto");
  const ultimo = datos?.trabajos.find((t) => t.que === "efecto");
  const figuras = datos?.efectos ?? [];
  const { pagina, botones } = usePaginado(figuras, 4);
  const [parte, setParte] = useState<"crear" | "elegir" | null>(null);
  const modo = !figuras.length ? "crear" : (parte ?? "elegir");
  // Por defecto, las 4 más nuevas (una tanda).
  const marcadas = elegidas ?? figuras.slice(0, 4);
  const mov: Movimiento = movimiento === "auto" ? movimientoDe(descripcion) : movimiento;

  async function crear() {
    setOcupado(true);
    setFalla(null);
    try {
      await postJson(`/api/invitaciones/${inv.slug}/imagenes`, { que: "efecto", descripcion, movimiento: movimiento === "auto" ? undefined : movimiento });
      setElegidas(null);
      await recargar();
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  async function usar() {
    setOcupado(true);
    setFalla(null);
    try {
      const r = await pedir<{ avisos: string[] }>(`/api/invitaciones/${inv.slug}/imagenes`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ efecto: { archivos: marcadas.slice(0, 6), descripcion, movimiento: mov } }) });
      alCambiar(r.avisos);
    } catch (e) {
      setFalla(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  const alternar = (f: string) => setElegidas(marcadas.includes(f) ? marcadas.filter((x) => x !== f) : [...marcadas, f]);

  /** Pedir otras figuras: la idea, cómo se mueven y el botón. */
  function describirEfecto() {
    return (
      <>
        <textarea aria-label={t("efecto.describe")} className="campo min-h-16" maxLength={300} value={descripcion} onChange={(e) => setDescripcion(e.target.value)}
          placeholder={t("efecto.ejemplo")} />
        <label className="block text-sm">
          <span className="etiqueta">{t("efecto.comoSeMueve")}</span>
          <select className="campo" value={movimiento} onChange={(e) => setMovimiento(e.target.value as Movimiento | "auto")}>
            <option value="auto">{t("efecto.automatico")}{descripcion.trim().length > 1 ? ` (${t(`efecto.movimientoCorto.${movimientoDe(descripcion)}`)})` : ""}</option>
            {MOVIMIENTOS.map((m) => <option key={m} value={m}>{t(`efecto.movimiento.${m}`)}</option>)}
          </select>
        </label>
        <AvisoTarjeta g={guarde}>{t("efecto.tarjeta")}</AvisoTarjeta>
        <SelectorModelo tarea="invitacion-foto" />
        <button type="button" className="boton boton-primario" disabled={ocupado || faltan.length > 0 || descripcion.trim().length < 2} aria-describedby={faltan.length ? guarde.idFalta : undefined} onClick={crear}>
          {figuras.length ? t("efecto.otras") : t("efecto.crear")}
        </button>
        <LineaFalta id={guarde.idFalta} faltan={faltan} />
      </>
    );
  }

  return (
    <section id="efecto-ia" className="tarjeta space-y-3 p-4">
      <h2 className="font-medium max-lg:hidden">{t("efecto.titulo")}</h2>
      <p className={`text-sm text-tenue ${modo === "elegir" ? "max-lg:hidden" : ""}`}>
        {t("efecto.intro")}
      </p>
      {inv.efectoSobre === "propio" && inv.efectoPropio && (
        <p className="text-sm">{t("efecto.yaUsa", { descripcion: inv.efectoPropio.descripcion })}</p>
      )}
      {figuras.length > 0 && <CrearOElegir modo={modo} cambiar={setParte} n={figuras.length} />}
      {trabajo ? <Progreso t={trabajo} /> : modo === "crear" && describirEfecto()}
      {!trabajo && <Falla t={ultimo} />}
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      {modo === "elegir" && (
        <>
          <p className="text-xs text-tenue">{t("efecto.tocaFiguras")}</p>
          <ul className="grid grid-cols-4 gap-3">
            {pagina.map((f) => {
              const si = marcadas.includes(f);
              return (
                <li key={f} className="space-y-1.5">
                  <button type="button" aria-pressed={si} onClick={() => alternar(f)}
                    className={`block w-full rounded-lg p-2 ring-2 transition ${si ? "ring-cyan-500" : "opacity-50 ring-transparent"}`}
                    style={{ background: "repeating-conic-gradient(#2a2f3a 0 25%, #1c2029 0 50%) 0 0/16px 16px" }}>
                    <img src={propuesta(inv.slug, f)} alt={t("efecto.figura")} className="mx-auto aspect-square w-full object-contain" loading="lazy" />
                  </button>
                  <button type="button" className="boton w-full" title={t("efecto.descartar")} aria-label={t("efecto.descartar")} onClick={() => void descartar(propuesta(inv.slug, f)).then(() => { setElegidas(marcadas.filter((x) => x !== f)); return recargar(); }, (e: unknown) => setFalla(e instanceof Error ? e.message : String(e)))}><Icono ruta="papelera" className="mx-auto size-4" /></button>
                </li>
              );
            })}
          </ul>
          {botones}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="boton boton-primario" disabled={ocupado || marcadas.length < 1 || marcadas.length > 6} onClick={usar}>
              {t("efecto.usar", { n: marcadas.length })}
            </button>
            {marcadas.length > 6 && <span className="text-xs text-amber-400">{t("efecto.maximo")}</span>}
            {figuras.length > 1 && (
              <button type="button" className="text-xs text-tenue underline" onClick={() => void descartar(`/api/invitaciones/${inv.slug}/imagenes?que=efecto`, t("efecto.confirmarDescartarTodas")).then(() => { setElegidas(null); return recargar(); })}>{t("descartarTodas")}</button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
