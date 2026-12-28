"use client";
import Link from "next/link";
import { SelectorModelo } from "@/components/selector-modelo";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { ruta } from "@/lib/web";
import { dondeAbrir, enEstaComputadora, useVistaLista } from "./abrir-apps";
import { Aviso, Barra, Cargando, pedir, useSondeo } from "./comun";
import { AvisoDictado, BotonDictar, useDictado } from "./dictado";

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
    <ul className="tarjeta space-y-2 p-3" aria-label={t("comprobado")}>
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

const sinCambios = () => () => {};

/** La ventana del asistente: abre el programa (lo instala si falta) y le manda tus pedidos. */
export function ChatPrograma() {
  const t = useTranslations("shady.chatPrograma");
  // El programa viene en la dirección (?app=): la página también se exporta estática para la web.
  const apps = useTranslations("destinos.apps");
  const app = useSyncExternalStore(sinCambios, () => new URLSearchParams(window.location.search).get("app")?.trim() || "", () => null);
  if (app === "") return <div className="space-y-3"><p>{t("eligeApp")}</p><Link className="boton" href="/media">← {apps("titulo")}</Link></div>;
  return app ? <Chat key={app} app={app} /> : <Cargando>{t("preparando")}</Cargando>;
}

function Chat({ app }: { app: string }) {
  const t = useTranslations("shady.chatPrograma");
  const fr = useFraseServidor();
  const { datos: estado, error: errorLectura, recargar } = useSondeo<Estado>(url(app), 2000);
  const [fallo, setFallo] = useState<string | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  // El pedido que dejó escrito el asistente de Geeper (?pedido=): la persona lo revisa y lo envía.
  const [texto, setTexto] = useState(() => new URLSearchParams(window.location.search).get("pedido")?.slice(0, 4000) ?? "");
  const campo = useRef<HTMLInputElement>(null);
  const voz = useDictado({ valor: texto, cambiar: setTexto, campo });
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

  if (!estado) return error ? <Aviso tipo="error">{error}</Aviso> : <Cargando>{t("preparando")}</Cargando>;
  const instalando = ["descargando", "verificando", "descomprimiendo"].includes(estado.instalacion?.fase ?? "");

  function estadoPrograma(estado: Estado) {
    return (
      instalando ? (
        <div className="space-y-1">
          <Barra valor={estado.instalacion!.progreso} etiqueta={t("avance", { nombre: estado.nombre })} />
          <p className="text-xs text-tenue" role="status">{fr(estado.instalacion!.detalle)}</p>
        </div>
      ) : !estado.instalada ? (
        <button type="button" className="boton boton-primario self-start" onClick={() => void hacer("instalar")}>{t("instalar", { nombre: estado.nombre })}</button>
      ) : !estado.abierto ? (
        <button type="button" className="boton boton-primario self-start" onClick={() => void hacer("abrir")}>{t("abrir", { nombre: estado.nombre })}</button>
      ) : null
    );
  }

  function historialChat() {
    return (
      <div className="tarjeta min-h-0 flex-1 space-y-2 overflow-y-auto p-3 text-sm" aria-live="polite">
        {!mensajes.length && <p className="text-tenue">{t("ejemplo")}</p>}
        {mensajes.map((m, i) => m.requisitos ? <Comprobado key={i} requisitos={m.requisitos} /> : (
          <p
            key={i}
            className={
              m.de === "tu" ? "ml-8 rounded bg-sky-950/60 px-3 py-2" : m.de === "paso" ? "text-xs text-tenue" : m.de === "error" ? "text-amber-300" : "whitespace-pre-wrap"
            }
          >
            {m.de === "paso" ? `· ${m.texto}` : m.de === "error" ? fr(m.texto, true) : m.texto}
          </p>
        ))}
        {ocupado && <Cargando>{t(vista ? "usando" : "trabajando")}</Cargando>}
        <div ref={fin} />
      </div>
    );
  }

  const chat = (
    <div className="flex h-[calc(100dvh-6.5rem)] min-w-0 flex-col gap-3">
      <div>
        <h1 className="titulo-pagina">{t("titulo", { nombre: estado.nombre })}</h1>
        <p className="text-xs text-tenue">{t("ayuda", { carpeta: estado.carpeta })}</p>
      </div>
      {error && <Aviso tipo="error">{fr(error, true)}</Aviso>}
      {!estado.claude && <Aviso tipo="error">{t("sinMotor")}</Aviso>}
      {estadoPrograma(estado)}
      {historialChat()}
      {permiso && (
        <div className="tarjeta space-y-2 border-amber-400/60 p-3 text-sm" role="alertdialog" aria-label={t("permiso")}>
          <p className="font-medium">{t("permiso")}</p>
          <p className="break-words">{permiso}</p>
          <div className="flex gap-2">
            <button type="button" className="boton boton-primario" onClick={() => void responder(true)}>{t("permisoSi")}</button>
            <button type="button" className="boton" onClick={() => void responder(false)}>{t("permisoNo")}</button>
          </div>
        </div>
      )}
      <SelectorModelo tarea="programa-chat" />
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void enviar();
        }}
      >
        <input
          ref={campo}
          className="campo min-w-0 flex-1"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder={t("placeholder")}
          aria-label={t("pedido")}
        />
        <BotonDictar {...voz.boton} disabled={ocupado} />
        {ocupado ? (
          <button type="button" className="boton" onClick={() => corte.current?.abort()}>{t("detener")}</button>
        ) : (
          <button type="submit" className="boton boton-primario" disabled={!estado.abierto || !estado.claude || !texto.trim()}>{t("enviar")}</button>
        )}
      </form>
      <AvisoDictado aviso={voz.aviso} />
    </div>
  );
  if (!vista) return chat;
  // El programa a la izquierda y el chat a la derecha; en el teléfono, uno debajo del otro.
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="relative">
        <iframe title={estado.nombre} src={`http://127.0.0.1:${vista}/`} className={`h-[60dvh] w-full rounded-[10px] border bg-[#1b1b1b] lg:h-[calc(100dvh-6.5rem)] ${ocupado ? "border-sky-400" : "border-borde"}`}
          allow="clipboard-read; clipboard-write; fullscreen" />
        {/* El borde del marco mide 1 px: los toques se ubican sobre lo de adentro. */}
        {toque && <div className="pointer-events-none absolute inset-px" aria-hidden="true"><span key={toque.n} className="toque-ia" style={{ left: `${toque.x * 100}%`, top: `${toque.y * 100}%` }} /></div>}
      </div>
      {chat}
    </div>
  );
}
