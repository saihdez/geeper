"use client";
/**
 * La pestaña «ShadyAI» del asistente flotante. Con un modelo que hace cambios (Claude Code o Codex), lo que
 * pides se vuelve una tarea de ShadyAI sobre Geeper: trabaja en una copia aparte y sólo entra cuando pulsas
 * «Integrar». Con un modelo que sólo conversa (Nemotron, la IA de esta computadora…), responde aquí mismo.
 * En los dos casos le dice en qué página estás, para que «esto» o «esta página» se entienda.
 */
import { useContextoShady } from "./shady-contexto";
import { EtiquetaRed } from "./shady-red";
import { EVENTO_SHADY_PEDIR, tomarPedidoShady, verPedidoShady } from "@/components/plan-asistente";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useNombreMotor, useTextosCharla, type IdMotor } from "@/i18n/shady";
import { sinRedundancias } from "@/servicios/shady/duenos";
import { MODELOS_CLAUDE, MOTORES_CHARLA, NOMBRE_MOTOR, type MotorCharla } from "@/servicios/shady/texto";
import { Aviso, Cargando, pedir, postJson } from "./comun";
import { AvisoDictado, BotonDictar, useDictado } from "./dictado";
import { ColaMensajes, useColaCharla, AdjuntarArchivo, AvisoOlvido, MedidorContexto, DetalleTarea, EsperandoRespuesta, MensajePersona, RespuestaIa, useShady, type Estado, type Mensaje, type Tarea } from "./shady";
import { esMotorLocal, mensajeConAdjunto, recortarCharla, type AdjuntoCharla } from "@/servicios/shady/charla";
import { desdeUltimoResumen, mensajeResumen, MINIMO_PARA_RESUMIR, pedidoResumen, tocaResumir, usoContexto } from "@/servicios/shady/compactar";

const CLAVE_MODELO = "geeper:shady:modelo";
const REPO = "geeper";

interface Opcion { valor: string; nombre: string }

/** «hacer:<modelo>» crea una tarea que cambia Geeper; «hablar:<motor>» sólo responde. */
/** Los nombres de los modelos, en español salvo que se pase otro idioma. */
const nombreEs = (id: IdMotor) => (id === "auto-nube" ? "Automático: Nemotron Ultra" : id === "auto-local" ? "Automático: la IA de esta computadora" : NOMBRE_MOTOR[id]);

export function opcionesShady(estado: Estado, nombre: (id: IdMotor) => string = nombreEs): { hacer: Opcion[]; hablar: Opcion[] } {
  // Sin los que otro supera en todo (versiones anteriores, variantes más lentas del mismo modelo).
  const modelos = sinRedundancias(estado.modelos ?? []);
  const chatgpt = modelos.filter((m) => m.id.startsWith("chatgpt:"));
  const hacer: Opcion[] = [
    ...(estado.claude ? MODELOS_CLAUDE.filter((m) => !m.startsWith("claude-")).map((m) => ({ valor: `hacer:${m}`, nombre: nombre(`claude-${m}`) })) : []),
    ...(estado.codex ? chatgpt.map((m) => ({ valor: `hacer:${m.id}`, nombre: `Codex: ${m.nombre.replace(/ \(internet, (?:tu suscripción de ChatGPT|your ChatGPT subscription|tu suscripción|your subscription)\)$/, "")}` })) : []),
    ...modelos.filter((m) => estado.codigo?.includes(m.id)).map((m) => ({ valor: `hacer:${m.id}`, nombre: m.nombre })),
  ];
  const hablar: Opcion[] = [
    ...MOTORES_CHARLA.filter((m) => (m === "auto" ? estado.nube || estado.local : m === "local" ? estado.local : estado.nube)).map((m) => ({
      valor: `hablar:${m}`,
      nombre: m === "auto" ? nombre(estado.nube ? "auto-nube" : "auto-local") : nombre(m),
    })),
    ...modelos.map((m) => ({ valor: `hablar:${m.id}`, nombre: m.nombre })),
  ];
  return { hacer: sinRepetidas(hacer), hablar: sinRepetidas(hablar) };
}

/** La lista de modelos de ShadyAI también trae a Nemotron, que ya está entre los fijos: se deja el primero. */
function sinRepetidas(ops: Opcion[]): Opcion[] {
  const vistas = new Set<string>();
  return ops.filter((o) => !vistas.has(o.valor) && vistas.add(o.valor));
}

/** Lo que se le agrega al pedido para que sepa dónde estás. */
export function contextoPagina(pagina: string, ruta: string): string {
  const proyecto = /^\/proyectos\/([^/]+)/.exec(ruta)?.[1];
  return `(Contexto: lo pido desde Geeper, en la página «${pagina}», ruta ${ruta}${proyecto ? `, con el proyecto ${proyecto} abierto` : ""}.)`;
}

type Item = { tipo: "tarea"; id: string } | { tipo: "mensaje"; mensaje: Mensaje };

export function ShadyFlotante({ ruta, pagina, visible }: { ruta: string; pagina: string; visible: boolean }) {
  const t = useTranslations("shady.flotante");
  const tTarea = useTranslations("shady.estadoTarea");
  const tShady = useTranslations("shady.shady");
  const tCharla = useTranslations("shady.charla");
  const nombreDe = useNombreMotor();
  const { mensajeLargo, errorLegible } = useTextosCharla();
  const { estado, apagado, error, encendiendo, encender } = useShady();
  const [eleccion, setEleccion] = useState<string | null>(null);
  const [conPagina, setConPagina] = useState(true);
  // Lo que el asistente de Geeper le pasó (plan-asistente.tsx): queda escrito para que la persona lo revise y lo envíe.
  const [texto, setTexto] = useState(() => verPedidoShady() ?? "");
  useEffect(() => {
    tomarPedidoShady();
    const alPedir = () => { const p = tomarPedidoShady(); if (p) setTexto(p); };
    window.addEventListener(EVENTO_SHADY_PEDIR, alPedir);
    return () => window.removeEventListener(EVENTO_SHADY_PEDIR, alPedir);
  }, []);
  const [items, setItems] = useState<Item[]>([]);
  const mensajes = items.flatMap((x) => (x.tipo === "mensaje" ? [x.mensaje] : []));
  const [tareas, setTareas] = useState<Record<string, Tarea>>({});
  const [abierta, setAbierta] = useState<string | null>(null);
  const [pensando, setPensando] = useState(false);
  const [respondiendo, setRespondiendo] = useState(false);
  const cola = useColaCharla();
  const ocupado = (pensando && !respondiendo) || cola.enCola.length >= 10;
  const [olvidados, setOlvidados] = useState(0);
  const [adjunto, setAdjunto] = useState<AdjuntoCharla | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const idTexto = useId();
  const entrada = useRef<HTMLTextAreaElement>(null);
  const final = useRef<HTMLDivElement>(null);

  const cargarTareas = useCallback(
    () =>
      pedir<{ tareas: Tarea[] }>("/api/shady/tareas").then(
        (r) => {
          const deGeeper = r.tareas.filter((t) => t.repo === REPO);
          setTareas(Object.fromEntries(deGeeper.map((t) => [t.id, t])));
          // Las de antes que siguen pendientes (trabajando o por revisar) quedan arriba; las nuevas se suman abajo.
          const pendientes = deGeeper.filter((t) => t.estado !== "integrada" && t.estado !== "descartada").slice(0, 5).reverse();
          // Las borradas desaparecen también de aquí.
          setItems((xs) => (xs.length ? xs.filter((x) => x.tipo !== "tarea" || deGeeper.some((t) => t.id === x.id)) : pendientes.map((t) => ({ tipo: "tarea", id: t.id }))));
        },
        () => undefined,
      ),
    [],
  );
  useEffect(() => {
    if (estado) void cargarTareas();
  }, [estado, cargarTareas]);
  // Estable: DetalleTarea vuelve a mirar cada vez que cambia.
  const alCambiarTarea = useCallback(() => void cargarTareas(), [cargarTareas]);

  const ops = estado ? opcionesShady(estado, nombreDe) : null;
  const todas = ops ? [...ops.hacer, ...ops.hablar] : [];
  // La elegida antes (si sigue disponible) o la primera que hace cambios.
  const valor = eleccion && todas.some((o) => o.valor === eleccion) ? eleccion : (ops?.hacer[0] ?? ops?.hablar[0])?.valor ?? "";
  const hace = valor.startsWith("hacer:");
  const voz = useDictado({ valor: texto, cambiar: setTexto, campo: entrada, max: hace ? 6000 : undefined });
  const contextoIA = useContextoShady(valor.slice(valor.indexOf(":") + 1), hace, setFallo, hace ? undefined : setAdjunto);

  useEffect(() => {
    // Se lee después de montar para que el HTML del servidor y el primer dibujo coincidan.
    const leer = () => {
      try { setEleccion(localStorage.getItem(CLAVE_MODELO)); } catch { /* sin almacenamiento */ }
    };
    leer();
  }, []);
  useEffect(() => {
    if (visible) entrada.current?.focus();
  }, [visible]);
  useEffect(() => {
    final.current?.scrollIntoView({ block: "end" });
  }, [items.length, pensando]);

  function elegir(v: string) {
    setEleccion(v);
    try { localStorage.setItem(CLAVE_MODELO, v); } catch { /* sin almacenamiento */ }
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const pedido = texto.trim();
    const conArchivo = !hace && !!adjunto;
    if (ocupado || contextoIA.bloqueado || (pedido.length < 3 && !conArchivo) || !valor) return;
    const contexto = conPagina ? `\n\n${contextoPagina(pagina, ruta)}` : "";
    const completo = conArchivo ? mensajeConAdjunto(pedido, adjunto) : pedido;
    if (!hace) {
      const largo = mensajeLargo(completo);
      if (largo) return setFallo(largo);
    }
    setFallo(null);
    setTexto("");
    if (hace) {
      setPensando(true);
      try {
        const t = await postJson<Tarea>("/api/shady/tareas", { modo: "cambiar", ...contextoIA.datos, repo: REPO, modelo: valor.slice("hacer:".length), pedido: `${pedido}${contexto}` });
        contextoIA.limpiar();
        setTareas((ts) => ({ ...ts, [t.id]: { ...t, pedido } }));
        setItems((xs) => [...xs, { tipo: "tarea", id: t.id }]);
        setAbierta(t.id);
      } catch (err) {
        setTexto(pedido);
        setFallo(err instanceof Error ? err.message : String(err));
      } finally {
        setPensando(false);
      }
      return;
    }
    const motor = valor.slice("hablar:".length);
    const nuevo: Mensaje = { rol: "persona", texto: completo, visible: pedido, ...(conArchivo && adjunto ? { adjunto: adjunto.nombre } : {}) };
    setAdjunto(null);
    contextoIA.limpiar();
    const ejecutar = (historial: Mensaje[]) => responder(historial, nuevo, motor, contexto);
    if (respondiendo) {
      cola.agregar(pedido || adjunto?.nombre || completo, ejecutar);
      return;
    }
    setRespondiendo(true);
    try {
      await ejecutar(mensajes);
    } catch (err) {
      const pendientes = cola.cancelar();
      if (pendientes.length) setTexto(actual => [...pendientes, actual].filter(Boolean).join("\n"));
      setFallo(errorLegible(err instanceof Error ? err.message : String(err)));
    } finally {
      setRespondiendo(false);
      setPensando(false);
    }
  }

  async function responder(mensajes: Mensaje[], nuevo: Mensaje, motor: string, contexto: string): Promise<string | null> {
    const inicio = ahora();
    setPensando(true);
    // Como en la charla de ShadyAI: si ya casi no cabe, primero resume lo anterior (en vez de olvidarlo).
    let previos = mensajes;
    if (tocaResumir([...previos, nuevo])) {
      try {
        const resumen = await resumir(motor, previos);
        previos = [...previos, resumen];
        setItems((xs) => [...xs, { tipo: "mensaje", mensaje: resumen }]);
      } catch { /* si no pudo resumir, sigue y recorta como antes */ }
    }
    const charla = desdeUltimoResumen([...previos, nuevo]);
    setItems((xs) => [...xs, { tipo: "mensaje", mensaje: nuevo }]);
    const paraEnviar = recortarCharla(charla.map(({ rol, texto }, i, xs) => ({ rol, texto: i === xs.length - 1 ? `${texto}${contexto}` : texto })));
    setOlvidados(paraEnviar.olvidados);
    const r = await postJson<{ texto: string; motor: string }>("/api/shady/charla", { modo: "charlar", motor, mensajes: paraEnviar.mensajes, ...contextoIA.datos });
    const respuesta: Mensaje = { rol: "ia", texto: r.texto, motor: r.motor, segundos: Math.round((ahora() - inicio) / 1000) };
    setItems((xs) => [...xs, { tipo: "mensaje", mensaje: respuesta }]);
    const siguiente = cola.siguiente();
    return siguiente ? siguiente.ejecutar([...previos, nuevo, respuesta]) : r.texto;
  }

  /** Pide el resumen de lo conversado; devuelve la marca que lo guarda en la charla. */
  async function resumir(motor: string, base: Mensaje[]): Promise<Mensaje> {
    const r = await postJson<{ texto: string }>("/api/shady/charla", { modo: "charlar", motor, mensajes: [{ rol: "persona", texto: pedidoResumen(base) }] });
    return mensajeResumen(r.texto);
  }

  /** El medidor: resume ahora. */
  async function resumirAhora() {
    if (pensando || !valor.startsWith("hablar:")) return;
    setPensando(true);
    setFallo(null);
    try {
      const resumen = await resumir(valor.slice("hablar:".length), mensajes);
      setItems((xs) => [...xs, { tipo: "mensaje", mensaje: resumen }]);
      setOlvidados(0);
    } catch (err) {
      setFallo(errorLegible(err instanceof Error ? err.message : String(err)));
    } finally {
      setPensando(false);
    }
  }

  /** Quita la conversación; las tareas siguen ahí. */
  function charlaNueva() {
    contextoIA.limpiar();
    setItems((xs) => xs.filter((x) => x.tipo === "tarea"));
    setOlvidados(0);
    setFallo(null);
  }
  const hayCharla = items.some((x) => x.tipo === "mensaje");

  const nombreMotor = (m?: string) => (m ? (m in NOMBRE_MOTOR ? nombreDe(m as MotorCharla) : estado?.modelos?.find((x) => x.id === m)?.nombre ?? m) : "");
  const sinRepo = estado && !estado.repos.includes(REPO);

  function mensajesYTareas() {
    return (
      items.map((x, i) => {
        if (x.tipo === "mensaje") {
          const m = x.mensaje;
          if (m.resumen) return <p key={`m${i}`} className="text-center text-xs text-tenue" title={m.texto}>{tCharla("resumidaAqui")}</p>;
          return (
            <div key={`m${i}`} className={m.rol === "persona" ? "flex justify-end" : ""}>
              <div className={`max-w-[92%] rounded-lg px-3 py-2 text-sm ${m.rol === "persona" ? "bg-sky-800 text-white" : "bg-white/5"}`}>
                {m.rol === "ia" && <p className="mb-1 text-xs text-tenue">{nombreMotor(m.motor)}</p>}
                {m.rol === "ia" ? <div className="wrap-break-word"><RespuestaIa texto={m.texto} segundos={m.segundos} /></div> : <p className="wrap-break-word"><MensajePersona m={m} /></p>}
              </div>
            </div>
          );
        }
        const tarea = tareas[x.id];
        if (!tarea) return null;
        const abiertaEsta = abierta === tarea.id;
        return (
          <div key={tarea.id} className="rounded-lg bg-white/5 px-3 py-2 text-sm">
            <button type="button" className="w-full text-left" aria-expanded={abiertaEsta} onClick={() => setAbierta(abiertaEsta ? null : tarea.id)}>
              <span className="line-clamp-2 wrap-break-word">{tarea.pedido.replace(/\n\n\(Contexto:[^)]*\)\s*$/, "")}</span>
              <span className={`mt-1 block text-xs ${tarea.estado === "lista" ? "text-emerald-300" : tarea.estado === "error" ? "text-red-300" : "text-tenue"}`}>
                {tTarea(tarea.estado)}{abiertaEsta ? "" : t("verDetalle")}
              </span>
            </button>
            {abiertaEsta && <DetalleTarea estadoMotor={estado} id={tarea.id} alCambiar={alCambiarTarea} alContinuar={nueva => {
                setTareas(previas => ({ ...previas, [nueva.id]: nueva }));
                setItems(xs => [...xs, { tipo: "tarea", id: nueva.id }]);
                setAbierta(nueva.id);
              }} />}
          </div>
        );
      })
    );
  }

  function historial() {
    return (
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
        {error && <Aviso tipo="error">{error}</Aviso>}
        {apagado && (
          <Aviso tipo="alerta">
            <p>{tShady("apagado")}</p>
            <button type="button" className="boton boton-primario mt-2" disabled={encendiendo} onClick={() => void encender()}>
              {encendiendo ? tShady("encendiendo") : tShady("encender")}
            </button>
          </Aviso>
        )}
        {!estado && !apagado && !error && <Cargando>{tShady("buscando")}</Cargando>}
        {estado && !items.length && (
          <div className="rounded-lg bg-white/5 px-3 py-2 text-sm">
            <p>{t("intro")}</p>
            <p className="mt-1 text-xs text-tenue">{t("introNota")}</p>
          </div>
        )}
        {mensajesYTareas()}
        {pensando && <EsperandoRespuesta local={esMotorLocal(valor.slice("hablar:".length), !!estado?.nube)} />}
        <AvisoOlvido olvidados={olvidados} nueva={charlaNueva} />
        {fallo && <Aviso tipo="error">{fallo}</Aviso>}
        <div ref={final} />
      </div>
    );
  }

  function selectorModelo() {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`${idTexto}-modelo`}>{t("modelo")}</label>
        <select disabled={pensando} id={`${idTexto}-modelo`} className="campo min-w-0 flex-1 basis-40 py-1 text-xs" value={valor} onChange={(e) => elegir(e.target.value)}>
          {ops?.hacer.length ? <optgroup label={t("grupoHacen")}>{ops.hacer.map((o) => <option key={o.valor} value={o.valor}>{o.nombre}</option>)}</optgroup> : null}
          {ops?.hablar.length ? <optgroup label={t("grupoResponden")}>{ops.hablar.map((o) => <option key={o.valor} value={o.valor}>{o.nombre}</option>)}</optgroup> : null}
        </select>
        {estado && <EtiquetaRed motor={valor.slice(valor.indexOf(":") + 1)} conectados={estado} />}
        {contextoIA.selector}
        <label className="flex items-center gap-1.5 text-xs text-tenue" title={t("paginaAyuda")}>
          <input type="checkbox" checked={conPagina} onChange={(e) => setConPagina(e.target.checked)} />
          <span className="max-w-[10rem] truncate">{t("sobre", { pagina })}</span>
        </label>
        {!hace && <AdjuntarArchivo adjunto={adjunto} cambiar={setAdjunto} fallo={setFallo} />}
        {hayCharla && <button type="button" className="text-xs text-tenue underline" disabled={pensando} onClick={charlaNueva}>{t("charlaNueva")}</button>}
      </div>
    );
  }

  function formulario() {
    return (
      estado && (
        <form className="space-y-2 border-t border-borde p-3" onSubmit={(e) => void enviar(e)}>
          <ColaMensajes enCola={cola.enCola} local />
          {sinRepo && <Aviso tipo="alerta">{t("sinRepo")}</Aviso>}
          {ops && !ops.hacer.length && (
            <p className="text-xs text-tenue">{t("sinMotor")}</p>
          )}
          {selectorModelo()}
          {contextoIA.vista}
          <div className="flex gap-2">
            <label htmlFor={idTexto} className="sr-only">{t("etiqueta")}</label>
            <textarea onPaste={contextoIA.pegar} id={idTexto} ref={entrada} rows={2} className="campo min-w-0 flex-1 resize-none text-base sm:text-sm" value={texto} maxLength={hace ? 6000 : undefined}
              placeholder={hace ? t("placeholderHacer") : t("placeholderHablar")}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
            {!hace && <span className="self-end"><MedidorContexto uso={usoContexto(mensajes)} disabled={pensando || desdeUltimoResumen(mensajes).length < MINIMO_PARA_RESUMIR} resumir={() => void resumirAhora()} /></span>}
            <BotonDictar {...voz.boton} disabled={pensando} />
            <button type="submit" className="boton boton-primario self-end" disabled={contextoIA.bloqueado || (texto.trim().length < 3 && !(adjunto && !hace)) || ocupado || !valor || !!sinRepo}>
              {hace ? t("hacer") : t("enviar")}
            </button>
          </div>
          <AvisoDictado aviso={voz.aviso} />
        </form>
      )
    );
  }

  return (
    <>
      {historial()}
      {formulario()}
    </>
  );
}

/** El reloj, fuera del componente (la regla de pureza de React no deja llamar a Date.now dentro). */
const ahora = () => Date.now();
