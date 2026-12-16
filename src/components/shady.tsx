"use client";
/**
 * ShadyAI (DECISIONES §39): conversar con Nemotron o con la IA local, y pedirle a Claude Code que cambie
 * Geeper, Farol u otro repo en una rama aparte que sólo se integra cuando pulsas «Integrar».
 */
import { useContextoShady } from "./shady-contexto";
import { useCallback, useEffect, useRef, useState } from "react";
import { Aviso, Cargando, pedir, postJson } from "./comun";
import { AvisoDictado, BotonDictar, useDictado } from "./dictado";
import { CuentasIa } from "./cuentas-ia";
import { BarraShady, elementosHistorial, useHistorial, VistaPlugins, type Vista } from "./shady-historial";
import { limpiarMejora, pedidoMejora } from "@/lib/shady/mejorar";
import { MODELOS_CLAUDE, MOTORES_CHARLA, NOMBRE_MOTOR, type ModeloCambio, type MotorCharla } from "@/lib/shady/texto";
import { ACEPTA_ADJUNTO, avisoMensajeLargo, errorLegible, esMotorLocal, mensajeConAdjunto, prepararAdjunto, recortarCharla, separarPensamiento, textoEspera, type AdjuntoCharla } from "@/lib/shady/charla";

export interface Estado { repos: string[]; nube: boolean; local: boolean; claude: boolean; codex?: boolean; modelos?: { id: string; nombre: string; grupo?: string }[] }
/** `texto` es lo que recibe el modelo; `visible`, lo que escribió la persona (sin el archivo). */
export interface Mensaje { rol: "persona" | "ia"; texto: string; motor?: string; visible?: string; adjunto?: string; segundos?: number }
interface Evento { tipo: "texto" | "herramienta" | "fin" | "error" | "aviso"; texto: string }
export interface Tarea { id: string; repo: string; rama: string; estado: "trabajando" | "lista" | "error" | "integrada" | "descartada"; pedido: string; eventos: number; prueba?: string }

/** Mientras espera la respuesta: cuenta los segundos, para que se note que sigue viva. */
export function EsperandoRespuesta({ local }: { local: boolean }) {
  const [segundos, setSegundos] = useState(0);
  useEffect(() => {
    const reloj = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(reloj);
  }, []);
  // El lector de pantalla oye «Pensando…» una vez; los segundos sólo se ven.
  return (
    <p className="text-sm text-tenue" role="status">
      <span className="sr-only">Pensando…</span>
      <span aria-hidden="true" className="tabular-nums">{textoEspera(segundos, local)}</span>
    </p>
  );
}

/** Una respuesta de ShadyAI. Si el modelo escribió su razonamiento, va aparte y plegado. */
export function RespuestaIa({ texto, segundos }: { texto: string; segundos?: number }) {
  const { pensamiento, respuesta, incompleta } = separarPensamiento(texto);
  return (
    <>
      {pensamiento && (
        <details className="mb-2 rounded border border-borde px-2 py-1 text-xs text-tenue">
          <summary className="cursor-pointer select-none">💭 {segundos ? `Pensó durante ${segundos} s` : "Cómo lo pensó"} · toca para ver</summary>
          <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{pensamiento}</p>
        </details>
      )}
      {respuesta ? <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{respuesta}</span> : null}
      {!respuesta && incompleta && <span className="text-tenue">Se quedó pensando y no llegó a responder. Prueba otra vez o con otro modelo.</span>}
    </>
  );
}

/** Lo que escribió la persona, con el nombre del archivo que adjuntó. */
export function MensajePersona({ m }: { m: Mensaje }) {
  return (
    <>
      {m.adjunto && <span className="mb-1 block text-xs opacity-80">📎 {m.adjunto}</span>}
      <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.visible ?? m.texto}</span>
    </>
  );
}

/** El botón 📎 y, si ya hay un archivo, su nombre con una × para quitarlo. Sólo archivos de texto o código. */
export function AdjuntarArchivo({ adjunto, cambiar, fallo, redondo }: { adjunto: AdjuntoCharla | null; cambiar: (a: AdjuntoCharla | null) => void; fallo: (m: string) => void; redondo?: boolean }) {
  const selector = useRef<HTMLInputElement>(null);
  async function elegido(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    if (archivo.size > 1024 * 1024) return fallo("Ese archivo es muy grande. Adjunta uno de menos de 1 MB, o copia sólo la parte importante.");
    const a = prepararAdjunto(archivo.name, await archivo.text());
    if (!a) return fallo("Ese archivo está vacío o no es de texto. Prueba con un .txt, .md, .csv o un archivo de código.");
    cambiar(a);
  }
  return (
    <>
      <input ref={selector} type="file" accept={ACEPTA_ADJUNTO} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void elegido(e)} />
      {adjunto ? (
        <span className="inline-flex max-w-full items-center gap-1 rounded bg-white/10 px-2 py-1 text-xs">
          <span className="min-w-0 truncate">📎 {adjunto.nombre}{adjunto.cortado ? " (recortado por tamaño)" : ""}</span>
          <button type="button" className="px-1" aria-label="Quitar el archivo" onClick={() => cambiar(null)}>×</button>
        </span>
      ) : redondo ? (
        <button type="button" className="boton-redondo" title="Adjuntar un archivo de texto" aria-label="Adjuntar un archivo de texto" onClick={() => selector.current?.click()}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
        </button>
      ) : (
        <button type="button" className="boton px-2 py-1 text-sm" title="Adjuntar un archivo de texto" aria-label="Adjuntar un archivo de texto" onClick={() => selector.current?.click()}>📎</button>
      )}
    </>
  );
}

/** Aviso de que la charla ya no entra entera, con la salida: empezar otra. */
export function AvisoOlvido({ olvidados, nueva }: { olvidados: number; nueva: () => void }) {
  if (!olvidados) return null;
  return (
    <p className="text-xs text-tenue">
      La charla es larga: ShadyAI ya no ve {olvidados === 1 ? "el primer mensaje" : `los primeros ${olvidados} mensajes`}.{" "}
      <button type="button" className="underline" onClick={nueva}>Empezar una charla nueva</button>
    </p>
  );
}

export const ESTADO_TAREA: Record<Tarea["estado"], string> = {
  trabajando: "Trabajando…", lista: "Lista para revisar", error: "Se detuvo", integrada: "Integrada", descartada: "Descartada",
};

/** El estado del servicio de ShadyAI (corre en Linux) y cómo encenderlo. Lo usan esta página y la pestaña del asistente. */
export function useShady() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [apagado, setApagado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [encendiendo, setEncendiendo] = useState(false);
  const intentado = useRef(false);

  const cargar = useCallback(
    () =>
      pedir<Estado>("/api/shady/estado").then(
        (d) => {
          setEstado(d);
          setApagado(false);
          setError(null);
        },
        (e: unknown) => {
          const m = e instanceof Error ? e.message : String(e);
          if (/no está encendido/.test(m)) {
            setApagado(true);
            // Se enciende solo una vez al entrar: así lo que estaba trabajando sigue sin pulsar nada.
            if (!intentado.current) {
              intentado.current = true;
              void encenderRef.current();
            }
          } else setError(m);
        },
      ),
    [],
  );
  useEffect(() => void cargar(), [cargar]);

  const encenderRef = useRef(encender);
  useEffect(() => { encenderRef.current = encender; });

  async function encender() {
    setEncendiendo(true);
    try {
      await postJson("/api/shady/encender", {});
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEncendiendo(false);
    }
  }

  return { estado, apagado, error, encendiendo, encender, recargar: cargar };
}

type Modo = "charlar" | "cambiar";

/**
 * La barra para escribir, como la de un editor de código: flota abajo de la página, crece con el texto
 * (hasta un tope) y envía con Enter (Mayúsculas+Enter hace otra línea). Abajo van las pastillas de modo y
 * modelo a la izquierda y la flecha de enviar a la derecha.
 */
function Compositor({ contextoIA, id, texto, cambiar, enviar, puedeEnviar: habilitado, ocupado, placeholder, etiqueta, izquierda, derecha, nota, mejorar, fallo }: {
  contextoIA: ReturnType<typeof useContextoShady>;
  id: string; texto: string; cambiar: (t: string) => void; enviar: () => void; puedeEnviar: boolean; ocupado?: boolean;
  placeholder: string; etiqueta: string; izquierda: React.ReactNode; derecha?: React.ReactNode; nota?: React.ReactNode;
  /** Pide al modelo la instrucción mejorada a partir del borrador. */
  mejorar?: (borrador: string) => Promise<string>; fallo?: (m: string | null) => void;
}) {
  const puedeEnviar = habilitado && !contextoIA.bloqueado;
  const area = useRef<HTMLTextAreaElement>(null);
  const voz = useDictado({ valor: texto, cambiar, campo: area });
  const [mejorando, setMejorando] = useState(false);
  const [previo, setPrevio] = useState<string | null>(null);
  async function alMejorar() {
    if (!mejorar) return;
    setMejorando(true);
    fallo?.(null);
    try {
      const nuevo = limpiarMejora(await mejorar(texto));
      if (!nuevo) throw new Error("No pude mejorarlo esta vez. Prueba otra vez o con otro modelo.");
      setPrevio(texto);
      cambiar(nuevo);
      area.current?.focus();
    } catch (e) {
      fallo?.(errorLegible(e instanceof Error ? e.message : String(e)));
    } finally {
      setMejorando(false);
    }
  }
  // Crece con lo escrito; el tope lo pone el CSS (40 % de la pantalla) y desde ahí se desplaza por dentro.
  useEffect(() => {
    const t = area.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight}px`;
  }, [texto]);
  function alTeclear(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (puedeEnviar && !ocupado) enviar();
  }
  return (
    <div className="sticky bottom-0 z-20 -mx-1 bg-gradient-to-t from-fondo via-fondo/90 to-transparent px-1 pb-3 pt-6">
      <form
        className="compositor"
        onSubmit={(e) => { e.preventDefault(); if (puedeEnviar && !ocupado) enviar(); }}
      >
        <label className="sr-only" htmlFor={id}>{etiqueta}</label>
        <textarea
          onPaste={contextoIA.pegar}
          ref={area}
          id={id}
          rows={2}
          className="text-base sm:text-sm"
          value={texto}
          onChange={(e) => cambiar(e.target.value)}
          onKeyDown={alTeclear}
          placeholder={placeholder}
          readOnly={mejorando}
          aria-busy={mejorando}
        />
        {contextoIA.vista}
        {/* Al enviar (la barra queda vacía) ya no hay a qué volver. */}
        {previo !== null && texto !== "" && !mejorando && (
          <p className="px-3.5 pb-1 text-xs text-tenue">
            ✨ Lo dejé mejorado; revísalo antes de enviar.{" "}
            <button type="button" className="text-enlace" onClick={() => { cambiar(previo); setPrevio(null); }}>Volver a lo que escribí</button>
          </p>
        )}
        <AvisoDictado aviso={voz.aviso} className="px-3.5 pb-1" />
        <div className="flex flex-wrap items-center gap-1.5 px-2 pb-2">
          {izquierda}
          <span className="flex-1" />
          {derecha}
          {contextoIA.selector}
          {mejorar && (
            <button
              type="button"
              className="boton-redondo"
              disabled={mejorando || ocupado || texto.trim().length < 3}
              aria-label={mejorando ? "Mejorando la instrucción" : "Mejorar la instrucción antes de enviar"}
              title="Mejorar la instrucción antes de enviar"
              onClick={() => void alMejorar()}
            >
              {mejorando ? (
                <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M6.5 1.5 7.6 4.9 11 6l-3.4 1.1L6.5 10.5 5.4 7.1 2 6l3.4-1.1L6.5 1.5Zm6 7 .6 1.9 1.9.6-1.9.6-.6 1.9-.6-1.9-1.9-.6 1.9-.6.6-1.9Z" /></svg>
              )}
            </button>
          )}
          <BotonDictar {...voz.boton} forma="redondo" disabled={mejorando || ocupado} />
          <button type="submit" className="boton-redondo boton-enviar" disabled={!puedeEnviar || ocupado} aria-label={ocupado ? "Esperando la respuesta" : "Enviar"} title="Enviar (Enter)">
            {ocupado ? (
              <span className="h-2.5 w-2.5 rounded-sm bg-current" aria-hidden="true" />
            ) : (
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" /></svg>
            )}
          </button>
        </div>
      </form>
      {nota && <p className="mt-1.5 px-2 text-center text-[11px] text-tenue">{nota}</p>}
    </div>
  );
}

/** La pastilla de modo: Conversar o Cambiar un repo. */
function PastillaModo({ modo, cambiar }: { modo: Modo; cambiar: (m: Modo) => void }) {
  return (
    <select className="pastilla" aria-label="Qué hacer" value={modo} onChange={(e) => cambiar(e.target.value as Modo)}>
      <option value="charlar">Conversar</option>
      <option value="cambiar">Cambiar un repo</option>
    </select>
  );
}

/** Para cambiar código, del más eficiente al menos: el automático, Sonnet y Opus. */
const ORDEN_CLAUDE = ["auto", "sonnet", "opus"] as const satisfies readonly (typeof MODELOS_CLAUDE)[number][];

/**
 * Los modelos de la charla en sus grupos (rápidos, más capaces, sin censura), cada uno del más eficiente al
 * menos, como los manda ShadyAI. Si el servicio es de antes y no trae grupos, la lista de siempre.
 */
/** El resultado final repite el último texto del agente: se muestra una sola vez. */
function sinRepetir(eventos: Evento[], i: number): boolean {
  const ev = eventos[i]!, siguiente = eventos[i + 1];
  return !(ev.tipo === "texto" && (siguiente?.tipo === "fin" || siguiente?.tipo === "error") && siguiente.texto.trim() === ev.texto.trim());
}

export function gruposCharla(estado: Estado): [string, { id: string; nombre: string; apagado?: boolean }[]][] {
  const modelos = estado.modelos ?? [];
  if (modelos.some((m) => m.grupo)) {
    const grupos = new Map<string, { id: string; nombre: string }[]>();
    for (const m of modelos) {
      const g = m.grupo ?? "Otros";
      grupos.set(g, [...(grupos.get(g) ?? []), { id: m.id, nombre: m.nombre }]);
    }
    return [...grupos];
  }
  const fijos = MOTORES_CHARLA.filter((m) => m !== "auto").map((m) => ({ id: m, nombre: NOMBRE_MOTOR[m], apagado: (m.startsWith("nemotron") && !estado.nube) || (m === "local" && !estado.local) }));
  return [["Modelos", [...fijos, ...modelos.filter((m) => !fijos.some((f) => f.id === m.id))]]];
}

const CLAVE_VISTA = "geeper:shady:vista";

export function Shady() {
  const { estado, apagado, error, encendiendo, encender, recargar } = useShady();
  const [modo, setModo] = useState<Modo>("charlar");
  const [vista, setVista] = useState<Vista>({ tipo: "nueva" });
  const [barraTel, setBarraTel] = useState(false);
  const historial = useHistorial();
  const recargarHistorial = historial.recargar;
  const alConectar = useCallback(() => void recargar(), [recargar]);
  // Estable: DetalleTarea vuelve a mirar cada vez que cambia.
  const alCambiarTarea = useCallback(() => void recargarHistorial(), [recargarHistorial]);

  // Al volver, abre lo último que tenía abierto.
  useEffect(() => {
    const leer = () => {
      try { const v = JSON.parse(sessionStorage.getItem(CLAVE_VISTA) ?? "null") as Vista | null; if (v?.tipo) setVista(v); } catch { /* nada guardado */ }
    };
    leer();
  }, []);
  const ir = useCallback((v: Vista) => {
    setVista(v);
    setBarraTel(false);
    try { sessionStorage.setItem(CLAVE_VISTA, JSON.stringify(v)); } catch { /* sin almacenamiento */ }
  }, []);
  const alGuardar = useCallback((id: string) => { ir({ tipo: "charla", id }); void recargarHistorial(); }, [ir, recargarHistorial]);
  const tituloVista = vista.tipo === "plugins" ? "Plugins" : vista.tipo === "nueva" ? "Conversación nueva"
    : elementosHistorial(historial.charlas, historial.tareas, historial.marcas).find((e) => e.id === vista.id)?.titulo ?? "ShadyAI";

  return (
    <section className="shady-app -mx-4 -my-6 flex min-h-[calc(100dvh-3.25rem)] sm:-mx-6 2xl:-mx-10">
      <aside className={`${barraTel ? "fixed inset-0 z-40 flex bg-fondo p-3" : "hidden"} w-full shrink-0 flex-col border-r border-white/[.06] md:sticky md:top-[3.25rem] md:flex md:h-[calc(100dvh-3.25rem)] md:w-64 md:bg-transparent md:p-3 md:pt-4`}>
        <div className="mb-2 flex items-center justify-between md:hidden">
          <p className="font-semibold">ShadyAI</p>
          <button type="button" className="boton px-3 py-1 text-sm" onClick={() => setBarraTel(false)}>Cerrar</button>
        </div>
        <BarraShady vista={vista} ir={ir} repos={estado?.repos ?? []} historial={historial} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col gap-3 px-4 py-4 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="md:hidden"><button type="button" className="boton px-3 py-1.5 text-sm" onClick={() => setBarraTel(true)}>Historial</button></span>
            <h1 className={`truncate text-base font-semibold ${vista.tipo === "plugins" ? "sr-only" : ""}`}>{vista.tipo === "nueva" ? "ShadyAI" : tituloVista}</h1>
          </div>
          <CuentasIa alConectar={alConectar} />
        </div>
        {error && <Aviso tipo="error">{error}</Aviso>}
        {apagado && (
          <Aviso tipo="alerta">
            <p>ShadyAI corre en Linux y ahora está apagado.</p>
            <button type="button" className="boton boton-primario mt-2" disabled={encendiendo} onClick={() => void encender()}>
              {encendiendo ? "Encendiendo…" : "Encender ShadyAI"}
            </button>
          </Aviso>
        )}
        {!estado && !apagado && !error && <Cargando>Buscando a ShadyAI…</Cargando>}
        {vista.tipo === "plugins" && <VistaPlugins />}
        {estado && vista.tipo === "charla" && <Charla key={vista.id} id={vista.id} estado={estado} modo="charlar" cambiarModo={(m) => { setModo(m); ir({ tipo: "nueva" }); }} alGuardar={alGuardar} />}
        {estado && vista.tipo === "tarea" && <VistaTarea key={vista.id} id={vista.id} alCambiar={alCambiarTarea} />}
        {estado && vista.tipo === "nueva" && (modo === "charlar"
          ? <Charla key="nueva" estado={estado} modo={modo} cambiarModo={setModo} alGuardar={alGuardar} />
          : <Cambios estado={estado} modo={modo} cambiarModo={setModo} alEmpezar={(id) => { ir({ tipo: "tarea", id }); void recargarHistorial(); }} />)}
      </div>
    </section>
  );
}

/** Un cambio pedido: su repo, su estado y todo lo que hizo, con integrar, probar o descartar. */
function VistaTarea({ id, alCambiar }: { id: string; alCambiar: () => void }) {
  return (
    <div className="mx-auto w-full max-w-4xl flex-1">
      <DetalleTarea id={id} alCambiar={alCambiar} />
    </div>
  );
}

/** Cuando todavía no hay nada arriba de la barra: una frase al centro, sin ruido. */
function Vacio({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
      <p className="text-lg font-semibold">{titulo}</p>
      <p className="mt-1 max-w-md text-sm text-tenue">{texto}</p>
    </div>
  );
}

function Charla({ id, estado, modo, cambiarModo, alGuardar }: { id?: string; estado: Estado; modo: Modo; cambiarModo: (m: Modo) => void; alGuardar: (id: string) => void }) {
  const [motor, setMotor] = useState<string>("auto");
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [cargando, setCargando] = useState(!!id);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [olvidados, setOlvidados] = useState(0);
  const [adjunto, setAdjunto] = useState<AdjuntoCharla | null>(null);
  const [error, setError] = useState<string | null>(null);
  const final = useRef<HTMLDivElement>(null);

  const contextoIA = useContextoShady(motor, false, setError);

  // Una conversación guardada: se trae con sus mensajes y su modelo.
  useEffect(() => {
    if (!id) return;
    let vivo = true;
    void pedir<{ motor: string; mensajes: Mensaje[] }>(`/api/shady/charlas/${id}`).then((c) => {
      if (!vivo) return;
      setMensajes(c.mensajes);
      setMotor(c.motor);
    }, (e: unknown) => vivo && setError(e instanceof Error ? e.message : String(e))).finally(() => vivo && setCargando(false));
    return () => { vivo = false; };
  }, [id]);

  // Cada mensaje nuevo queda a la vista, encima de la barra.
  useEffect(() => {
    if (mensajes.length || pensando) final.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [mensajes.length, pensando]);

  function nueva() {
    // Una guardada se deja como está: se empieza otra desde la barra.
    if (id) return cambiarModo("charlar");
    contextoIA.limpiar();
    setMensajes([]);
    setOlvidados(0);
    setError(null);
  }

  async function enviar() {
    const completo = mensajeConAdjunto(texto.trim(), adjunto);
    const largo = avisoMensajeLargo(completo);
    if (largo) return setError(largo);
    const nuevos: Mensaje[] = [...mensajes, { rol: "persona", texto: completo, visible: texto.trim(), ...(adjunto ? { adjunto: adjunto.nombre } : {}) }];
    setMensajes(nuevos);
    setTexto("");
    setAdjunto(null);
    setPensando(true);
    setError(null);
    const inicio = Date.now();
    const paraEnviar = recortarCharla(nuevos.map(({ rol, texto }) => ({ rol, texto })));
    setOlvidados(paraEnviar.olvidados);
    try {
      const r = await postJson<{ texto: string; motor: string }>("/api/shady/charla", { modo: "charlar", motor, mensajes: paraEnviar.mensajes, ...contextoIA.datos });
      contextoIA.limpiar();
      const conRespuesta: Mensaje[] = [...nuevos, { rol: "ia", texto: r.texto, motor: r.motor, segundos: Math.round((Date.now() - inicio) / 1000) }];
      setMensajes(conRespuesta);
      // Queda en el historial: la primera respuesta crea la conversación; las siguientes la siguen.
      const guardada = await postJson<{ id: string }>("/api/shady/charlas", { ...(id ? { id } : {}), motor, mensajes: conRespuesta }).catch(() => null);
      if (guardada && !id) alGuardar(guardada.id);
    } catch (err) {
      setError(errorLegible(err instanceof Error ? err.message : String(err)));
    } finally {
      setPensando(false);
    }
  }

  const sale = motor.startsWith("nemotron") || (motor === "auto" && estado.nube);
  return (
    <>
      {cargando ? <Cargando>Abriendo la conversación…</Cargando> : mensajes.length === 0 && !pensando ? (
        <Vacio titulo="¿En qué te ayudo?" texto="Pregúntale algo, pídele ideas o adjunta un archivo de texto para que lo revise." />
      ) : (
        <ul className="flex-1 space-y-2" aria-live="polite">
          {mensajes.map((m, i) => (
            <li key={i} className={`whitespace-pre-wrap rounded-2xl p-3 text-sm [overflow-wrap:anywhere] ${m.rol === "persona" ? "ml-auto max-w-[85%] bg-[rgb(var(--tinta)/.08)]" : "mr-6"}`}>
              {m.rol === "ia" && <p className="mb-1 text-xs text-tenue">{`ShadyAI · ${NOMBRE_MOTOR[m.motor as MotorCharla] ?? estado.modelos?.find((x) => x.id === m.motor)?.nombre ?? m.motor}`}</p>}
              {m.rol === "ia" ? <RespuestaIa texto={m.texto} segundos={m.segundos} /> : <MensajePersona m={m} />}
            </li>
          ))}
          {pensando && <li className="px-3"><EsperandoRespuesta local={esMotorLocal(motor, estado.nube)} /></li>}
        </ul>
      )}
      <AvisoOlvido olvidados={olvidados} nueva={nueva} />
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div ref={final} />
      <Compositor
        contextoIA={contextoIA}
        id="shady-texto"
        etiqueta="Tu mensaje"
        texto={texto}
        cambiar={setTexto}
        enviar={() => void enviar()}
        puedeEnviar={texto.trim().length >= 2 || !!adjunto}
        ocupado={pensando}
        placeholder="Pregúntale algo o pídele ideas…"
        fallo={setError}
        mejorar={async (b) => (await postJson<{ texto: string }>("/api/shady/charla", { modo: "charlar", motor, mensajes: [{ rol: "persona", texto: pedidoMejora(b, "charlar") }] })).texto}
        izquierda={
          <>
            <AdjuntarArchivo redondo adjunto={adjunto} cambiar={setAdjunto} fallo={setError} />
            <PastillaModo modo={modo} cambiar={cambiarModo} />
          </>
        }
        derecha={
          <select className="pastilla" aria-label="Modelo" value={motor} onChange={(e) => setMotor(e.target.value)}>
            <option value="auto">{estado.nube ? "Automático: Nemotron Ultra" : "Automático: la IA de esta computadora"}</option>
            {gruposCharla(estado).map(([grupo, opciones]) => (
              <optgroup key={grupo} label={grupo}>
                {opciones.map((m) => <option key={m.id} value={m.id} disabled={m.apagado}>{m.nombre}</option>)}
              </optgroup>
            ))}
          </select>
        }
        nota={sale ? "Con Nemotron lo que escribes sale a NVIDIA: no pegues datos de clientes." : !estado.nube ? "Para usar Nemotron, pega tu clave de NVIDIA en Sistema." : undefined}
      />
    </>
  );
}

function Cambios({ estado, modo, cambiarModo, alEmpezar }: { estado: Estado; modo: Modo; cambiarModo: (m: Modo) => void; alEmpezar: (id: string) => void }) {
  const [repo, setRepo] = useState(estado.repos[0] ?? "");
  const [modelo, setModelo] = useState<ModeloCambio>(estado.claude ? "auto" : "chatgpt:auto");
  // Codex cambia repos con los mismos modelos de ChatGPT que ofrece la charla.
  const deChatgpt = estado.codex ? (estado.modelos ?? []).filter((m) => m.id.startsWith("chatgpt:")) : [];
  const [pedido, setPedido] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const contextoIA = useContextoShady(modelo, true, setError);

  async function empezar() {
    setError(null);
    setEnviando(true);
    try {
      const t = await postJson<Tarea>("/api/shady/tareas", { modo: "cambiar", ...contextoIA.datos, repo, modelo, pedido: pedido.trim() });
      contextoIA.limpiar();
      setPedido("");
      alEmpezar(t.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setEnviando(false);
    }
  }

  const sinMotor = !estado.claude && !deChatgpt.length;
  return (
    <>
      {sinMotor && <Aviso tipo="alerta">Para cambiar repos hace falta Claude Code (el comando <code>claude</code>) o Codex (el comando <code>codex</code>) en Linux, con tu sesión iniciada.</Aviso>}
      <Vacio titulo="¿Qué quieres que cambie?" texto="Elige el repo abajo y cuéntale el cambio. Trabaja en una copia aparte: nada cambia hasta que pulses «Integrar». Lo que pidas queda en Proyectos, a la izquierda." />
      {error && <Aviso tipo="error">{error}</Aviso>}
      <Compositor
        contextoIA={contextoIA}
        id="shady-pedido"
        etiqueta="Qué quieres que cambie"
        texto={pedido}
        cambiar={setPedido}
        enviar={() => void empezar()}
        puedeEnviar={!sinMotor && pedido.trim().length >= 3 && !!repo}
        ocupado={enviando}
        placeholder="Por ejemplo: en Programas, que el buscador también encuentre por categoría"
        fallo={setError}
        mejorar={async (b) => (await postJson<{ texto: string }>("/api/shady/charla", { modo: "charlar", motor: "auto", mensajes: [{ rol: "persona", texto: pedidoMejora(b, "cambiar", repo) }] })).texto}
        izquierda={
          <>
            <PastillaModo modo={modo} cambiar={cambiarModo} />
            <select className="pastilla" aria-label="Repo" value={repo} onChange={(e) => setRepo(e.target.value)}>
              {estado.repos.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </>
        }
        derecha={
          sinMotor ? undefined : (
            <select className="pastilla" aria-label="Modelo" value={modelo} onChange={(e) => setModelo(e.target.value as ModeloCambio)}>
              {estado.claude && (
                <optgroup label="Claude Code (tu suscripción)">
                  {ORDEN_CLAUDE.map((m) => <option key={m} value={m}>{NOMBRE_MOTOR[`claude-${m}`]}</option>)}
                </optgroup>
              )}
              {deChatgpt.length > 0 && (
                <optgroup label="ChatGPT con Codex (tu suscripción)">
                  {deChatgpt.map((m) => <option key={m.id} value={m.id}>{m.nombre.replace(/ \(internet, tu suscripción( de ChatGPT)?\)$/, "")}</option>)}
                </optgroup>
              )}
            </select>
          )
        }
        nota="Trabaja en una copia aparte. Nada cambia hasta que pulses «Integrar»."
      />
    </>
  );
}

export function DetalleTarea({ id, alCambiar }: { id: string; alCambiar: () => void }) {
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [tarea, setTarea] = useState<Tarea | null>(null);
  const [diff, setDiff] = useState<string | null>(null);
  const [otra, setOtra] = useState("");
  const campoOtra = useRef<HTMLInputElement>(null);
  const vozOtra = useDictado({ valor: otra, cambiar: setOtra, campo: campoOtra });
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const cuantos = useRef(0);
  /** Sube con cada «Seguir» para volver a mirar mientras trabaja. */
  const [vuelta, setVuelta] = useState(0);

  useEffect(() => {
    let vivo = true;
    let espera: ReturnType<typeof setTimeout>;
    const traer = async () => {
      try {
        const r = await pedir<Tarea & { nuevos: Evento[] }>(`/api/shady/tareas/${id}?desde=${cuantos.current}`);
        if (!vivo) return;
        cuantos.current += r.nuevos.length;
        if (r.nuevos.length) setEventos((e) => [...e, ...r.nuevos]);
        setTarea(r);
        if (r.estado === "trabajando") espera = setTimeout(() => void traer(), 2000);
        else alCambiar();
      } catch {
        if (vivo) espera = setTimeout(() => void traer(), 5000);
      }
    };
    void traer();
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [id, alCambiar, vuelta]);

  async function accion(que: "integrar" | "descartar" | "detener") {
    setAviso(null);
    try {
      const r = await postJson<{ mensaje?: string; estado?: Tarea["estado"] }>(`/api/shady/tareas/${id}/${que}`, {});
      setAviso({ tipo: "ok", texto: r.mensaje ?? (que === "descartar" ? "Descartada: se borró la copia aparte." : "Detenida.") });
      alCambiar();
      const nuevo = r.estado ?? (que === "integrar" ? "integrada" : que === "descartar" ? "descartada" : undefined);
      setTarea((t) => (t && nuevo ? { ...t, estado: nuevo, prueba: undefined } : t));
      // Si la IA está juntando las dos versiones, se vuelve a mirar cómo avanza.
      if (nuevo === "trabajando") setVuelta((v) => v + 1);
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    }
  }

  const [borrando, setBorrando] = useState<"preguntar" | "borrando" | null>(null);
  const [borrada, setBorrada] = useState(false);
  async function borrar() {
    setBorrando("borrando");
    try {
      await postJson(`/api/shady/tareas/${id}/borrar`, {});
      setBorrada(true);
      alCambiar();
    } catch (e) {
      setBorrando(null);
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    }
  }
  const sinIntegrar = tarea?.estado === "lista" || tarea?.estado === "error" || tarea?.estado === "trabajando";

  const [preparando, setPreparando] = useState(false);
  async function probar(parar = false) {
    setAviso(null);
    if (!parar) setPreparando(true);
    try {
      const r = await postJson<{ url?: string }>(`/api/shady/tareas/${id}/${parar ? "parar-prueba" : "probar"}`, {});
      setTarea((t) => (t ? { ...t, prueba: parar ? undefined : r.url } : t));
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setPreparando(false);
    }
  }

  async function seguir(e: React.FormEvent) {
    e.preventDefault();
    try {
      await postJson("/api/shady/tareas", { modo: "cambiar", repo: tarea?.repo ?? "geeper", pedido: otra.trim(), tarea: id });
      setOtra("");
      setVuelta((v) => v + 1);
    } catch (err) {
      setAviso({ tipo: "error", texto: err instanceof Error ? err.message : String(err) });
    }
  }

  const abierta = tarea && (tarea.estado === "lista" || tarea.estado === "error");
  if (borrada) return <p className="mt-2 text-xs text-tenue">Borrada.</p>;
  const botonBorrar = borrando === null ? (
    <button type="button" className="boton" onClick={() => setBorrando("preguntar")}>Borrar</button>
  ) : (
    <span className="flex flex-wrap items-center gap-2 text-xs">
      <span>{sinIntegrar ? "¿La borro? Se pierden los cambios que no integraste." : "¿La borro de la lista?"}</span>
      <button type="button" className="boton boton-peligro" disabled={borrando === "borrando"} onClick={() => void borrar()}>{borrando === "borrando" ? "Borrando…" : "Sí, borrar"}</button>
      <button type="button" className="boton" disabled={borrando === "borrando"} onClick={() => setBorrando(null)}>No</button>
    </span>
  );
  return (
    <div className="mt-2 space-y-2">
      <ol className="max-h-96 space-y-1 overflow-y-auto text-xs">
        {eventos.map((ev, i) => (sinRepetir(eventos, i) &&
          <li key={i} className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${ev.tipo === "herramienta" ? "text-tenue" : ev.tipo === "error" ? "text-red-300" : ev.tipo === "aviso" ? "font-medium" : ""}`}>
            {ev.tipo === "herramienta" ? `→ ${ev.texto}` : ev.texto}
          </li>
        ))}
      </ol>
      {tarea?.estado === "trabajando" && (
        <div className="flex flex-wrap items-center gap-2">
          <Cargando>La IA está trabajando…</Cargando>
          <button type="button" className="boton" onClick={() => void accion("detener")}>Detener</button>
        </div>
      )}
      {abierta && (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="boton" onClick={() => void pedir<{ diff: string }>(`/api/shady/tareas/${id}/diff`).then((r) => setDiff(r.diff))}>Ver cambios</button>
            {tarea.repo === "geeper" && !tarea.prueba && (
              <button type="button" className="boton" disabled={preparando} onClick={() => void probar()}>{preparando ? "Preparando la prueba…" : "Probar ahora"}</button>
            )}
            {tarea.estado === "lista" && <button type="button" className="boton boton-primario" onClick={() => void accion("integrar")}>Integrar</button>}
            <button type="button" className="boton" onClick={() => void accion("descartar")}>Descartar</button>
            {botonBorrar}
          </div>
          {preparando && <p className="text-xs text-tenue">Armo Geeper con estos cambios en una ventana aparte. La primera vez tarda un par de minutos.</p>}
          {tarea.prueba && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[rgb(var(--tinta)/.06)] p-2 text-xs">
              <span className="min-w-0 flex-1">Geeper con estos cambios está listo. Usa una copia de tus datos: lo que hagas ahí no cambia tus proyectos.</span>
              <a className="boton boton-primario" href={tarea.prueba} target="_blank" rel="noreferrer">Abrir la prueba</a>
              <button type="button" className="boton" onClick={() => void probar(true)}>Cerrar la prueba</button>
            </div>
          )}
          {diff !== null && <pre className="max-h-96 overflow-auto rounded bg-black/40 p-2 text-xs">{diff || "Sin cambios."}</pre>}
          <form onSubmit={(e) => void seguir(e)} className="flex flex-wrap gap-2">
            <label className="sr-only" htmlFor={`otra-${id}`}>Pídele otra vuelta</label>
            <input ref={campoOtra} id={`otra-${id}`} className="campo min-w-0 flex-1 text-base sm:text-sm" value={otra} onChange={(e) => setOtra(e.target.value)} placeholder="Pídele otra vuelta (por ejemplo: agrega una prueba)" />
            <BotonDictar {...vozOtra.boton} />
            <button type="submit" className="boton boton-primario" disabled={otra.trim().length < 3}>Seguir</button>
            <AvisoDictado aviso={vozOtra.aviso} className="basis-full" />
          </form>
        </>
      )}
      {tarea && !abierta && tarea.estado !== "trabajando" && <div className="flex flex-wrap gap-2">{botonBorrar}</div>}
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
    </div>
  );
}
