"use client";
import Link from "next/link";
import { SelectorModelo } from "@/components/selector-modelo";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { ruta } from "@/lib/web";
import { dondeAbrir, enEstaComputadora, usePantallaCompleta, useVistaLista } from "./abrir-apps";
import { Aviso, Barra, Cargando, pedir, useSondeo } from "./comun";
import { EVENTO_ASISTENTE, useAsistenteAbierto } from "./cabecera";
import { cambiarPanelApp, usePanelApp } from "./panel-app";
import { TextoIa } from "./media-ficha";
import { Compositor } from "./shady-compositor";
import { ConversarPorVoz } from "./shady-voz";
import type { Marca } from "@/lib/pantalla-control";
import type { Modo } from "@/lib/programa-ordenes";
import { Bienvenida, BotonNueva } from "./shady-flotante";

interface Estado {
  nombre: string;
  instalada: string | null;
  instalacion: { fase: string; progreso: number; detalle: string } | null;
  abierto: boolean;
  /** Puerto de la vista del programa dentro de Geeper, o null si está en su propia ventana. */
  vista: number | null;
  claude: boolean;
  carpeta: string;
  /** Lo que la persona pidió recordar aquí, y lo último que pidió. */
  notas: string[];
  pedidos: string[];
}
/** Lo que se va a hacer y espera el «sí». */
interface Permiso { texto: string; riesgo: "borra" | "envia" | "paga" | "instala" | "secreto"; escribe?: string }
interface Requisito { que: string; estado: "cumplido" | "no_cumplido" | "sin_comprobar"; foto?: string }
interface Mensaje { de: "tu" | "ia" | "paso" | "error"; texto: string; requisitos?: Requisito[] }
/** Una línea de la respuesta: los pasos del asistente y lo que hace en la pantalla (programa-chat.ts). */
interface EventoChat extends Permiso { tipo: string; x: number; y: number; requisitos: Requisito[]; marcas: Marca[]; modo: Modo; hecho: "anotado" | "listo" | "sin-cambio" }

const COLOR_REQUISITO = { cumplido: "text-emerald-300", no_cumplido: "text-red-300", sin_comprobar: "text-amber-300" } as const;

/** Lo que se pidió, una línea por cosa, con la captura donde se ve. */
function Comprobado({ requisitos }: { requisitos: Requisito[] }) {
  const t = useTranslations("shady.chatPrograma");
  return (
    <ul className="space-y-2 rounded-lg bg-white/5 p-3 text-sm" aria-label={t("comprobado")}>
      {requisitos.map((r, i) => (
        <li key={i}>
          <span className={`text-xs font-medium ${COLOR_REQUISITO[r.estado]}`}>{t(`requisito.${r.estado}`)}</span>
          <p className="break-words">{r.que}</p>
          {r.foto && (
            <details>
              <summary className="cursor-pointer text-xs text-tenue">{t("verCaptura")}</summary>
              {/* eslint-disable-next-line @next/next/no-img-element -- una captura en memoria, sin archivo que optimizar */}
              <img src={r.foto} alt={r.que} className="mt-1 w-full rounded border border-borde" />
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Lo que el asistente señala, encima del programa. Los clics pasan de largo: los da la persona en el programa. */
function Marcas({ marcas }: { marcas: Marca[] }) {
  return (
    <div className="pointer-events-none absolute inset-px overflow-hidden" aria-hidden="true">
      {marcas.map((m) => (
        <div key={`${m.n} ${m.texto}`} className="marca-ia" style={{ left: `${(m.x - m.ancho / 2) * 100}%`, top: `${(m.y - m.alto / 2) * 100}%`, width: `${m.ancho * 100}%`, height: `${m.alto * 100}%` }}>
          {/* Hacia adentro si está pegada a un borde, para que el texto se lea entero. */}
          <span className={`absolute flex w-max max-w-48 items-center gap-1.5 rounded-md bg-sky-800 px-2 py-1 text-xs font-medium text-white ${m.y > 0.85 ? "bottom-full mb-1.5" : "top-full mt-1.5"} ${m.x > 0.75 ? "right-0" : "left-0"}`}>
            <b>{m.n}</b>{m.texto}
          </span>
        </div>
      ))}
    </div>
  );
}

const url = (app: string) => ruta(`/api/programa-chat/${app}`);

/** Una app a toda la pantalla (la instala o la abre si falta), con su asistente en el panel de ShadyAI. */
export function ChatPrograma() {
  const t = useTranslations("shady.chatPrograma");
  // El programa viene en la dirección (?app=): la página también se exporta estática para la web.
  const apps = useTranslations("destinos.apps");
  const params = useSearchParams();
  const app = params.get("app")?.trim();
  const pedido = params.get("pedido")?.slice(0, 4000) ?? "";
  if (!app) return <div className="space-y-3"><p>{t("eligeApp")}</p><Link className="boton" href="/media">← {apps("titulo")}</Link></div>;
  return <Chat key={`${app} ${pedido}`} app={app} pedido={pedido} />;
}

type Toque = { x: number; y: number; n: number };

/** El programa dentro de Geeper, con lo que señala y toca el asistente encima. */
function Programa({ nombre, puerto, ocupado, marcas, toque }: { nombre: string; puerto: number; ocupado: boolean; marcas: Marca[]; toque: Toque | null }) {
  return (
    <div className="relative min-h-0 flex-1">
      <iframe title={nombre} src={`http://127.0.0.1:${puerto}/`} className={`size-full border bg-[#1b1b1b] ${ocupado ? "border-sky-400" : "border-transparent"}`}
        allow="clipboard-read; clipboard-write; fullscreen" />
      {/* El borde del marco mide 1 px: los toques se ubican sobre lo de adentro. */}
      <Marcas marcas={marcas} />
      {toque && <div className="pointer-events-none absolute inset-px" aria-hidden="true"><span key={toque.n} className="toque-ia" style={{ left: `${toque.x * 100}%`, top: `${toque.y * 100}%` }} /></div>}
    </div>
  );
}

/** El panel se abre solo mientras la app está a la vista, y al salir vuelve a como estaba. */
function usePanelPropio(nombre: string | undefined) {
  useEffect(() => {
    if (!nombre) return;
    cambiarPanelApp({ app: nombre });
    return () => cambiarPanelApp({ app: null });
  }, [nombre]);
}

/** Lo que el asistente señala. Cada marca se quita cuando la persona la toca: eso sólo lo sabe la pantalla del programa. */
function useMarcas(app: string) {
  const [marcas, setMarcas] = useState<Marca[]>([]);
  const quedanMarcas = marcas.length > 0;
  useEffect(() => {
    if (!quedanMarcas) return;
    let sigue = true;
    const reloj = setInterval(() => {
      pedir<{ marcas: Marca[] }>(`${url(app)}?marcas`).then((r) => { if (sigue) setMarcas(r.marcas); }, () => { if (sigue) setMarcas([]); });
    }, 400);
    return () => { sigue = false; clearInterval(reloj); };
  }, [app, quedanMarcas]);
  return { marcas, setMarcas, quedanMarcas };
}

/** La respuesta llega de a una línea de JSON por suceso. */
async function* leerEventos(cuerpo: NonNullable<Response["body"]>): AsyncGenerator<EventoChat> {
  const lector = cuerpo.pipeThrough(new TextDecoderStream()).getReader();
  let resto = "";
  for (;;) {
    const { value, done } = await lector.read();
    if (done) return;
    const lineas = (resto + value).split("\n");
    resto = lineas.pop() ?? "";
    for (const l of lineas) yield JSON.parse(l) as EventoChat;
  }
}

/** Tras una explicación: el paso que sigue, que lo haga el asistente o borrar lo señalado. */
function SeguirAprendiendo({ enviar, quitarMarcas }: { enviar: (pedido: { texto: string; modo: Modo }) => void; quitarMarcas?: () => void }) {
  const t = useTranslations("shady.chatPrograma");
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="boton boton-primario text-sm" onClick={() => enviar({ texto: t("queSigue"), modo: "ensenar" })}>{t("queSigue")}</button>
      <button type="button" className="boton text-sm" onClick={() => enviar({ texto: t("hazloTu"), modo: "hacer" })}>{t("hazloTu")}</button>
      {quitarMarcas && <button type="button" className="boton text-sm" onClick={quitarMarcas}>{t("quitarMarcas")}</button>}
    </div>
  );
}

function Chat({ app, pedido }: { app: string; pedido: string }) {
  const t = useTranslations("shady.chatPrograma");
  const tVentana = useTranslations("shady.integrado");
  const panel = usePanelApp();
  const panelAbierto = useAsistenteAbierto();
  const idTexto = useId();
  usePantallaCompleta();
  const fr = useFraseServidor();
  const { datos: estado, error: errorLectura, recargar } = useSondeo<Estado>(url(app), 2000);
  const [fallo, setFallo] = useState<string | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  // El pedido que dejó escrito el asistente de Geeper (?pedido=): la persona lo revisa y lo envía.
  const [texto, setTexto] = useState(pedido);
  const [ocupado, setOcupado] = useState(false);
  const sesion = useRef("");
  const nueva = useRef(true);
  const corte = useRef<AbortController | null>(null);
  const fin = useRef<HTMLDivElement>(null);
  const intentado = useRef(false);
  /** La acción delicada que espera el «sí» de la persona. */
  const [permiso, setPermiso] = useState<Permiso | null>(null);
  /** Si el último pedido era para aprender: se explica y se señala, sin tocar el programa. */
  const [modo, setModo] = useState<Modo>("hacer");
  const { marcas, setMarcas, quedanMarcas } = useMarcas(app);
  /** El último lugar que tocó el asistente, para mostrarlo encima del programa. */
  const [toque, setToque] = useState<Toque | null>(null);
  const error = fallo ?? errorLectura;

  const nombre = estado?.nombre;
  usePanelPropio(nombre);

  const hacer = useCallback(async (accion: "instalar" | "abrir") => {
    setFallo(null);
    try {
      await pedir(url(app), { method: "POST", body: JSON.stringify(accion === "abrir" ? { accion, donde: dondeAbrir(app) } : { accion }) });
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e));
    }
    await recargar();
  }, [app, recargar]);

  // Al entrar: si ya está instalado y cerrado, se abre solo.
  useEffect(() => {
    if (!estado?.instalada || estado.abierto || intentado.current) return;
    intentado.current = true;
    void Promise.resolve().then(() => hacer("abrir"));
  }, [estado, hacer]);

  // Con llaves: en Chromium nuevo devuelve una promesa y React no la admite como limpieza.
  useEffect(() => { fin.current?.scrollIntoView({ block: "end" }); }, [mensajes]);

  /** Un cambio chico que no es un pedido a la IA. */
  async function avisarServidor(cuerpo: object) {
    await pedir(url(app), { method: "POST", body: JSON.stringify(cuerpo) }).catch((e: unknown) => setFallo(e instanceof Error ? e.message : String(e)));
  }

  function quitarMarcas() {
    setMarcas([]);
    void avisarServidor({ accion: "quitar-marcas" });
  }

  async function responder(si: boolean) {
    setPermiso(null);
    await avisarServidor({ accion: "permiso", si });
  }

  function empezarDeNuevo() {
    setMensajes([]);
    setModo("hacer");
    if (quedanMarcas) quitarMarcas();
    sesion.current = "";
    nueva.current = true;
  }

  /**
   * `otro`: lo que dice un botón (con su modo ya decidido) o lo que se dijo hablando; si no, lo escrito.
   * Devuelve la respuesta, o null si falló. `avisar`: lo que hay que decir en voz alta antes de que termine.
   */
  async function enviar(otro?: { texto: string; modo?: Modo; avisar?: (texto: string) => void }): Promise<string | null> {
    const pedido = otro?.texto ?? texto.trim();
    if (!pedido || ocupado) return null;
    if (!otro) setTexto("");
    let dicho = "";
    let fallo = false;
    setMarcas([]);
    setOcupado(true);
    setMensajes((m) => [...m, { de: "tu", texto: pedido }]);
    const agregar = (x: Mensaje) => setMensajes((m) => [...m, x]);
    const decir = (texto: string) => agregar({ de: "ia", texto: (dicho = texto) });
    /** Qué hace cada línea de la respuesta, por su tipo. */
    const alLlegar: Partial<Record<string, (e: EventoChat) => void>> = {
      modo: (e) => setModo(e.modo),
      directo: (e) => { decir(t(`directo.${e.hecho}`, { nombre: nombre ?? "" })); void recargar(); },
      senal: (e) => setMarcas(e.marcas),
      texto: (e) => decir(e.texto),
      herramienta: (e) => agregar({ de: "paso", texto: e.texto.replace(/^mcp__programa__/, "").replaceAll("_", " ") }),
      toque: (e) => setToque((a) => ({ x: e.x, y: e.y, n: (a?.n ?? 0) + 1 })),
      permiso: (e) => {
        setPermiso({ texto: e.texto, riesgo: e.riesgo, escribe: e.escribe });
        otro?.avisar?.(t("permisoVoz", { texto: e.texto.replace(/[.\s]+$/, "") }));
      },
      "permiso-cerrado": () => setPermiso(null),
      cedido: () => agregar({ de: "paso", texto: t("cedido") }),
      aviso: (e) => agregar({ de: "error", texto: e.texto }),
      comprobado: (e) => agregar({ de: "ia", texto: "", requisitos: e.requisitos }),
      error: (e) => { fallo = true; agregar({ de: "error", texto: e.texto }); },
      fin: (e) => { if (e.texto !== dicho) decir(e.texto); },
    };
    corte.current = new AbortController();
    try {
      sesion.current ||= crypto.randomUUID();
      const r = await fetch(url(app), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accion: "pedir", texto: pedido, sesion: sesion.current, nueva: nueva.current, antes: modo, modo: otro?.modo, voz: !!otro?.avisar }),
        signal: corte.current.signal,
      });
      if (!r.ok || !r.body) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? t("noEnviado"));
      for await (const e of leerEventos(r.body)) {
        if (e.tipo === "modo") nueva.current = false;
        alLlegar[e.tipo]?.(e);
      }
    } catch (e) {
      fallo = true;
      agregar({ de: "error", texto: corte.current.signal.aborted ? t("detenido") : e instanceof Error ? e.message : String(e) });
    } finally {
      setOcupado(false);
      setPermiso(null);
      setToque(null);
    }
    return fallo ? null : dicho;
  }

  const vista = useVistaLista(estado?.abierto && estado.vista && enEstaComputadora() ? estado.vista : null);

  const instalando = ["descargando", "verificando", "descomprimiendo"].includes(estado?.instalacion?.fase ?? "");

  /** Instalarlo o abrirlo, si falta. */
  function estadoPrograma(estado: Estado) {
    if (instalando) return (
      <div className="w-full space-y-1">
        <Barra valor={estado.instalacion!.progreso} etiqueta={t("avance", { nombre: estado.nombre })} />
        <p className="text-xs text-tenue" role="status">{fr(estado.instalacion!.detalle)}</p>
      </div>
    );
    if (!estado.instalada) return <button type="button" className="boton boton-primario self-center" onClick={() => void hacer("instalar")}>{t("instalar", { nombre: estado.nombre })}</button>;
    if (!estado.abierto) return <button type="button" className="boton boton-primario self-center" onClick={() => void hacer("abrir")}>{t("abrir", { nombre: estado.nombre })}</button>;
    return null;
  }

  function conversacion() {
    return mensajes.map((m, i) => m.requisitos ? <Comprobado key={i} requisitos={m.requisitos} />
      : m.de === "paso" ? <p key={i} className="text-xs text-tenue">· {m.texto}</p> : (
        <div key={i} className={m.de === "tu" ? "flex justify-end" : ""}>
          <div className={`max-w-[92%] wrap-break-word rounded-lg px-3 py-2 text-sm ${m.de === "ia" ? "bg-white/5" : `whitespace-pre-wrap ${m.de === "tu" ? "bg-sky-800 text-white" : "bg-white/5 text-amber-300"}`}`}>
            {m.de === "ia" ? <TextoIa texto={m.texto} /> : m.de === "error" ? fr(m.texto, true) : m.texto}
          </div>
        </div>
      ));
  }

  function chat(estado: Estado) {
    return (
      <>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3" aria-live="polite">
          {error && <Aviso tipo="error">{fr(error, true)}</Aviso>}
          {!estado.claude && <Aviso tipo="error">{t("sinMotor")}</Aviso>}
          {/* Con la pantalla angosta el panel tapa la página, que muestra lo mismo. */}
          <div className="flex flex-col empty:hidden min-[1100px]:hidden">{estadoPrograma(estado)}</div>
          {mensajes.length ? conversacion() : (
            <Bienvenida titulo={t("intro", { nombre: estado.nombre })} nota={t("ayuda", { carpeta: estado.carpeta })} ideas={(t.raw("ideas") as string[]).slice(0, estado.pedidos.length ? 2 : 3)}
              alElegir={(x) => { setTexto(x); document.getElementById(idTexto)?.focus(); }}>
              {estado.pedidos.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs text-tenue">{t("repetir")}</h3>
                  <ul className="space-y-2">
                    {estado.pedidos.map((p) => <li key={p}><button type="button" className="opcion w-full wrap-break-word" onClick={() => { setTexto(p); document.getElementById(idTexto)?.focus(); }}>{p}</button></li>)}
                  </ul>
                </section>
              )}
            </Bienvenida>
          )}
          {ocupado && !permiso && <Cargando>{t(!vista ? "trabajando" : modo === "ensenar" ? "ensenando" : "usando")}</Cargando>}
          {!ocupado && modo === "ensenar" && mensajes.at(-1)?.de === "ia" && (
            <SeguirAprendiendo enviar={(x) => void enviar(x)} quitarMarcas={quedanMarcas ? quitarMarcas : undefined} />
          )}
          <div ref={fin} />
        </div>
        {permiso && (
          <div className="mx-3 mb-2 shrink-0 space-y-2 rounded-lg border border-amber-400/60 p-3 text-sm" role="alertdialog" aria-label={t("permiso")}>
            <p className="font-medium">{t("permiso")}</p>
            <p className="wrap-break-word">{permiso.texto}</p>
            <p className="text-amber-300">{t(`riesgo.${permiso.riesgo}`)}</p>
            {permiso.escribe && (
              <div>
                <p className="text-xs text-tenue">{t("escribe")}</p>
                <p className="max-h-28 overflow-y-auto whitespace-pre-wrap wrap-break-word rounded bg-white/5 p-2">{permiso.escribe}</p>
              </div>
            )}
            <div className="flex gap-2">
              <button type="button" className="boton boton-primario" onClick={() => void responder(true)}>{t("permisoSi")}</button>
              <button type="button" className="boton" onClick={() => void responder(false)}>{t("permisoNo")}</button>
            </div>
          </div>
        )}
        {(estado.notas.length > 0 || !mensajes.length) && (
          <details className="shrink-0 border-t border-borde px-4 py-2 text-xs">
            <summary className="cursor-pointer text-tenue">{t("recuerdo", { nombre: estado.nombre, n: estado.notas.length })}</summary>
            <ul className="mt-1 max-h-32 overflow-y-auto">
              {estado.notas.map((n) => (
                <li key={n} className="flex items-start gap-2">
                  <span className="min-w-0 flex-1 py-1 wrap-break-word">{n}</span>
                  <button type="button" className="-my-2 grid size-9 shrink-0 place-items-center text-tenue hover:text-white" aria-label={t("olvidar", { nota: n })} onClick={() => void avisarServidor({ accion: "olvidar", nota: n }).then(recargar)}>×</button>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-tenue">{t("recuerdoComo")}</p>
          </details>
        )}
        <div className="shrink-0 border-t border-borde">
          <Compositor enPanel id={idTexto} max={4000} etiqueta={t("pedido")} placeholder={t("placeholder", { nombre: estado.nombre })} texto={texto} cambiar={setTexto}
            enviar={() => void enviar()} puedeEnviar={!ocupado && estado.abierto && estado.claude && !!texto.trim()}
            detener={ocupado ? () => corte.current?.abort() : undefined}
            voz={<ConversarPorVoz nombre="Geepy" disabled={ocupado || !estado.abierto || !estado.claude} decir={(dicho, avisar) => enviar({ texto: dicho.slice(0, 4000), avisar })} />}
            izquierda={null} derecha={<SelectorModelo tarea="programa-chat" pastilla />} />
        </div>
      </>
    );
  }

  /** Lo que va en el lugar del programa mientras no se ve dentro de Geeper. */
  function sinVista() {
    if (!estado) return error ? <Aviso tipo="error">{fr(error, true)}</Aviso> : <Cargando>{t("preparando")}</Cargando>;
    const falta = estadoPrograma(estado);
    if (falta) return falta;
    if (!enEstaComputadora()) return <p>{tVentana("lejos", { nombre: estado.nombre })}</p>;
    return estado.vista ? <Cargando>{tVentana("abriendo", { nombre: estado.nombre })}</Cargando> : <p>{t("enSuVentana", { nombre: estado.nombre })}</p>;
  }

  return (
    <div className="app-pantalla fixed inset-0 z-[44] flex flex-col bg-[#1b1b1b]">
      <div className="flex h-10 shrink-0 items-center gap-3 border-b border-borde bg-fondo px-3 text-sm">
        <Link href="/media" className="text-tenue hover:text-white">{tVentana("apps")}</Link>
        <h1 className="min-w-0 truncate font-medium">{estado?.nombre}</h1>
        {!panelAbierto && <button type="button" className="boton ml-auto py-0.5 text-xs" onClick={() => window.dispatchEvent(new Event(EVENTO_ASISTENTE))}>{t("abrirPanel")}</button>}
      </div>
      {vista ? <Programa nombre={estado!.nombre} puerto={vista} ocupado={ocupado} marcas={marcas} toque={toque} />
        : <div className="m-auto flex w-full max-w-md flex-col items-center gap-3 p-6 text-center text-sm text-white">{sinVista()}</div>}
      {estado && panel.chat && createPortal(chat(estado), panel.chat)}
      {estado && mensajes.length > 0 && !ocupado && panel.botones && createPortal(<BotonNueva etiqueta={t("nueva")} alPulsar={empezarDeNuevo} />, panel.botones)}
    </div>
  );
}
