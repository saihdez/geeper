"use client";
/**
 * La pestaña «ShadyAI» del asistente flotante. «En Geeper» hace lo que se le pide con las manos del asistente
 * (src/lib/manos.ts): reconoce el pedido al instante o se lo pregunta al modelo elegido, muestra los pasos y empieza
 * con el «sí» de la persona. «Cambiar Geeper» lo vuelve una tarea de código (Claude Code, Codex…) en una copia aparte
 * que sólo entra cuando se pulsa «Integrar». En los dos casos dice en qué página está, para que «esto» se entienda.
 */
import { useContextoShady } from "./shady-contexto";
import { EtiquetaRed } from "./shady-red";
import { consultaImagenes, type EstadoImagenes } from "@/lib/estado-imagenes-chat";
import { aprobarHablando, pararPlan, cancelarPlan, planPropuesto, usePlan, EVENTO_SHADY_PEDIR, proponerPlan, TarjetaPlan, tomarPedidoShady, verPedidoShady } from "@/components/plan-asistente";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { useNombreMotor, useTextosCharla, type IdMotor } from "@/i18n/shady";
import type { Paso } from "@/lib/manos";
import { sinRedundancias } from "@/servicios/shady/duenos";
import { pedidoMejora } from "@/servicios/shady/mejorar";
import { MODELOS_CLAUDE, MOTORES_CHARLA, NOMBRE_MOTOR, type MotorCharla } from "@/servicios/shady/texto";
import { Aviso, Cargando, pedir, postJson } from "./comun";
import { useEnEstaPc } from "./islote";
import { ConversarPorVoz } from "./shady-voz";
import { RecuerdoAsistente } from "./recuerdo-asistente";
import { notaDe } from "@/lib/programa-ordenes";
import { guiaGeepy, respuestaDudosa, respuestaHablada, separarConsulta } from "@/lib/geepy";
import { EsperaTarjeta, useEsperaTarjeta } from "./espera-tarjeta";
import { elementosHistorial, FILA, grupoFecha, PUNTO, type Marca, type ResumenCharla, type TareaLista } from "./shady-historial";
import { MenuModelo, MenuPermisos, modelosApagados, nombreCorto } from "./shady-menus";
import { gruposCambio, useEsperaModelo } from "./shady-motor";
import { useColaCharla, AdjuntarArchivo, AvisoOlvido, Compositor, SOLO_ICONO, MedidorContexto, DetalleTarea, EsperandoRespuesta, MensajePersona, pedidoConArchivo, RespuestaIa, useGruposConversar, usePermisos, useShady, type Estado, type Mensaje } from "./shady";
import { esMotorLocal, mensajeConAdjunto, recortarCharla, TOPE_CHARLA, type AdjuntoCharla } from "@/servicios/shady/charla";
import { desdeUltimoResumen, mensajeResumen, MINIMO_PARA_RESUMIR, pedidoResumen, tocaResumir, usoContexto } from "@/servicios/shady/compactar";

const CLAVE_MODELO = "geeper:shady:panel-modelo";
const CLAVE_TAREA = "geeper:shady:panel-tarea";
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

/** El pedido sin el contexto de la página que se le agrega al enviarlo. */
const pedidoVisible = (t: Pick<TareaLista, "pedido">) => t.pedido.replace(/\n\n\(Contexto:[^)]*\)\s*$/, "");

/** El lápiz de «Conversación nueva», igual en las dos pestañas del panel. */
export function BotonNueva({ etiqueta, alPulsar }: { etiqueta: string; alPulsar: () => void }) {
  return (
    <button type="button" className="boton-redondo" aria-label={etiqueta} title={etiqueta} onClick={alPulsar}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
    </button>
  );
}

/** Lo que se ve en las dos pestañas del panel antes de escribir: una pregunta, lo que haya para hacer ya y unas ideas. */
export function Bienvenida({ titulo, nota, ideas, alElegir, disabled, children }: {
  titulo: string; nota?: string; ideas: string[]; alElegir: (idea: string) => void; disabled?: boolean; children?: React.ReactNode;
}) {
  return (
    <div className="my-auto space-y-4 py-4">
      <div className="space-y-1 text-center">
        <p className="text-base font-medium text-balance wrap-break-word">{titulo}</p>
        {nota && <p className="text-xs text-tenue text-balance">{nota}</p>}
      </div>
      {children}
      {ideas.length > 0 && (
        <ul className="space-y-2">
          {ideas.map((x) => <li key={x}><button type="button" className="opcion w-full" disabled={disabled} onClick={() => alElegir(x)}>{x}</button></li>)}
        </ul>
      )}
    </div>
  );
}

/** `lugarBotones`: la fila de las pestañas del panel, donde van sus botones. */
export function ShadyFlotante({ ruta, pagina, visible, lugarBotones }: { ruta: string; pagina: string; visible: boolean; lugarBotones: HTMLElement | null }) {
  const t = useTranslations("shady.flotante");
  const tHist = useTranslations("shady.historial");
  const tShady = useTranslations("shady.shady");
  const tCharla = useTranslations("shady.charla");
  const nombreDe = useNombreMotor();
  const { mensajeLargo, errorLegible } = useTextosCharla();
  const { estado, apagado, error, encendiendo, encender } = useShady();
  const [eleccion, setEleccion] = useState<string | null>(null);
  /** Un pedido de cambiar Geeper por dentro que dejó el asistente: pasa a ese modo y lo dice. */
  const [esCambio, setEsCambio] = useState(() => !!verPedidoShady());
  /** El último modelo elegido para hacer cosas: con él se ejecuta el plan de una tarea. */
  const [cerebro, setCerebro] = useState<string | null>(null);
  // Lo que el asistente de Geeper le pasó (plan-asistente.tsx): queda escrito para que la persona lo revise y lo envíe.
  const [texto, setTexto] = useState(() => verPedidoShady() ?? "");
  // Se ve una sola conversación: la tarea abierta o la charla. Las demás, en «Historial».
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [idCharla, setIdCharla] = useState<string | undefined>();
  const idGuardada = useRef<string | undefined>(undefined);
  const fijarCharla = (id: string | undefined) => { idGuardada.current = id; setIdCharla(id); };
  const [tareas, setTareas] = useState<Record<string, TareaLista>>({});
  const [charlas, setCharlas] = useState<ResumenCharla[]>([]);
  const [marcas, setMarcas] = useState<Record<string, Marca>>({});
  const [abierta, setAbierta] = useState<string | null>(null);
  const [verHistorial, setVerHistorial] = useState(false);
  useEffect(() => {
    tomarPedidoShady();
    const alPedir = () => { const p = tomarPedidoShady(); if (p) { setTexto(p); setEsCambio(true); setAbierta(null); setVerHistorial(false); } };
    window.addEventListener(EVENTO_SHADY_PEDIR, alPedir);
    return () => window.removeEventListener(EVENTO_SHADY_PEDIR, alPedir);
  }, []);
  const [pensando, setPensando] = useState(false);
  const planActual = usePlan();
  const esperaGpu = useEsperaTarjeta();
  const esperaActiva = useRef<AbortController | null>(null);
  /** Lo que la persona pidió recordar en Geeper. */
  const [notas, setNotas] = useState<string[]>([]);
  useEffect(() => { pedir<{ notas: string[] }>("/api/geepy/notas").then((r) => setNotas(r.notas), () => {}); }, []);
  useEffect(() => () => esperaActiva.current?.abort(), []);
  const [respondiendo, setRespondiendo] = useState(false);
  const cola = useColaCharla();
  const ocupado = (pensando && !respondiendo) || cola.enCola.length >= 10;
  /** Mientras responde no se cambia de charla: la respuesta caería en otra. */
  const ocupadaCharla = pensando || respondiendo;
  const [olvidados, setOlvidados] = useState(0);
  const [adjunto, setAdjunto] = useState<AdjuntoCharla | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const idTexto = useId();
  const enEstaPc = useEnEstaPc();
  /** Lo último que Geepy leyó de las cuentas de la persona: sólo se le vuelve a pasar a esa misma consulta. */
  const ultimaConsulta = useRef<string | undefined>(undefined);
  /** El video abierto: con él trabajan los pasos que lo necesitan. */
  const proyecto = /^\/proyectos\/([^/]+)/.exec(ruta)?.[1] ?? null;
  /** En Inicio no hay nada a lo que «esto» se pueda referir. */
  const contexto = ruta === "/" ? "" : `\n\n${contextoPagina(pagina, ruta)}`;
  /** Donde la tarea abierta dibuja su barra, siempre abajo del panel. */
  const [lugarBarra, setLugarBarra] = useState<HTMLElement | null>(null);
  const [permisos, setPermisos] = usePermisos();
  const tCambios = useTranslations("shady.cambios");
  const idioma = useLocale() === "en" ? "en" : "es";
  const gruposConversar = useGruposConversar();
  const final = useRef<HTMLDivElement>(null);

  const cargarHistorial = useCallback(async () => {
    await Promise.all([
      pedir<{ tareas: TareaLista[] }>("/api/shady/tareas").then((r) => setTareas(Object.fromEntries(r.tareas.map((t) => [t.id, t]))), () => undefined),
      pedir<{ charlas: ResumenCharla[]; marcas: Record<string, Marca> }>("/api/shady/charlas").then((r) => { setCharlas(r.charlas); setMarcas(r.marcas); }, () => undefined),
    ]);
  }, []);
  useEffect(() => {
    const cargar = () => void cargarHistorial();
    if (estado) cargar();
  }, [estado, cargarHistorial]);
  // Estable: DetalleTarea vuelve a mirar cada vez que cambia.
  const alCambiarTarea = useCallback(() => void cargarHistorial(), [cargarHistorial]);
  /** La tarea a la vista (si la borraron, vuelve la charla). */
  const tareaAbierta = abierta ? tareas[abierta] : undefined;

  const ops = estado ? opcionesShady(estado, nombreDe) : null;
  const gruposDe = (cambia: boolean) => !estado ? [] : cambia ? gruposCambio(estado, tCambios, nombreDe, idioma) : gruposConversar(estado);
  /** Sigue disponible: está en el menú de su modo, o la persona la agregó a mano para conversar. */
  const disponible = (v: string) => {
    const cambia = v.startsWith("hacer:"), id = v.slice(v.indexOf(":") + 1);
    if (!ops?.[cambia ? "hacer" : "hablar"].length) return false;
    return gruposDe(cambia).some(([, os]) => os.some((o) => o.id === id)) || (!cambia && /^(claude|chatgpt):/.test(id));
  };
  /** La elegida antes (si sigue disponible) o la primera que sirve para el modo. */
  function valorDelModo() {
    const elegida = eleccion && disponible(eleccion) ? eleccion : (ops?.hablar[0] ?? ops?.hacer[0])?.valor ?? "";
    return esCambio && !elegida.startsWith("hacer:") ? ops?.hacer[0]?.valor ?? elegida : elegida;
  }
  const valor = valorDelModo();
  const hace = valor.startsWith("hacer:");
  const modelo = valor.slice(valor.indexOf(":") + 1);
  const grupos = gruposDe(hace);
  const contextoIA = useContextoShady(modelo, hace, setFallo, setAdjunto);
  const { esperarModelo, espera } = useEsperaModelo(estado, hace ? modelo : "auto");

  useEffect(() => {
    // Se lee después de montar para que el HTML del servidor y el primer dibujo coincidan.
    const leer = () => {
      try {
        setEleccion(localStorage.getItem(CLAVE_MODELO));
        setAbierta(localStorage.getItem(CLAVE_TAREA));
        setCerebro(localStorage.getItem(`${CLAVE_MODELO}:hablar`));
      } catch { /* sin almacenamiento */ }
    };
    leer();
  }, []);
  useEffect(() => {
    if (visible) document.getElementById(idTexto)?.focus();
  }, [visible, idTexto]);
  useEffect(() => {
    final.current?.scrollIntoView({ block: "end" });
  }, [mensajes.length, pensando]);

  function elegir(v: string) {
    setEsCambio(false);
    if (v.startsWith("hablar:")) setCerebro(v);
    setEleccion(v);
    try {
      localStorage.setItem(CLAVE_MODELO, v);
      localStorage.setItem(`${CLAVE_MODELO}:${v.split(":")[0]}`, v);
    } catch { /* sin almacenamiento */ }
  }

  function abrirTarea(id: string | null) {
    setAbierta(id);
    setVerHistorial(false);
    try {
      if (id) localStorage.setItem(CLAVE_TAREA, id);
      else localStorage.removeItem(CLAVE_TAREA);
    } catch { /* sin almacenamiento */ }
  }

  async function abrirCharla(id: string) {
    setFallo(null);
    try {
      const c = await pedir<{ motor: string; mensajes: Mensaje[] }>(`/api/shady/charlas/${id}`);
      fijarCharla(id);
      contextoIA.limpiar();
      setMensajes(c.mensajes);
      setOlvidados(0);
      elegir(`hablar:${c.motor}`);
      abrirTarea(null);
    } catch (err) {
      setFallo(errorLegible(err instanceof Error ? err.message : String(err)));
    }
  }

  /** Conversar o hacer cambios, cada uno con el último modelo que se usó ahí. */
  function cambiarModo(modo: "charlar" | "cambiar") {
    const clave = modo === "cambiar" ? "hacer" : "hablar";
    let antes: string | null = null;
    try { antes = localStorage.getItem(`${CLAVE_MODELO}:${clave}`); } catch { /* sin almacenamiento */ }
    const nueva = antes && disponible(antes) ? antes : ops?.[clave][0]?.valor;
    if (nueva) elegir(nueva);
  }

  async function enviar() {
    const pedido = texto.trim();
    const conArchivo = !!adjunto;
    if (ocupado || contextoIA.bloqueado || (pedido.length < 3 && !conArchivo) || !valor) return;
    const completo = conArchivo ? mensajeConAdjunto(pedido, adjunto) : pedido;
    if (!hace) {
      const largo = mensajeLargo(completo);
      if (largo) return setFallo(largo);
    }
    setFallo(null);
    setEsCambio(false);
    if (hace && !(await esperarModelo())) return;
    setTexto("");
    if (hace) {
      setPensando(true);
      try {
        const conAdjunto = pedidoConArchivo(pedido, adjunto);
        const t = await postJson<TareaLista>("/api/shady/tareas", { modo: "cambiar", ...contextoIA.datos, repo: REPO, modelo, permisos, ...conAdjunto, pedido: `${conAdjunto.pedido}${contexto}` });
        contextoIA.limpiar();
        setAdjunto(null);
        setTareas((ts) => ({ ...ts, [t.id]: { ...t, pedido: pedido || t.pedido } }));
        abrirTarea(t.id);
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
    // Si se veía una tarea que no admite más pedidos (un PR, una integrada), se pasa a la charla.
    if (abierta) abrirTarea(null);
    const conManos = !conArchivo && !contextoIA.datos.imagenes?.length;
    const ejecutar = (historial: Mensaje[]) => responder(historial, nuevo, motor, contexto, conManos);
    if (respondiendo) {
      cola.agregar(pedido || adjunto?.nombre || completo, ejecutar);
      return;
    }
    await turno(() => ejecutar(mensajes));
  }

  // Claude o ChatGPT si hay sesión (entienden mejor un plan largo), salvo que la persona haya elegido otro.
  const paraEjecutar = [cerebro, "hablar:claude:sonnet", "hablar:chatgpt:auto", ops?.hablar.find((o) => o.valor.startsWith("hablar:chatgpt:"))?.valor, "hablar:auto"]
    .find((v): v is string => !!v && gruposDe(false).some(([, os]) => os.some((o) => `hablar:${o.id}` === v)));
  const nombreCerebro = nombreCorto(gruposDe(false).flatMap(([, os]) => os).find((o) => `hablar:${o.id}` === paraEjecutar)?.nombre ?? "");

  /** El plan que dejó una tarea, en una charla nueva: el modelo lo vuelve pasos de Geeper y la persona los aprueba. */
  function ejecutarPlan(plan: string) {
    if (ocupadaCharla || !paraEjecutar) return;
    charlaNueva();
    elegir(paraEjecutar);
    const pedido = t("ejecutaPlan");
    const nuevo: Mensaje = { rol: "persona", texto: `${pedido}\n\n${plan.slice(0, 10_000)}`, visible: pedido };
    void turno(() => responder([], nuevo, paraEjecutar.slice("hablar:".length), "", false));
  }

  /** Un turno hablado con Geepy: el «sí» o el «no» a un plan, o un pedido nuevo. Devuelve lo que se lee en voz alta. */
  async function decirPorVoz(dicho: string): Promise<string | null> {
    if (ocupadaCharla || !valor.startsWith("hablar:")) return null;
    const nuevo: Mensaje = { rol: "persona", texto: dicho };
    const antes = planPropuesto();
    const preguntado = antes && mensajes.findLast((m) => m.plan)?.plan === antes.id;
    const decision = preguntado ? respuestaHablada(dicho) : null;
    if (preguntado && !decision && respuestaDudosa(dicho)) return t("geepyRepite");
    if (antes && decision) {
      if (decision === "no") cancelarPlan(antes.id);
      const texto = t(decision === "no" ? "geepyCancelado" : aprobarHablando(antes.id, proyecto) ? "geepyEmpece" : "geepyEnPantalla");
      return await turno(() => cerrarTurno([...mensajes, nuevo, { rol: "ia", texto }], modelo)) ?? null;
    }
    setFallo(null);
    if (abierta) abrirTarea(null);
    const respuesta = await turno(() => responder(mensajes, nuevo, modelo, `${contexto}\n\n${guiaGeepy({ conectores: enEstaPc && !!estado?.claude })}`, true));
    const plan = planPropuesto();
    return respuesta && plan && plan.id !== antes?.id ? `${respuesta} ${plan.pasos.map((p) => p.resumen).join(". ")}. ${t("geepyPregunta")}` : respuesta ?? null;
  }

  /** Lo que devuelve `ejecutar`, o undefined si falló (el error ya se mostró). */
  async function turno(ejecutar: () => Promise<string | null>): Promise<string | null | undefined> {
    setRespondiendo(true);
    try {
      return await ejecutar();
    } catch (err) {
      const pendientes = cola.cancelar();
      const cancelado = err instanceof DOMException && err.name === "AbortError";
      if (pendientes.length) setTexto(actual => [...pendientes, actual].filter(Boolean).join("\n"));
      if (!cancelado) setFallo(errorLegible(err instanceof Error ? err.message : String(err)));
    } finally {
      setRespondiendo(false);
      setPensando(false);
    }
  }

  /** «No era eso»: el último pedido, ahora con el modelo. */
  function preguntarAlModelo() {
    const nuevo = mensajes.at(-2);
    if (ocupadaCharla || !nuevo || hace) return;
    void turno(() => responder(mensajes.slice(0, -2), nuevo, modelo, contexto, false));
  }

  /** Guarda la respuesta y sigue con lo que quedó en cola. */
  async function cerrarTurno(todos: Mensaje[], motor: string): Promise<string | null> {
    setMensajes(todos);
    await guardar(todos, motor);
    const siguiente = cola.siguiente();
    const ultimo = todos.at(-1)!;
    return siguiente ? siguiente.ejecutar(todos) : ultimo.visible ?? ultimo.texto;
  }

  /** Qué decir de las imágenes pedidas: las del plan de esta charla o, si no hay, las últimas. */
  async function comoVanImagenes(mensajes: Mensaje[]): Promise<string> {
    const plan = mensajes.findLast(m => m.plan)?.plan;
    const paso = planActual && planActual.id === plan ? planActual.pasos.findLast(p => p.mano === "imagen.crear") : undefined;
    const id = paso?.resultado?.trabajo;
    const pedido = t(id ? "esteImagenes" : "ultimoImagenes");
    if (paso && !id) return t("imagenesSinRegistro");
    const estado = await pedir<EstadoImagenes>("/api/estudio?herramienta=tablero&estadoImagenes=" + encodeURIComponent(id ?? "")).catch(() => null);
    if (!estado) return t("errorConsulta");
    if (estado.estado === "hecho" && estado.cantidad) return t("imagenesListas", { pedido, n: estado.cantidad });
    if (estado.estado === "corriendo") return t("imagenesAvance", { pedido, porcentaje: Math.round(estado.progreso * 100) });
    if (estado.estado === "pendiente") return t("imagenesCola", { pedido });
    if (estado.estado === "pausado") return t("imagenesPausa", { pedido });
    return t("imagenesSinRegistro");
  }

  async function responder(mensajes: Mensaje[], nuevo: Mensaje, motor: string, contexto: string, sinIa: boolean): Promise<string | null> {
    const inicio = ahora();
    setPensando(true);
    if (sinIa) {
      setMensajes([...mensajes, nuevo]);
      const nota = notaDe(nuevo.texto);
      if (nota) {
        const r = await postJson<{ notas: string[] }>("/api/geepy/notas", { accion: "anotar", nota });
        setNotas(r.notas);
        return cerrarTurno([...mensajes, nuevo, { rol: "ia", texto: t("anotado") }], motor);
      }
      if (consultaImagenes(nuevo.texto, mensajes.slice(-2).map(m => m.texto).join(" "))) {
        return cerrarTurno([...mensajes, nuevo, { rol: "ia", texto: await comoVanImagenes(mensajes), sinIa: true }], motor);
      }
      const { pasos } = await postJson<{ pasos: Paso[] }>("/api/asistente/manos", { accion: "entender", texto: nuevo.texto.slice(0, 4000), proyecto }).catch(() => ({ pasos: [] as Paso[] }));
      if (pasos.length === 1 && pasos[0]!.mano === "shady.pedir" && ops?.hacer.length) {
        setMensajes(mensajes);
        setTexto(nuevo.texto);
        cambiarModo("cambiar");
        setEsCambio(true);
        return null;
      }
      if (pasos.length) return cerrarTurno([...mensajes, nuevo, { rol: "ia", texto: t("planIntro"), plan: proponerPlan(pasos, proyecto), sinIa: true }], motor);
    }
    // Como en la charla de ShadyAI: si ya casi no cabe, primero resume lo anterior (en vez de olvidarlo).
    const previos = tocaResumir([...mensajes, nuevo]) ? await conResumen(motor, mensajes) : mensajes;
    const charla = desdeUltimoResumen([...previos, nuevo]);
    setMensajes([...previos, nuevo]);
    const { guia } = await postJson<{ guia: string }>("/api/asistente/manos", { accion: "guia", texto: nuevo.texto, proyecto }).catch(() => ({ guia: "" }));
    const paraEnviar = recortarCharla(charla.map(({ rol, texto }, i, xs) => ({ rol, texto: i === xs.length - 1 ? `${texto}${contexto}\n\n${guia}`.trim() : texto })), TOPE_CHARLA + guia.length);
    setOlvidados(paraEnviar.olvidados);
    const control = new AbortController();
    esperaActiva.current = control;
    const r = await esperaGpu.atender(motor, control.signal, (motor) => pedir<{ texto: string; motor: string }>("/api/shady/charla", {
      method: "POST", headers: { "content-type": "application/json" }, signal: control.signal,
      body: JSON.stringify({ modo: "charlar", motor, evitar: modelosApagados(), mensajes: paraEnviar.mensajes, ...(!hace && motor === modelo ? contextoIA.datos : {}) }),
    })).catch(error => {
      if (control.signal.aborted) {
        setMensajes(mensajes);
        setTexto(actual => [nuevo.visible ?? nuevo.texto, actual].filter(Boolean).join("\n"));
      }
      throw error;
    }).finally(() => {
      esperaActiva.current = null;
    });
    const leida = await postJson<{ texto: string; pasos: Paso[] }>("/api/asistente/manos", { accion: "leer", texto: r.texto }).catch(() => ({ texto: r.texto, pasos: [] as Paso[] }));
    const { texto, consulta } = separarConsulta(leida.texto);
    if (consulta && enEstaPc) return consultarCuentas([...previos, nuevo, { rol: "ia", texto: texto || t("geepyMiro"), motor: r.motor }], consulta, motor);
    return cerrarTurno([...previos, nuevo, {
      rol: "ia", texto: texto || t("planIntro"), motor: r.motor, segundos: Math.round((ahora() - inicio) / 1000),
      ...(leida.pasos.length ? { plan: proponerPlan(leida.pasos, proyecto) } : {}),
    }], motor);
  }

  /**
   * Mira en el correo, el calendario o los archivos de la persona (sólo lectura, con su Claude). Lo que encuentra va en
   * `visible`: la persona lo ve y lo oye, pero no viaja con la charla al modelo elegido, que puede ser de otra empresa.
   */
  async function consultarCuentas(todos: Mensaje[], consulta: string, motor: string): Promise<string | null> {
    setMensajes(todos);
    const control = new AbortController();
    esperaActiva.current = control;
    const { texto } = await pedir<{ texto: string }>("/api/geepy/conectores", {
      method: "POST", headers: { "content-type": "application/json" }, signal: control.signal,
      body: JSON.stringify({ consulta, antes: ultimaConsulta.current }),
    }).finally(() => { esperaActiva.current = null; });
    ultimaConsulta.current = `${consulta}\n${texto}`.slice(0, 4000);
    return cerrarTurno([...todos, { rol: "ia", texto: t("geepyPrivado"), visible: texto, motor: "claude:haiku" }], motor);
  }

  /** La deja en el historial, el mismo de la página de ShadyAI (la primera vez la crea). */
  async function guardar(mensajes: Mensaje[], motor: string) {
    const c = await postJson<{ id: string }>("/api/shady/charlas", { ...(idGuardada.current ? { id: idGuardada.current } : {}), motor, mensajes }).catch(() => null);
    if (c) fijarCharla(c.id);
  }

  /** Pide el resumen de lo conversado; devuelve la marca que lo guarda en la charla. */
  async function resumir(motor: string, base: Mensaje[]): Promise<Mensaje> {
    const r = await postJson<{ texto: string }>("/api/shady/charla", { modo: "charlar", evitar: modelosApagados(), motor, mensajes: [{ rol: "persona", texto: pedidoResumen(base) }] });
    return mensajeResumen(r.texto);
  }

  /** La charla con su resumen al final; si no se pudo resumir, sigue igual y se recorta. */
  async function conResumen(motor: string, base: Mensaje[]): Promise<Mensaje[]> {
    try {
      const todos = [...base, await resumir(motor, base)];
      setMensajes(todos);
      return todos;
    } catch {
      return base;
    }
  }

  /** El medidor: resume ahora. */
  async function resumirAhora() {
    if (pensando || !valor.startsWith("hablar:")) return;
    setPensando(true);
    setFallo(null);
    try {
      const resumen = await resumir(valor.slice("hablar:".length), mensajes);
      const todos = [...mensajes, resumen];
      setMensajes(todos);
      setOlvidados(0);
      await guardar(todos, modelo);
    } catch (err) {
      setFallo(errorLegible(err instanceof Error ? err.message : String(err)));
    } finally {
      setPensando(false);
    }
  }

  /** Empieza otra; la de antes queda en el historial. */
  function charlaNueva() {
    abrirTarea(null);
    if (ocupadaCharla) return;
    contextoIA.limpiar();
    fijarCharla(undefined);
    setMensajes([]);
    setOlvidados(0);
    setFallo(null);
  }

  const nombreMotor = (m?: string) => (m ? (m in NOMBRE_MOTOR ? nombreDe(m as MotorCharla) : estado?.modelos?.find((x) => x.id === m)?.nombre ?? m) : "");
  const sinRepo = estado && !estado.repos.includes(REPO);

  function charla() {
    return mensajes.map((m, i) => m.resumen
      ? <p key={i} className="text-center text-xs text-tenue" title={m.texto}>{tCharla("resumidaAqui")}</p>
      : (
        <div key={i} className={m.rol === "persona" ? "flex justify-end" : ""}>
          <div className={`max-w-[92%] rounded-lg px-3 py-2 text-sm ${m.rol === "persona" ? "bg-sky-800 text-white" : "bg-white/5"}`}>
            {m.rol === "ia" && <p className="mb-1 text-xs text-tenue">{nombreMotor(m.motor)}</p>}
            {m.rol === "ia" ? <div className="wrap-break-word"><RespuestaIa texto={m.visible ?? m.texto} segundos={m.segundos} /></div> : <p className="wrap-break-word"><MensajePersona m={m} /></p>}
            {m.plan && <TarjetaPlan id={m.plan} proyectoAbierto={proyecto} />}
            {m.sinIa && i === mensajes.length - 1 && !ocupadaCharla && !hace && (
              <button type="button" className="mt-2 block text-xs text-enlace" onClick={preguntarAlModelo}>{t("noEraEso")}</button>
            )}
          </div>
        </div>
      ));
  }

  /** «Historial» y «Conversación nueva», en la fila de las pestañas del panel. */
  function botones() {
    return (
      <>
        <button type="button" className="pastilla-sutil" aria-expanded={verHistorial} aria-label={t(verHistorial ? "volver" : "historial")}
          onClick={() => { if (!verHistorial) void cargarHistorial(); setVerHistorial(!verHistorial); }}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {verHistorial ? <path d="M10 3 5 8l5 5" /> : <path d="M2.5 8A5.5 5.5 0 1 0 4 4.2L2.5 5.7M2.5 2.5v3.2h3.2M8 5v3l2 1.5" />}
          </svg>
          <span className="max-[380px]:hidden">{t(verHistorial ? "volver" : "historial")}</span>
        </button>
        <BotonNueva etiqueta={tHist("nueva")} alPulsar={charlaNueva} />
      </>
    );
  }

  /** Las ideas quedan en la barra, para cambiarlas o enviarlas. */
  function bienvenida() {
    return (
      <Bienvenida titulo={t(hace ? "introCambiar" : "intro")} nota={t(hace ? "introCambiarNota" : "introNota")}
        ideas={hace ? [] : t.raw(proyecto ? "ideasVideo" : "ideas") as string[]}
        alElegir={(x) => { setTexto(x); document.getElementById(idTexto)?.focus(); }} />
    );
  }

  function conversacion() {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3" aria-live="polite">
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
        {tareaAbierta ? (
          <DetalleTarea key={tareaAbierta.id} estadoMotor={estado} id={tareaAbierta.id} lugarBarra={lugarBarra}
            ejecutar={paraEjecutar ? { con: nombreCerebro, disabled: ocupadaCharla, hacer: ejecutarPlan } : undefined} alCambiar={alCambiarTarea}
            alContinuar={(nueva) => { setTareas((previas) => ({ ...previas, [nueva.id]: nueva })); abrirTarea(nueva.id); }} />
        ) : (
          <>
            {estado && !mensajes.length && bienvenida()}
            {charla()}
            {esperaGpu.aviso && <EsperaTarjeta espera={esperaGpu} nube={!!estado?.nube && !contextoIA.datos.imagenes?.length} cancelar={() => esperaActiva.current?.abort()} />}
            {pensando && !esperaGpu.aviso && <EsperandoRespuesta local={esMotorLocal(modelo, !!estado?.nube)} />}
            <AvisoOlvido olvidados={olvidados} nueva={charlaNueva} />
            {fallo && <Aviso tipo="error">{fallo}</Aviso>}
            <div ref={final} />
          </>
        )}
      </div>
    );
  }

  /** A la izquierda de la barra: adjuntar, hablar o cambiar Geeper, y los permisos o cuánto queda de la charla. */
  function izquierdaBarra() {
    return (
      <>
        <AdjuntarArchivo redondo adjunto={adjunto} cambiar={setAdjunto} fallo={setFallo} />
        {!!ops?.hacer.length && !!ops.hablar.length && (
          <select className="pastilla" aria-label={t("modo")} title={t(hace ? "modoCambiar" : "modoHacer")} disabled={ocupadaCharla}
            value={hace ? "cambiar" : "charlar"} onChange={(e) => cambiarModo(e.target.value as "charlar" | "cambiar")}>
            <option value="charlar">{t("enGeeper")}</option>
            <option value="cambiar">{t("cambiarGeeper")}</option>
          </select>
        )}
        {hace ? <span className={SOLO_ICONO}><MenuPermisos valor={permisos} cambiar={setPermisos} /></span>
          : mensajes.length > 0 && <MedidorContexto uso={usoContexto(mensajes)} disabled={pensando || desdeUltimoResumen(mensajes).length < MINIMO_PARA_RESUMIR} resumir={() => void resumirAhora()} />}
      </>
    );
  }

  /** La barra de siempre de ShadyAI. Con una tarea abierta, DetalleTarea pone la suya en `lugarBarra` y ésta se esconde. */
  function barra(estado: Estado) {
    const motorMejora = hace ? "auto" : modelo;
    return (
      <>
        <div className="space-y-2 px-3 pt-2 empty:hidden">
          {hace && sinRepo && <Aviso tipo="alerta">{t("sinRepo")}</Aviso>}
          {!ops?.hacer.length && <p className="text-xs text-tenue">{t("sinMotor")}</p>}
          {espera}
        </div>
        {notas.length > 0 && !hace && <RecuerdoAsistente nombre="Geeper" notas={notas}
          olvidar={(nota) => void postJson<{ notas: string[] }>("/api/geepy/notas", { accion: "olvidar", nota }).then((r) => setNotas(r.notas), (e: unknown) => setFallo(e instanceof Error ? e.message : String(e)))} />}
        <Compositor
          enPanel
          contextoIA={contextoIA}
          id={idTexto}
          etiqueta={t("etiqueta")}
          texto={texto}
          cambiar={setTexto}
          enviar={() => void enviar()}
          puedeEnviar={(texto.trim().length >= 3 || !!adjunto) && !!valor && !(hace && sinRepo)}
          ocupado={ocupado}
          enCola={cola.enCola}
          local
          voz={!hace && !!valor && <ConversarPorVoz nombre="Geepy" disabled={ocupadaCharla} decir={decirPorVoz} parar={() => { esperaActiva.current?.abort(); pararPlan(); }} />}
          placeholder={hace ? t("placeholderHacer") : t("placeholderHablar")}
          nota={hace && esCambio ? t("notaCambio") : <EtiquetaRed motor={modelo} conectados={estado} />}
          fallo={setFallo}
          mejorar={async (b) => (await postJson<{ texto: string }>("/api/shady/charla", { modo: "charlar", evitar: modelosApagados(), motor: motorMejora, mensajes: [{ rol: "persona", texto: pedidoMejora(b, hace ? "cambiar" : "charlar", hace ? REPO : undefined) }] })).texto}
          izquierda={izquierdaBarra()}
          derecha={
            // Al cambiar Geeper hay un control más: el esfuerzo se ve sólo al abrir el menú.
            <span className={hace ? "[&_.pastilla>.text-tenue]:hidden" : undefined}><MenuModelo etiqueta={t("modelo")} valor={modelo} cambiar={(id) => elegir(`${hace ? "hacer" : "hablar"}:${id}`)} ajustes={contextoIA.ajustes} repo={hace} grupos={grupos} /></span>
          }
        />
      </>
    );
  }

  /** Las charlas de un proyecto usan sus instrucciones y archivos: ésas se siguen en la página de ShadyAI. */
  function historial() {
    return (
      <>
        <ListaHistorial ocupada={ocupadaCharla} actual={tareaAbierta?.id ?? idCharla} abrirTarea={abrirTarea} abrirCharla={(id) => void abrirCharla(id)}
          lista={elementosHistorial(charlas.filter((c) => !c.proyecto), Object.values(tareas).map((x) => ({ ...x, pedido: pedidoVisible(x) })), marcas, tHist("sinNombre"))} />
        {fallo && <div className="px-3 pb-2"><Aviso tipo="error">{fallo}</Aviso></div>}
      </>
    );
  }

  return (
    <>
      {visible && lugarBotones && createPortal(botones(), lugarBotones)}
      {tareaAbierta && !verHistorial && <h2 className="shrink-0 truncate border-b border-borde px-4 py-2 text-xs text-tenue">{marcas[tareaAbierta.id]?.titulo ?? pedidoVisible(tareaAbierta)}</h2>}
      {verHistorial && historial()}
      {/* Escondida y no quitada: lo escrito y lo que está en cola siguen ahí al volver. */}
      <div hidden={verHistorial} className="flex min-h-0 flex-1 flex-col [[hidden]]:hidden">{conversacion()}</div>
      <div hidden={verHistorial} className="shrink-0 border-t border-borde [[hidden]]:hidden">
        <div ref={setLugarBarra} className="peer" />
        {estado && <div className="hidden peer-empty:block">{barra(estado)}</div>}
      </div>
    </>
  );
}

/** Las tareas y charlas de antes, por fecha. */
function ListaHistorial({ lista, actual, ocupada, abrirTarea, abrirCharla }: {
  lista: ReturnType<typeof elementosHistorial>; actual?: string; ocupada: boolean; abrirTarea: (id: string) => void; abrirCharla: (id: string) => void;
}) {
  const tHist = useTranslations("shady.historial");
  if (!lista.length) return <p className="p-4 text-sm text-tenue">{tHist("vacio")}</p>;
  return (
    <ul className="min-h-0 flex-1 overflow-y-auto p-2">
      {lista.map((e, i) => {
        const grupo = grupoFecha(e.cuando);
        return (
          <li key={`${e.tipo}:${e.id}`}>
            {(i === 0 || grupoFecha(lista[i - 1]!.cuando) !== grupo) && <p className="px-2.5 pb-1 pt-3 text-xs font-medium text-tenue">{tHist(grupo)}</p>}
            <button type="button" className={FILA} disabled={e.tipo === "charla" && ocupada} aria-current={e.id === actual}
              onClick={() => (e.tipo === "tarea" ? abrirTarea(e.id) : abrirCharla(e.id))}>
              {e.estado && <span className={`size-1.5 shrink-0 rounded-full ${PUNTO[e.estado]}`} aria-hidden="true" />}
              <span className="min-w-0 flex-1 truncate">{e.titulo}</span>
              {e.estado && <span className="shrink-0 text-xs text-tenue">{e.estado === "integrada" ? e.repo : tHist(`estado.${e.estado}`)}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** El reloj, fuera del componente (la regla de pureza de React no deja llamar a Date.now dentro). */
const ahora = () => Date.now();
