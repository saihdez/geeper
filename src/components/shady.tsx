"use client";
/**
 * ShadyAI (DECISIONES §39): conversar con Nemotron o con la IA local, y pedirle a Claude Code que cambie
 * Geeper, Farol u otro repo en una rama aparte que sólo se integra cuando pulsas «Integrar».
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Aviso, Cargando, pedir, postJson } from "./comun";
import { MODELOS_CLAUDE, MOTORES_CHARLA, NOMBRE_MOTOR, type ModeloCambio, type MotorCharla } from "@/lib/shady/texto";
import { ACEPTA_ADJUNTO, avisoMensajeLargo, errorLegible, esMotorLocal, mensajeConAdjunto, prepararAdjunto, recortarCharla, separarPensamiento, textoEspera, type AdjuntoCharla } from "@/lib/shady/charla";

export interface Estado { repos: string[]; nube: boolean; local: boolean; claude: boolean; codex?: boolean; modelos?: { id: string; nombre: string }[] }
/** `texto` es lo que recibe el modelo; `visible`, lo que escribió la persona (sin el archivo). */
export interface Mensaje { rol: "persona" | "ia"; texto: string; motor?: string; visible?: string; adjunto?: string; segundos?: number }
interface Evento { tipo: "texto" | "herramienta" | "fin" | "error" | "aviso"; texto: string }
export interface Tarea { id: string; repo: string; rama: string; estado: "trabajando" | "lista" | "error" | "integrada" | "descartada"; pedido: string; eventos: number }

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
export function AdjuntarArchivo({ adjunto, cambiar, fallo }: { adjunto: AdjuntoCharla | null; cambiar: (a: AdjuntoCharla | null) => void; fallo: (m: string) => void }) {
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
          if (/no está encendido/.test(m)) setApagado(true);
          else setError(m);
        },
      ),
    [],
  );
  useEffect(() => void cargar(), [cargar]);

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

  return { estado, apagado, error, encendiendo, encender };
}

export function Shady() {
  const { estado, apagado, error, encendiendo, encender } = useShady();
  const [modo, setModo] = useState<"charlar" | "cambiar">("charlar");

  return (
    <section className="space-y-3">
      <h1 className="titulo-pagina">ShadyAI</h1>
      <p className="text-sm text-tenue">
        Conversa con la IA o pídele que mejore Geeper, Farol u otro de tus sistemas. Los cambios se hacen en una copia aparte y sólo
        entran cuando tú dices que sí. Nunca sube nada a internet.
      </p>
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
      {estado && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Qué hacer">
            {(["charlar", "cambiar"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={modo === m} className="opcion" onClick={() => setModo(m)}>
                {m === "charlar" ? "Conversar" : "Cambiar un repo"}
              </button>
            ))}
          </div>
          {modo === "charlar" ? <Charla estado={estado} /> : <Cambios estado={estado} />}
        </>
      )}
    </section>
  );
}

function Charla({ estado }: { estado: Estado }) {
  const [motor, setMotor] = useState<string>("auto");
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [olvidados, setOlvidados] = useState(0);
  const [adjunto, setAdjunto] = useState<AdjuntoCharla | null>(null);
  const [error, setError] = useState<string | null>(null);

  function nueva() {
    setMensajes([]);
    setOlvidados(0);
    setError(null);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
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
      const r = await postJson<{ texto: string; motor: string }>("/api/shady/charla", { modo: "charlar", motor, mensajes: paraEnviar.mensajes });
      setMensajes([...nuevos, { rol: "ia", texto: r.texto, motor: r.motor, segundos: Math.round((Date.now() - inicio) / 1000) }]);
    } catch (err) {
      setError(errorLegible(err instanceof Error ? err.message : String(err)));
    } finally {
      setPensando(false);
    }
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm">
        <span className="text-tenue">Modelo</span>
        <select className="campo mt-1 block w-full sm:w-auto" value={motor} onChange={(e) => setMotor(e.target.value)}>
          {MOTORES_CHARLA.map((m) => (
            <option key={m} value={m} disabled={(m.startsWith("nemotron") && !estado.nube) || (m === "local" && !estado.local)}>{m === "auto" && estado.nube ? "Automático: Nemotron Ultra" : m === "auto" ? "Automático: la IA de esta computadora" : NOMBRE_MOTOR[m]}</option>
          ))}
          {estado.modelos?.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
        </select>
      </label>
      {!estado.nube && <p className="text-xs text-tenue">Para usar Nemotron, pega tu clave de NVIDIA en Sistema.</p>}
      <p className="text-xs text-tenue">Con Nemotron, lo que escribes sale a NVIDIA: no pegues datos de clientes; para eso elige la IA de esta computadora.</p>
      <ul className="space-y-2" aria-live="polite">
        {mensajes.map((m, i) => (
          <li key={i} className={`tarjeta whitespace-pre-wrap p-3 text-sm [overflow-wrap:anywhere] ${m.rol === "persona" ? "ml-6" : "mr-6"}`}>
            <p className="mb-1 text-xs text-tenue">{m.rol === "persona" ? "Tú" : `ShadyAI · ${NOMBRE_MOTOR[m.motor as MotorCharla] ?? estado.modelos?.find((x) => x.id === m.motor)?.nombre ?? m.motor}`}</p>
            {m.rol === "ia" ? <RespuestaIa texto={m.texto} segundos={m.segundos} /> : <MensajePersona m={m} />}
          </li>
        ))}
        {pensando && <li><EsperandoRespuesta local={esMotorLocal(motor, estado.nube)} /></li>}
      </ul>
      <AvisoOlvido olvidados={olvidados} nueva={nueva} />
      {error && <Aviso tipo="error">{error}</Aviso>}
      <form onSubmit={(e) => void enviar(e)} className="space-y-2">
        <label className="sr-only" htmlFor="shady-texto">Tu mensaje</label>
        <textarea id="shady-texto" className="campo min-h-24 w-full text-base sm:text-sm" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Pregúntale algo o pídele ideas…" />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="boton boton-primario" disabled={pensando || (texto.trim().length < 2 && !adjunto)}>Enviar</button>
          <AdjuntarArchivo adjunto={adjunto} cambiar={setAdjunto} fallo={setError} />
          {mensajes.length > 0 && <button type="button" className="boton" disabled={pensando} onClick={nueva}>Charla nueva</button>}
        </div>
      </form>
    </div>
  );
}

function Cambios({ estado }: { estado: Estado }) {
  const [repo, setRepo] = useState(estado.repos[0] ?? "");
  const [modelo, setModelo] = useState<ModeloCambio>(estado.claude ? "auto" : "chatgpt:auto");
  // Codex cambia repos con los mismos modelos de ChatGPT que ofrece la charla.
  const deChatgpt = estado.codex ? (estado.modelos ?? []).filter((m) => m.id.startsWith("chatgpt:")) : [];
  const [pedido, setPedido] = useState("");
  const [tareas, setTareas] = useState<Tarea[]>([]);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargarTareas = useCallback(() => pedir<{ tareas: Tarea[] }>("/api/shady/tareas").then((r) => setTareas(r.tareas), () => {}), []);
  useEffect(() => void cargarTareas(), [cargarTareas]);
  // Estable: DetalleTarea vuelve a mirar cada vez que cambia (con una función nueva en cada dibujo, no paraba).
  const alCambiarTarea = useCallback(() => void cargarTareas(), [cargarTareas]);

  async function empezar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const t = await postJson<Tarea>("/api/shady/tareas", { modo: "cambiar", repo, modelo, pedido: pedido.trim() });
      setPedido("");
      setAbierta(t.id);
      await cargarTareas();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  if (!estado.claude && !deChatgpt.length) return <Aviso tipo="alerta">Para cambiar repos hace falta Claude Code (el comando <code>claude</code>) o Codex (el comando <code>codex</code>) en Linux, con tu sesión iniciada.</Aviso>;
  return (
    <div className="space-y-3">
      <form onSubmit={(e) => void empezar(e)} className="tarjeta space-y-2 p-3 text-sm">
        <div className="flex flex-wrap gap-3">
          <label>
            <span className="text-tenue">Repo</span>
            <select className="campo mt-1 block" value={repo} onChange={(e) => setRepo(e.target.value)}>
              {estado.repos.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <label>
            <span className="text-tenue">Motor</span>
            <select className="campo mt-1 block" value={modelo} onChange={(e) => setModelo(e.target.value as ModeloCambio)}>
              {estado.claude && MODELOS_CLAUDE.map((m) => <option key={m} value={m}>{NOMBRE_MOTOR[`claude-${m}`]}</option>)}
              {deChatgpt.map((m) => <option key={m.id} value={m.id}>{`Codex: ${m.nombre.replace(/ \(internet, tu suscripción( de ChatGPT)?\)$/, "")}`}</option>)}
            </select>
          </label>
        </div>
        <label className="block">
          <span className="text-tenue">¿Qué quieres que cambie?</span>
          <textarea className="campo mt-1 min-h-24 w-full text-base sm:text-sm" value={pedido} onChange={(e) => setPedido(e.target.value)} placeholder="Por ejemplo: en Programas, que el buscador también encuentre por categoría" />
        </label>
        <button type="submit" className="boton boton-primario" disabled={pedido.trim().length < 3 || !repo}>Empezar</button>
        <span className="ml-2 text-xs text-tenue">Trabaja en una copia aparte. Nada cambia hasta que pulses «Integrar».</span>
      </form>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <ul className="space-y-2">
        {tareas.map((t) => (
          <li key={t.id} className="tarjeta p-3 text-sm">
            <button type="button" className="w-full text-left" aria-expanded={abierta === t.id} onClick={() => setAbierta(abierta === t.id ? null : t.id)}>
              <span className="font-medium">{t.repo}</span> · <span className="text-tenue">{ESTADO_TAREA[t.estado]}</span>
              <span className="block truncate text-tenue">{t.pedido}</span>
            </button>
            {abierta === t.id && <DetalleTarea id={t.id} alCambiar={alCambiarTarea} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DetalleTarea({ id, alCambiar }: { id: string; alCambiar: () => void }) {
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [tarea, setTarea] = useState<Tarea | null>(null);
  const [diff, setDiff] = useState<string | null>(null);
  const [otra, setOtra] = useState("");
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
      const r = await postJson<{ mensaje?: string }>(`/api/shady/tareas/${id}/${que}`, {});
      setAviso({ tipo: "ok", texto: r.mensaje ?? (que === "descartar" ? "Descartada: se borró la copia aparte." : "Detenida.") });
      alCambiar();
      setTarea((t) => (t ? { ...t, estado: que === "integrar" ? "integrada" : que === "descartar" ? "descartada" : t.estado } : t));
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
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
  return (
    <div className="mt-2 space-y-2">
      <ol className="max-h-96 space-y-1 overflow-y-auto text-xs">
        {eventos.map((ev, i) => (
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
            {tarea.estado === "lista" && <button type="button" className="boton boton-primario" onClick={() => void accion("integrar")}>Integrar</button>}
            <button type="button" className="boton" onClick={() => void accion("descartar")}>Descartar</button>
          </div>
          {diff !== null && <pre className="max-h-96 overflow-auto rounded bg-black/40 p-2 text-xs">{diff || "Sin cambios."}</pre>}
          <form onSubmit={(e) => void seguir(e)} className="flex flex-wrap gap-2">
            <label className="sr-only" htmlFor={`otra-${id}`}>Pídele otra vuelta</label>
            <input id={`otra-${id}`} className="campo min-w-0 flex-1 text-base sm:text-sm" value={otra} onChange={(e) => setOtra(e.target.value)} placeholder="Pídele otra vuelta (por ejemplo: agrega una prueba)" />
            <button type="submit" className="boton boton-primario" disabled={otra.trim().length < 3}>Seguir</button>
          </form>
        </>
      )}
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
    </div>
  );
}
