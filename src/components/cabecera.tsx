"use client";
/**
 * El encabezado de Geeper, igual en todas las secciones: el asistente, los avisos (campana), el modo claro
 * u oscuro y la configuración. En una pantalla ancha es una franja fija arriba de la página; en el teléfono
 * los mismos botones van en la franja de arriba, junto al menú (barra.tsx).
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import type { Aviso } from "@/lib/avisos";
import { avisosPublicados, avisosPublicadosServidor, suscribirAvisos } from "@/lib/avisos-cliente";
import { useTranslations } from "next-intl";
import type { EstadoTele } from "@/lib/tele";
import { useSondeo } from "./comun";
import { useEnEstaPc } from "./islote";
import { Paleta } from "./paleta";
import { useEstilo, useTema } from "./tema";
import { FilaTele } from "./ver-tv";

/** Lo que escucha el asistente flotante (chat-asistente.tsx) para abrirse o cerrarse. */
export const EVENTO_ASISTENTE = "geeper:asistente";
/** Lo avisa el panel del asistente al mostrarse u ocultarse (`detail`: si está a la vista). */
export const EVENTO_ASISTENTE_ESTADO = "geeper:asistente:estado";
const CLAVE_VISTOS = "geeper:avisos:vistos";
const ANCHO = "(min-width: 768px)";

const suscribirAncho = (avisar: () => void) => {
  const m = matchMedia(ANCHO);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
};
/** ¿Pantalla ancha (panel a la izquierda) o teléfono (franja arriba)? */
export const useEsAncha = () => useSyncExternalStore(suscribirAncho, () => matchMedia(ANCHO).matches, () => true);

const Trazo = ({ d, className = "size-[18px]" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d={d} /></svg>
);
const D = {
  asistente: "M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8zM5 3l.6 1.4L7 5l-1.4.6L5 7l-.6-1.4L3 5l1.4-.6z",
  campana: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
  tele: "M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM9 20h6M12 17v3",
  sol: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  estilo: "M12 3s6.5 6.6 6.5 11.2a6.5 6.5 0 0 1-13 0C5.5 9.6 12 3 12 3zM8.8 14.5a3.3 3.3 0 0 0 3.2 3.2",
  luna: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  engranaje: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
};

const REDONDO = "relative grid size-9 shrink-0 place-items-center rounded-full text-tenue transition-[background-color,color,transform] duration-150 [transition-timing-function:var(--ease-out)] active:scale-95 motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[.08] [@media(hover:hover)_and_(pointer:fine)]:hover:text-white aria-expanded:bg-white/[.08] aria-expanded:text-white";

const GLOBO = "aviso-entra absolute right-0 top-11 z-50 w-96 max-md:fixed max-md:inset-x-3 max-md:top-14 max-md:w-auto origin-top-right overflow-hidden rounded-[14px] border border-white/10 bg-panel shadow-2xl shadow-black/40";

type T = ReturnType<typeof useTranslations<"cabecera">>;

function haceCuanto(iso: string | null, t: T): string {
  if (!iso) return "";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return t("ahora");
  if (min < 60) return t("haceMin", { n: min });
  const h = Math.round(min / 60);
  return h < 24 ? t("haceH", { n: h }) : t("haceD", { n: Math.round(h / 24) });
}

function leerVistos(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CLAVE_VISTOS) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function avisarVersiones(): boolean {
  try {
    return (JSON.parse(localStorage.getItem("geeper:media:ajustes") ?? "{}") as { avisar?: unknown }).avisar !== false;
  } catch {
    return true;
  }
}

const COLOR: Record<Aviso["tipo"], string> = { ok: "bg-emerald-400", error: "bg-red-400", curso: "bg-amber-300", nueva: "bg-sky-400" };

/** Cierra lo que se abre bajo un botón al tocar fuera o con Escape. Devuelve la caja que lo envuelve. */
function useCerrarFuera(abierta: boolean, poner: (v: boolean) => void) {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierta) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) poner(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") poner(false); };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("pointerdown", fuera); document.removeEventListener("keydown", tecla); };
  }, [abierta, poner]);
  return caja;
}

/** La campana: lo de todo Geeper (lib/avisos.ts) y lo que publicó la pantalla abierta (avisos-cliente.ts). */
function Campana() {
  const t = useTranslations("cabecera");
  const { datos } = useSondeo<Aviso[]>("/api/avisos", 60_000, ["trabajos"]);
  const publicados = useSyncExternalStore(suscribirAvisos, avisosPublicados, avisosPublicadosServidor);
  const [abierta, setAbierta] = useState(false);
  const [vistos, setVistos] = useState<string[]>([]);
  const caja = useCerrarFuera(abierta, setAbierta);
  const id = useId();
  // «Avisarme cuando haya una actualización» (Configuración → Actualizaciones) también vale aquí.
  const avisos = [...publicados, ...(datos ?? [])].filter((a) => a.tipo !== "nueva" || avisarVersiones());
  // Lo que sigue en marcha no cuenta como «sin ver»: no es algo nuevo, sólo un estado.
  const nuevos = avisos.filter((a) => a.tipo !== "curso" && !vistos.includes(a.id)).length;

  useEffect(() => {
    const leer = () => setVistos(leerVistos());
    leer();
    const alCambiar = (e: StorageEvent) => { if (e.key === CLAVE_VISTOS) leer(); };
    window.addEventListener("storage", alCambiar);
    return () => window.removeEventListener("storage", alCambiar);
  }, []);
  const abrir = () => {
    const sigue = !abierta;
    setAbierta(sigue);
    if (!sigue) return;
    const todos = [...new Set([...vistos, ...avisos.map((a) => a.id)])].slice(-300);
    setVistos(todos);
    try { localStorage.setItem(CLAVE_VISTOS, JSON.stringify(todos)); } catch { /* sin almacenamiento */ }
  };

  return (
    <div ref={caja} className="relative">
      <button type="button" className={REDONDO} aria-expanded={abierta} aria-controls={id} onClick={abrir}
        aria-label={nuevos ? t("avisosSinVer", { n: nuevos }) : t("avisos")} title={t("avisos")}>
        <Trazo d={D.campana} />
        {nuevos > 0 && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-[#ff453a] ring-2 ring-fondo" aria-hidden="true" />}
      </button>
      {abierta && (
        <div id={id} role="dialog" aria-label={t("avisos")}
          className={GLOBO}>
          <p className="border-b border-white/[.06] px-4 py-3 text-sm font-semibold">{t("avisos")}</p>
          {avisos.length === 0 ? <p className="px-4 py-8 text-center text-sm text-tenue">{t("todoAlDia")}</p> : (
            <ul className="max-h-[min(28rem,70dvh)] overflow-y-auto overscroll-contain">
              {avisos.map((a) => {
                const cuerpo = (
                  <>
                    <span className={`mt-1.5 size-2 shrink-0 rounded-full ${COLOR[a.tipo]}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block">{a.texto}</span>
                      {a.fecha && <span className="mt-0.5 block text-xs text-tenue">{haceCuanto(a.fecha, t)}</span>}
                    </span>
                  </>
                );
                const fila = "flex items-start gap-3 px-4 py-3 text-sm";
                return (
                  <li key={a.id} className="border-b border-white/[.06] last:border-b-0">
                    {a.enlace
                      ? <Link href={a.enlace} className={`${fila} transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[.04]`} onClick={() => setAbierta(false)}>{cuerpo}</Link>
                      : <div className={fila}>{cuerpo}</div>}
                  </li>
                );
              })}
            </ul>
          )}
          <Link href="/trabajos" className="block border-t border-white/[.06] px-4 py-2.5 text-center text-sm text-enlace" onClick={() => setAbierta(false)}>{t("verTodo")}</Link>
        </div>
      )}
    </div>
  );
}

/** La tele, a un clic desde cualquier sección: encenderla, verla y apagarla. Sólo donde se puede ver: en esta computadora. */
function BotonTele() {
  const enEstaPc = useEnEstaPc();
  return enEstaPc ? <Tele /> : null;
}

function Tele() {
  const t = useTranslations("cabecera");
  const { datos } = useSondeo<EstadoTele>("/api/tele", 60_000);
  const [abierta, setAbierta] = useState(false);
  const caja = useCerrarFuera(abierta, setAbierta);
  const id = useId();
  if (!datos || (!datos.instalada && !datos.instalacion)) return null;
  return (
    <div ref={caja} className="relative">
      <button type="button" className={REDONDO} aria-expanded={abierta} aria-controls={id} aria-label={t("tele")} title={t("tele")} onClick={() => setAbierta(!abierta)}>
        <Trazo d={D.tele} />
      </button>
      {abierta && <div id={id} role="dialog" aria-label={t("tele")} className={GLOBO}><FilaTele /></div>}
    </div>
  );
}

function BotonTema() {
  const t = useTranslations("cabecera");
  const { visible, elegir } = useTema();
  const aClaro = visible === "oscuro";
  return (
    <button type="button" className={REDONDO} onClick={() => elegir(aClaro ? "claro" : "oscuro")}
      aria-label={aClaro ? t("aClaro") : t("aOscuro")} title={aClaro ? t("modoClaro") : t("modoOscuro")}>
      <Trazo d={aClaro ? D.sol : D.luna} />
    </button>
  );
}

/** Enciende o apaga el aspecto de vidrio. En el teléfono no cabe: se cambia en Configuración. */
function BotonEstilo() {
  const t = useTranslations("cabecera");
  const { estilo, elegir } = useEstilo();
  const puesto = estilo === "mystify";
  return (
    <button type="button" aria-pressed={puesto} title={puesto ? t("quitarMystify") : t("ponerMystify")} onClick={() => elegir(puesto ? "clasico" : "mystify")}
      className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-[background-color,color] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 ${puesto ? "bg-white/10" : "text-tenue"}`}>
      <Trazo d={D.estilo} className={`size-4 ${puesto ? "text-[#0a84ff]" : ""}`} />
      <span className="max-lg:sr-only">Mystify</span>
    </button>
  );
}

/** Si el panel del asistente está a la vista (lo avisa chat-asistente.tsx). */
function suscribirAsistente(avisar: () => void) {
  window.addEventListener(EVENTO_ASISTENTE_ESTADO, avisar);
  return () => window.removeEventListener(EVENTO_ASISTENTE_ESTADO, avisar);
}
export const useAsistenteAbierto = () =>
  useSyncExternalStore(suscribirAsistente, () => document.documentElement.hasAttribute("data-asistente"), () => false);

/** Los botones del encabezado. `compacta`: sin la palabra «Asistente» (teléfono). */
export function AccionesGlobales({ compacta = false }: { compacta?: boolean }) {
  const ruta = usePathname() ?? "/";
  const t = useTranslations("cabecera");
  const config = ruta.startsWith("/media") ? "/configuracion?seccion=apps" : "/configuracion";
  const asistenteAbierto = useAsistenteAbierto();
  return (
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => window.dispatchEvent(new Event(EVENTO_ASISTENTE))} title={t("asistente")} aria-pressed={asistenteAbierto}
        className={compacta ? REDONDO : "inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[.06] px-3.5 text-sm font-medium transition-[background-color,transform] duration-150 [transition-timing-function:var(--ease-out)] active:scale-[.97] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10"}
        aria-label={compacta ? t("asistente") : undefined}>
        <Trazo d={D.asistente} className="size-4 text-[#0a84ff]" />
        {!compacta && <span>{t("asistente")}</span>}
      </button>
      <BotonTele />
      <Campana />
      {!compacta && <BotonEstilo />}
      <BotonTema />
      <Link href={config} className={REDONDO} aria-label={t("configuracion")} title={t("configuracion")} aria-current={ruta === "/configuracion" ? "page" : undefined}>
        <Trazo d={D.engranaje} />
      </Link>
    </div>
  );
}

/** La franja de arriba en pantallas anchas. En el teléfono los botones van en la barra (barra.tsx). */
export function CabeceraGlobal() {
  const ruta = usePathname() ?? "/";
  const ancha = useEsAncha();
  const t = useTranslations("cabecera");
  // Una app abierta a pantalla completa trae su propia barra. La franja se pinta siempre (el CSS la oculta en
  // el teléfono), así la página no salta al cargar; los botones, sólo donde se ven.
  if (ruta.startsWith("/media/")) return null;
  return (
    <div className="cabecera-global" role="toolbar" aria-label={t("acciones")}>
      {ancha && (
        <>
          <span aria-hidden />
          <Paleta campo claseBoton="" />
          <div className="justify-self-end"><AccionesGlobales /></div>
        </>
      )}
    </div>
  );
}
