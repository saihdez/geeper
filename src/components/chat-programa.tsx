"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { ruta } from "@/lib/web";
import { dondeAbrir, enEstaComputadora, useEmpujeTamano } from "./abrir-apps";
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
interface Mensaje { de: "tu" | "ia" | "paso" | "error"; texto: string }

const url = (app: string) => ruta(`/api/programa-chat/${app}`);

const sinCambios = () => () => {};

/** La ventana del asistente: abre el programa (lo instala si falta) y le manda tus pedidos. */
export function ChatPrograma() {
  const t = useTranslations("shady.chatPrograma");
  // El programa viene en la dirección (?app=): la página también se exporta estática para la web.
  const app = useSyncExternalStore(sinCambios, () => new URLSearchParams(window.location.search).get("app"), () => null);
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
  const error = fallo ?? errorLectura;

  const hacer = useCallback(async (accion: "instalar" | "abrir") => {
    setFallo(null);
    try {
      await pedir(url(app), { method: "POST", body: JSON.stringify(accion === "abrir" ? { accion, donde: dondeAbrir() } : { accion }) });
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

  useEffect(() => fin.current?.scrollIntoView({ block: "end" }), [mensajes]);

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
          const e = JSON.parse(l) as { tipo: string; texto: string };
          if (e.tipo === "texto") agregar({ de: "ia", texto: (dicho = e.texto) });
          else if (e.tipo === "herramienta") agregar({ de: "paso", texto: e.texto.replace(/^mcp__programa__/, "").replaceAll("_", " ") });
          else if (e.tipo === "error") agregar({ de: "error", texto: e.texto });
          else if (e.tipo === "fin" && e.texto !== dicho) agregar({ de: "ia", texto: e.texto });
        }
      }
    } catch (e) {
      agregar({ de: "error", texto: corte.current.signal.aborted ? t("detenido") : e instanceof Error ? e.message : String(e) });
    } finally {
      setOcupado(false);
    }
  }

  const empuje = useEmpujeTamano(estado?.abierto && estado.vista ? estado.vista : null);

  if (!estado) return error ? <Aviso tipo="error">{error}</Aviso> : <Cargando>{t("preparando")}</Cargando>;
  const instalando = ["descargando", "verificando", "descomprimiendo"].includes(estado.instalacion?.fase ?? "");

  const vista = estado.abierto && estado.vista && enEstaComputadora() ? estado.vista : null;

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
        {mensajes.map((m, i) => (
          <p
            key={i}
            className={
              m.de === "tu" ? "ml-8 rounded bg-sky-950/60 px-3 py-2" : m.de === "paso" ? "text-xs text-tenue" : m.de === "error" ? "text-amber-300" : "whitespace-pre-wrap"
            }
          >
            {m.de === "paso" ? `· ${m.texto}` : m.de === "error" ? fr(m.texto, true) : m.texto}
          </p>
        ))}
        {ocupado && <Cargando>{t("trabajando")}</Cargando>}
        <div ref={fin} />
      </div>
    );
  }

  const chat = (
    <div className="flex h-[calc(100dvh-4rem)] min-w-0 flex-col gap-3">
      <div>
        <h1 className="titulo-pagina">{t("titulo", { nombre: estado.nombre })}</h1>
        <p className="text-xs text-tenue">{t("ayuda", { carpeta: estado.carpeta })}</p>
      </div>
      {error && <Aviso tipo="error">{fr(error, true)}</Aviso>}
      {!estado.claude && <Aviso tipo="error">{t("sinMotor")}</Aviso>}
      {estadoPrograma(estado)}
      {historialChat()}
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
      <iframe title={estado.nombre} src={`http://127.0.0.1:${vista}/`} className="h-[60dvh] w-full rounded-[10px] border border-borde bg-white lg:h-[calc(100dvh-4rem)]" style={{ marginBottom: empuje }}
        allow="clipboard-read; clipboard-write; fullscreen" />
      {chat}
    </div>
  );
}
