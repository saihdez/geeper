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
import { Compositor } from "./shady-compositor";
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
}
interface Requisito { que: string; estado: "cumplido" | "no_cumplido" | "sin_comprobar"; foto?: string }
interface Mensaje { de: "tu" | "ia" | "paso" | "error"; texto: string; requisitos?: Requisito[] }
/** Una línea de la respuesta: los pasos del asistente y lo que hace en la pantalla (programa-chat.ts). */
interface EventoChat { tipo: string; texto: string; x: number; y: number; requisitos: Requisito[] }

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
  const [permiso, setPermiso] = useState<string | null>(null);
  /** El último lugar que tocó el asistente, para mostrarlo encima del programa. */
  const [toque, setToque] = useState<{ x: number; y: number; n: number } | null>(null);
  const error = fallo ?? errorLectura;

  // El panel se abre solo mientras la app está a la vista, y al salir vuelve a como estaba.
  const nombre = estado?.nombre;
  useEffect(() => {
    if (!nombre) return;
    cambiarPanelApp({ app: nombre });
    return () => cambiarPanelApp({ app: null });
  }, [nombre]);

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

  async function responder(si: boolean) {
    setPermiso(null);
    await pedir(url(app), { method: "POST", body: JSON.stringify({ accion: "permiso", si }) }).catch((e: unknown) => setFallo(e instanceof Error ? e.message : String(e)));
  }

  function empezarDeNuevo() {
    setMensajes([]);
    sesion.current = "";
    nueva.current = true;
  }

  async function enviar() {
    const pedido = texto.trim();
    if (!pedido || ocupado) return;
    setTexto("");
    setOcupado(true);
    setMensajes((m) => [...m, { de: "tu", texto: pedido }]);
    const agregar = (x: Mensaje) => setMensajes((m) => [...m, x]);
    corte.current = new AbortController();
    try {
      sesion.current ||= crypto.randomUUID();
      const r = await fetch(url(app), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accion: "pedir", texto: pedido, sesion: sesion.current, nueva: nueva.current }),
        signal: corte.current.signal,
      });
      if (!r.ok || !r.body) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? t("noEnviado"));
      nueva.current = false;
      const lector = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let resto = "";
      let dicho = "";
      for (;;) {
        const { value, done } = await lector.read();
        if (done) break;
        const lineas = (resto + value).split("\n");
        resto = lineas.pop() ?? "";
        for (const l of lineas) {
          const e = JSON.parse(l) as EventoChat;
          if (e.tipo === "texto") agregar({ de: "ia", texto: (dicho = e.texto) });
          else if (e.tipo === "herramienta") agregar({ de: "paso", texto: e.texto.replace(/^mcp__programa__/, "").replaceAll("_", " ") });
          else if (e.tipo === "toque") setToque((a) => ({ x: e.x, y: e.y, n: (a?.n ?? 0) + 1 }));
          else if (e.tipo === "permiso") setPermiso(e.texto);
          else if (e.tipo === "permiso-cerrado") setPermiso(null);
          else if (e.tipo === "cedido") agregar({ de: "paso", texto: t("cedido") });
          else if (e.tipo === "aviso") agregar({ de: "error", texto: e.texto });
          else if (e.tipo === "comprobado") agregar({ de: "ia", texto: "", requisitos: e.requisitos });
          else if (e.tipo === "error") agregar({ de: "error", texto: e.texto });
          else if (e.tipo === "fin" && e.texto !== dicho) agregar({ de: "ia", texto: e.texto });
        }
      }
    } catch (e) {
      agregar({ de: "error", texto: corte.current.signal.aborted ? t("detenido") : e instanceof Error ? e.message : String(e) });
    } finally {
      setOcupado(false);
      setPermiso(null);
      setToque(null);
    }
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
          <p className={`max-w-[92%] whitespace-pre-wrap wrap-break-word rounded-lg px-3 py-2 text-sm ${m.de === "tu" ? "bg-sky-800 text-white" : m.de === "error" ? "bg-white/5 text-amber-300" : "bg-white/5"}`}>
            {m.de === "error" ? fr(m.texto, true) : m.texto}
          </p>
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
            <Bienvenida titulo={t("intro", { nombre: estado.nombre })} nota={t("ayuda", { carpeta: estado.carpeta })} ideas={t.raw("ideas") as string[]}
              alElegir={(x) => { setTexto(x); document.getElementById(idTexto)?.focus(); }} />
          )}
          {ocupado && !permiso && <Cargando>{t(vista ? "usando" : "trabajando")}</Cargando>}
          <div ref={fin} />
        </div>
        {permiso && (
          <div className="mx-3 mb-2 shrink-0 space-y-2 rounded-lg border border-amber-400/60 p-3 text-sm" role="alertdialog" aria-label={t("permiso")}>
            <p className="font-medium">{t("permiso")}</p>
            <p className="wrap-break-word">{permiso}</p>
            <div className="flex gap-2">
              <button type="button" className="boton boton-primario" onClick={() => void responder(true)}>{t("permisoSi")}</button>
              <button type="button" className="boton" onClick={() => void responder(false)}>{t("permisoNo")}</button>
            </div>
          </div>
        )}
        <div className="shrink-0 border-t border-borde">
          <Compositor enPanel id={idTexto} max={4000} etiqueta={t("pedido")} placeholder={t("placeholder", { nombre: estado.nombre })} texto={texto} cambiar={setTexto}
            enviar={() => void enviar()} puedeEnviar={!ocupado && estado.abierto && estado.claude && !!texto.trim()}
            detener={ocupado ? () => corte.current?.abort() : undefined}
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
      {vista ? (
        <div className="relative min-h-0 flex-1">
          <iframe title={estado!.nombre} src={`http://127.0.0.1:${vista}/`} className={`size-full border bg-[#1b1b1b] ${ocupado ? "border-sky-400" : "border-transparent"}`}
            allow="clipboard-read; clipboard-write; fullscreen" />
          {/* El borde del marco mide 1 px: los toques se ubican sobre lo de adentro. */}
          {toque && <div className="pointer-events-none absolute inset-px" aria-hidden="true"><span key={toque.n} className="toque-ia" style={{ left: `${toque.x * 100}%`, top: `${toque.y * 100}%` }} /></div>}
        </div>
      ) : <div className="m-auto flex w-full max-w-md flex-col items-center gap-3 p-6 text-center text-sm text-white">{sinVista()}</div>}
      {estado && panel.chat && createPortal(chat(estado), panel.chat)}
      {estado && mensajes.length > 0 && !ocupado && panel.botones && createPortal(<BotonNueva etiqueta={t("nueva")} alPulsar={empezarDeNuevo} />, panel.botones)}
    </div>
  );
}
