"use client";
/**
 * El asistente de Geeper como chat: un panel a la derecha que muestra u oculta el botón «Asistente» del
 * encabezado, en todas las páginas. Recomienda y
 * ejecuta las mismas acciones que los botones (las que cada página registra en el buscador Ctrl+K, las
 * secciones y las recomendaciones del proyecto abierto). Entiende sin IA; la IA local sólo cuando la
 * persona pulsa «Preguntarle a la IA» (src/lib/chat-asistente.ts).
 */
import { SelectorModelo } from "@/components/selector-modelo";
import { Compositor } from "@/components/shady";
import { Bienvenida, BotonNueva, ShadyFlotante } from "@/components/shady-flotante";
import { mostrarLugar } from "@/components/ventanas";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { buscarAcciones, intencion, type AccionChat } from "@/lib/chat-asistente";
import { destinoActual } from "@/lib/destinos";
import { useNavegacion, useTextoDestino } from "@/i18n/destinos";
import type { Paso } from "@/lib/manos";
import type { Recomendacion } from "@/lib/recomendaciones";
import { pedir, postJson } from "./comun";
import { Habilidades } from "./habilidades-asistente";
import { useAccionesRegistradas, type AccionPaleta } from "./paleta";
import { lugarBotonesApp, lugarChat, usePanelApp } from "./panel-app";
import { proponerPlan, TarjetaPlan, useAvancePlan, usePlan } from "./plan-asistente";
import { usePasoNegocio } from "./use-paso-negocio";
import { EVENTO_ASISTENTE, EVENTO_ASISTENTE_ESTADO } from "./cabecera";

interface Mensaje {
  id: number;
  /** De qué visita a una página es (la conversación sigue al navegar; lo de antes queda arriba, sin botones). */
  visita?: number;
  de: "persona" | "asistente";
  texto: string;
  /** Ids de acciones (del buscador o «rec:<id>» de las recomendaciones) que se ofrecen como botones. */
  acciones?: string[];
  /** Frases de ejemplo para tocar en vez de escribir. */
  sugerencias?: string[];
  enlaces?: { texto: string; href: string }[];
  /** Lo que la persona escribió, para ofrecer «Preguntarle a la IA». */
  ofrecerIa?: string;
  /** Plan de pasos que el asistente hace por la persona (plan-asistente.tsx), por su id. */
  plan?: string;
  /** Versión a la que vuelve «Deshacer». */
  deshacer?: { proyecto: string; version: number };
  error?: boolean;
}

interface InformeAsistente {
  proyecto: { id: string; nombre: string; version: number };
  recomendaciones: Recomendacion[];
}

let siguienteId = 1;
let siguienteVisita = 1;
const mensaje = (m: Omit<Mensaje, "id">): Mensaje => ({ ...m, id: siguienteId++ });

/** Lleva a una parte de la página y la marca un momento (como «Ir ahí» del panel). */
function irA(destino: string) {
  // Si está dentro de una ventana cerrada (los pasos del editor), primero se abre.
  return mostrarLugar(destino, (el) => {
    el.classList.add("ring-2", "ring-sky-400", "rounded-lg");
    setTimeout(() => el.classList.remove("ring-2", "ring-sky-400", "rounded-lg"), 2500);
  });
}

const CLAVE_PESTANA = "geeper:asistente:pestana";
type Pestana = "asistente" | "shady";

const CLAVE_ABIERTO = "geeper:asistente:abierto";

export function ChatAsistente() {
  const ruta = usePathname();
  const t = useTranslations("asistente");
  const textoDestino = useTextoDestino();
  const [abierto, setAbiertoEstado] = useState(false);
  /** Sube con «Empezar de nuevo»: la conversación se rehace desde cero (también al cambiar de página). */
  const [reinicio, setReinicio] = useState(0);
  /** Toda la conversación, también la de páginas anteriores (vive aquí para no perderse al navegar). */
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const idPanel = useId();
  /** Pestaña elegida: el asistente de siempre o ShadyAI. ShadyAI se monta la primera vez que se abre y sigue viva. */
  const [pestana, setPestana] = useState<Pestana>("asistente");
  const [shadyVisto, setShadyVisto] = useState(false);

  const setAbierto = (a: boolean) => {
    setAbiertoEstado(a);
    try { localStorage.setItem(CLAVE_ABIERTO, a ? "1" : "0"); } catch { /* sin almacenamiento */ }
  };

  /** La app abierta con asistente: su conversación va en la pestaña ShadyAI, que se abre sola. */
  const { app } = usePanelApp();
  const [enApp, setEnApp] = useState(true);

  useEffect(() => {
    // Se lee después de montar para que el HTML del servidor y el primer dibujo coincidan. Al salir de una app,
    // el panel vuelve a como la persona lo tenía.
    const leer = () => {
      let shady = !!app;
      let abrir = !!app;
      try {
        shady ||= localStorage.getItem(CLAVE_PESTANA) === "shady";
        abrir ||= localStorage.getItem(CLAVE_ABIERTO) === "1";
      } catch { /* sin almacenamiento */ }
      setPestana(shady ? "shady" : "asistente");
      if (shady) setShadyVisto(true);
      setAbiertoEstado(abrir);
      setEnApp(true);
    };
    leer();
  }, [app]);

  // El botón «Asistente» del encabezado (cabecera.tsx) muestra u oculta el panel.
  useEffect(() => {
    const alternar = () => setAbiertoEstado((a) => {
      try { localStorage.setItem(CLAVE_ABIERTO, a ? "0" : "1"); } catch { /* sin almacenamiento */ }
      return !a;
    });
    window.addEventListener(EVENTO_ASISTENTE, alternar);
    return () => window.removeEventListener(EVENTO_ASISTENTE, alternar);
  }, []);

  // El encabezado marca su botón; el contenido de la página deja sitio al panel (globals.css).
  useEffect(() => {
    document.documentElement.toggleAttribute("data-asistente", abierto);
    window.dispatchEvent(new CustomEvent(EVENTO_ASISTENTE_ESTADO, { detail: abierto }));
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !(e.target as HTMLElement | null)?.closest?.("[role=dialog]:not(.asistente-lateral)")) setAbierto(false); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierto]);

  // Hablar con Geepy: Ctrl+Alt+H en la página, o la dirección con ?geepy (el atajo de Islote, desde cualquier programa).
  // Por la dirección sólo se deja el botón listo: ningún enlace enciende el micrófono sin que la persona lo pulse.
  useEffect(() => {
    let reloj: ReturnType<typeof setInterval> | undefined;
    const ir = (hacer: (boton: HTMLElement) => void) => {
      setAbiertoEstado(true);
      setPestana("shady");
      setShadyVisto(true);
      clearInterval(reloj);
      const limite = Date.now() + 15_000;
      reloj = setInterval(() => {
        const boton = [...document.querySelectorAll<HTMLButtonElement>("[data-geepy]")].find((b) => b.checkVisibility() && !b.disabled);
        if (boton) hacer(boton);
        if (boton || Date.now() > limite) clearInterval(reloj);
      }, 150);
    };
    const tecla = (e: KeyboardEvent) => {
      if (!e.ctrlKey || !e.altKey || e.code !== "KeyH" || e.repeat) return;
      e.preventDefault();
      ir((b) => b.click());
    };
    window.addEventListener("keydown", tecla);
    if (new URLSearchParams(window.location.search).has("geepy")) void Promise.resolve().then(() => ir((b) => b.focus({ focusVisible: true } as FocusOptions)));
    return () => { clearInterval(reloj); window.removeEventListener("keydown", tecla); };
  }, []);

  const cambiarPestana = (p: Pestana) => {
    setPestana(p);
    if (p === "shady") setShadyVisto(true);
    try { localStorage.setItem(CLAVE_PESTANA, p); } catch { /* sin almacenamiento */ }
  };
  // Los pasos que el asistente hace por la persona siguen aunque cambie de página; pasarle algo a ShadyAI abre su pestaña.
  useAvancePlan(() => { setAbierto(true); cambiarPestana("shady"); });
  const proyectoId = /^\/proyectos\/([^/]+)/.exec(ruta)?.[1] ?? null;
  const actual = destinoActual(ruta);
  const pagina = proyectoId ? t("editor") : actual ? textoDestino(actual).titulo : "Geeper";
  const conApp = !!app && enApp;
  const idPestanas = useId();
  const [lugarBotones, setLugarBotones] = useState<HTMLElement | null>(null);

  return (
    // Cerrado queda montado (oculto): la conversación sigue al volver a abrirlo.
    <aside id={idPanel} aria-label={t("panel")} hidden={!abierto} className="asistente-lateral [[hidden]]:hidden">
      <div className="asistente-barra" aria-hidden="true" />
      <div className="flex items-center gap-2 border-b border-borde px-3 py-2">
        <div className="segmentado" role="tablist" aria-label={t("conQuien")}>
          {(["asistente", "shady"] as const).map((p) => (
            <button key={p} type="button" role="tab" id={`${idPestanas}-${p}`} aria-controls={`${idPestanas}-${p}-panel`} aria-selected={pestana === p}
              className="segmento py-0.5 text-sm" onClick={() => cambiarPestana(p)}
              onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const otra = p === "asistente" ? "shady" : "asistente"; cambiarPestana(otra); document.getElementById(`${idPestanas}-${otra}`)?.focus(); } }}
              tabIndex={pestana === p ? 0 : -1}>
              {p === "asistente" ? t("pestana") : "ShadyAI"}
            </button>
          ))}
        </div>
        {/* Los botones de la pestaña a la vista (createPortal). */}
        <div ref={setLugarBotones} className="ml-auto flex items-center gap-1" />
        <div ref={lugarBotonesApp} hidden={!conApp || pestana !== "shady"} className="flex items-center gap-1 [[hidden]]:hidden" />
        <button type="button" className="grid size-8 place-items-center rounded-full text-tenue hover:bg-white/[.08] hover:text-white" onClick={() => setAbierto(false)}
          aria-label={t("cerrar")} title={t("cerrar")}>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current" strokeWidth={2.2} strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <div role="tabpanel" id={`${idPestanas}-asistente-panel`} aria-labelledby={`${idPestanas}-asistente`} hidden={pestana !== "asistente"} className="flex min-h-0 flex-1 flex-col [[hidden]]:hidden">
        <Conversacion key={`${ruta}:${reinicio}`} ruta={ruta} abierto={abierto && pestana === "asistente"} mensajes={mensajes} setMensajes={setMensajes} lugarBotones={lugarBotones}
          reiniciar={() => { setMensajes([]); setReinicio((n) => n + 1); }} />
      </div>
      {shadyVisto && (
        <div role="tabpanel" id={`${idPestanas}-shady-panel`} aria-labelledby={`${idPestanas}-shady`} hidden={pestana !== "shady"} className="flex min-h-0 flex-1 flex-col [[hidden]]:hidden">
          {app && (
            <div className="shrink-0 border-b border-borde px-3 py-2">
              <div className="segmentado w-full" role="group" aria-label={t("dondeHacer")}>
                {[true, false].map((en) => (
                  <button key={String(en)} type="button" aria-pressed={enApp === en} className="segmento min-w-0 flex-1 truncate py-0.5 text-sm" onClick={() => setEnApp(en)}>
                    {t("enDonde", { nombre: en ? app : "Geeper" })}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div ref={lugarChat} hidden={!conApp} className="flex min-h-0 flex-1 flex-col [[hidden]]:hidden" />
          <div hidden={conApp} className="flex min-h-0 flex-1 flex-col [[hidden]]:hidden">
            <ShadyFlotante ruta={ruta} pagina={pagina} visible={abierto && pestana === "shady" && !conApp} lugarBotones={lugarBotones} />
          </div>
        </div>
      )}
    </aside>
  );
}

/**
 * La conversación en la página actual. Al navegar se monta otra (con su saludo y las acciones de esa
 * página); lo dicho antes sigue arriba, sólo como texto: sus botones eran de la otra página.
 */
function Conversacion({ ruta, abierto, reiniciar, mensajes: todos, setMensajes, lugarBotones }: {
  lugarBotones: HTMLElement | null;
  ruta: string;
  abierto: boolean;
  reiniciar: () => void;
  mensajes: Mensaje[];
  setMensajes: React.Dispatch<React.SetStateAction<Mensaje[]>>;
}) {
  const router = useRouter();
  const t = useTranslations("asistente");
  const destinos = useNavegacion();
  const fr = useFraseServidor();
  const textoDestino = useTextoDestino();
  const SUGERENCIAS_INICIO = t.raw("sugerenciasInicio") as string[];
  const SUGERENCIAS_PROYECTO = t.raw("sugerenciasProyecto") as string[];
  const registradas = useAccionesRegistradas();
  const planVivo = usePlan();
  const pendiente = usePasoNegocio();
  const [visita] = useState(() => siguienteVisita++);
  const mensajes = useMemo(() => todos.filter((m) => m.visita === visita), [todos, visita]);
  const antes = useMemo(() => todos.filter((m) => m.visita !== visita).slice(-10), [todos, visita]);
  /** Mientras se hace algo, los botones esperan (para no aplicarlo dos veces). */
  const [haciendo, setHaciendo] = useState(false);
  const [texto, setTexto] = useState("");
  const [habilidades, setHabilidades] = useState(false);
  const [pensando, setPensando] = useState(false);
  const [informe, setInforme] = useState<InformeAsistente | null>(null);
  const final = useRef<HTMLDivElement>(null);
  const idTexto = useId();

  const proyectoId = /^\/proyectos\/([^/]+)/.exec(ruta)?.[1] ?? null;
  const actual = destinoActual(ruta);
  const pagina = proyectoId
    ? informe?.proyecto.id === proyectoId ? t("editorDe", { nombre: informe.proyecto.nombre }) : t("editor")
    : actual ? textoDestino(actual).titulo : "Geeper";
  const recs = useMemo(() => (informe && informe.proyecto.id === proyectoId ? informe.recomendaciones : []), [informe, proyectoId]);

  // Todo lo que se puede hacer desde aquí: lo de la página, las secciones y las recomendaciones.
  const todas = useMemo<AccionPaleta[]>(() => [
    ...registradas,
    ...destinos.filter(d => d.ruta !== ruta).map(d => ({
      ...d, titulo: t("irA", { seccion: d.titulo }), palabras: `${d.titulo} ${d.palabras}`, hacer: () => router.push(d.ruta),
    })),
  ], [registradas, ruta, router, destinos, t]);
  const porId = useMemo(() => new Map(todas.map((a) => [a.id, a])), [todas]);
  const recPorId = useMemo(() => new Map(recs.map((r) => [`rec:${r.id}`, r])), [recs]);
  const paraBuscar = useMemo<AccionChat[]>(() => [
    ...recs.map((r) => ({ id: `rec:${r.id}`, titulo: fr(r.titulo), grupo: t("recomendado"), palabras: fr(r.porque) })),
    ...todas.map(({ id, titulo, grupo, palabras, detalle }) => ({ id, titulo, grupo, palabras, detalle })),
  ], [recs, todas, t, fr]);

  const decir = (m: Omit<Mensaje, "id">) => setMensajes((xs) => [...xs, mensaje({ ...m, visita })]);
  /** Corre `fn` con los botones desactivados (un clic, una vez). */
  const conEspera = async (fn: () => Promise<unknown>) => {
    if (haciendo) return;
    setHaciendo(true);
    try {
      await fn();
    } finally {
      setHaciendo(false);
    }
  };

  async function cargarInforme(): Promise<InformeAsistente | null> {
    if (!proyectoId) return null;
    try {
      const r = await pedir<InformeAsistente>(`/api/proyectos/${proyectoId}/asistente`);
      setInforme(r);
      return r;
    } catch {
      return null;
    }
  }

  /** Lo más importante del proyecto abierto, o de los videos recientes si no hay uno abierto. */
  async function recomendar(intro: string) {
    if (proyectoId) {
      const r = await cargarInforme();
      const lista = r?.recomendaciones ?? [];
      if (!lista.length) return decir({ de: "asistente", texto: t("nadaQueMejorar") });
      return decir({ de: "asistente", texto: t("deUrgenteAOpcional", { intro }), acciones: lista.slice(0, 4).map((x) => `rec:${x.id}`) });
    }
    try {
      const r = await pedir<{ siguientes: { proyecto: { id: string; nombre: string }; recomendacion: { titulo: string } }[] }>("/api/asistente");
      if (!r.siguientes.length) return decir({ de: "asistente", texto: t("recientesAlDia"), sugerencias: [t("sugerenciaNuevo")] });
      decir({
        de: "asistente", texto: t("recientesMejorar"),
        enlaces: r.siguientes.map((s) => ({ texto: `${s.proyecto.nombre}: ${fr(s.recomendacion.titulo)}`, href: `/proyectos/${s.proyecto.id}#asistente-titulo` })),
      });
    } catch {
      decir({ de: "asistente", texto: t("noPudeRevisar"), error: true });
    }
  }

  // Las recomendaciones del proyecto abierto (para el saludo y para buscar entre ellas).
  useEffect(() => {
    if (!proyectoId) return;
    let vivo = true;
    pedir<InformeAsistente>(`/api/proyectos/${proyectoId}/asistente`).then((r) => { if (vivo) setInforme(r); }).catch(() => undefined);
    return () => { vivo = false; };
  }, [proyectoId]);

  useEffect(() => {
    if (abierto) document.getElementById(idTexto)?.focus();
  }, [abierto, idTexto]);

  useEffect(() => {
    final.current?.scrollIntoView({ block: "end" });
  }, [mensajes, pensando]);

  /** El saludo depende de la página: no se guarda, se calcula con lo que ya se sabe. */
  const saludo: Mensaje = proyectoId
    ? {
        id: 0, de: "asistente", acciones: recs.slice(0, 3).map((x) => `rec:${x.id}`),
        texto: !informe ? t("revisando")
          : recs.length ? t("saludoProyectoRecs")
          : t("saludoProyecto"),
      }
    : {
        id: 0, de: "asistente", texto: t("saludoPagina"),
        enlaces: pendiente && ruta !== "/negocios" ? [{ texto: t("completarPaso", { paso: pendiente.paso, nombre: pendiente.nombre }), href: pendiente.href }] : undefined,
      };

  async function enviar(escrito: string) {
    const limpio = escrito.trim();
    if (!limpio || pensando) return;
    setTexto("");
    decir({ de: "persona", texto: limpio });
    const i = intencion(limpio);
    if (i === "saludo") return decir({ de: "asistente", texto: t("hola"), sugerencias: proyectoId ? SUGERENCIAS_PROYECTO : SUGERENCIAS_INICIO });
    if (i === "gracias") return decir({ de: "asistente", texto: t("deNada") });
    if (i === "ayuda") {
      return decir({
        de: "asistente",
        texto: t("queHago"),
        sugerencias: proyectoId ? SUGERENCIAS_PROYECTO : SUGERENCIAS_INICIO,
      });
    }
    if (i === "recomendar") return recomendar(t("loQueHaria"));
    // ¿Es algo que el asistente puede hacer por la persona (uno o varios pasos)? Sin IA (src/lib/manos.ts).
    setPensando(true);
    const pasos = await postJson<{ pasos: Paso[] }>("/api/asistente/manos", { accion: "entender", texto: limpio, proyecto: proyectoId })
      .then((r) => r.pasos, () => [] as Paso[])
      .finally(() => setPensando(false));
    if (pasos.length) return decir({ de: "asistente", texto: t("planIntro"), plan: proponerPlan(pasos, proyectoId), ofrecerIa: limpio });
    const encontradas = buscarAcciones(limpio, paraBuscar, 4);
    if (encontradas.length) {
      return decir({ de: "asistente", texto: encontradas.length === 1 ? t("encontreUna") : t("encontreVarias"), acciones: encontradas.map((a) => a.id), ofrecerIa: limpio });
    }
    // Sin botón aquí: quizá se hace en otra parte de Geeper, dentro de un video o con una app de Media (mapa de la
    // plataforma y craft.wiki, sin IA).
    type Opcion = { tipo: "seccion" | "video" | "app"; nombre: string; que: string; comoA?: string; instalada?: boolean; href: string };
    const opciones = await pedir<{ opciones: Opcion[] }>(
      `/api/asistente/que-usar?q=${encodeURIComponent(limpio)}${proyectoId ? `&proyecto=${encodeURIComponent(proyectoId)}` : ""}`,
    ).then((r) => r.opciones, () => []);
    const p = opciones[0];
    if (p) {
      const texto =
        p.tipo === "app" ? t("programaSirve", { nombre: p.nombre, comoA: p.comoA ?? "", que: p.que })
        : p.tipo === "video" ? t(proyectoId ? "enEsteVideo" : "enUnVideo", { nombre: p.nombre, que: p.que })
        : t("enSeccion", { nombre: p.nombre, que: p.que });
      const enlace = (x: Opcion) =>
        x.tipo === "app" ? t(x.instalada ? "abrirPrograma" : "instalarPrograma", { nombre: x.nombre })
        : x.tipo === "video" ? t(proyectoId ? "irAlPanel" : "elegirVideo", { nombre: x.nombre })
        : t("irAParte", { nombre: x.nombre });
      return decir({ de: "asistente", texto: texto.replace(/\s+/g, " ").trim(), enlaces: opciones.map((x) => ({ texto: enlace(x), href: x.href })), ofrecerIa: limpio });
    }
    decir({ de: "asistente", texto: t("sinBoton"), ofrecerIa: limpio });
  }

  async function preguntarIa(escrito: string) {
    setPensando(true);
    try {
      const historial = mensajes.slice(-6).map((m) => ({ de: m.de, texto: m.texto.slice(0, 600) }));
      const acciones = paraBuscar.slice(0, 80).map(({ id, titulo, detalle }) => ({ id, titulo: titulo.slice(0, 160), detalle: detalle?.slice(0, 240) }));
      const r = await postJson<{ respuesta: string; acciones: string[]; pasos?: Paso[] }>("/api/asistente/chat", {
        mensaje: escrito.slice(0, 500), pagina, acciones, recomendaciones: recs.slice(0, 8).map((x) => x.titulo), historial, hayVideo: !!proyectoId,
      });
      decir({ de: "asistente", texto: r.respuesta, acciones: r.acciones, plan: r.pasos?.length ? proponerPlan(r.pasos, proyectoId) : undefined });
    } catch (e) {
      decir({ de: "asistente", texto: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setPensando(false);
    }
  }

  async function hacerRecomendacion(r: Recomendacion, ediciones?: object[]) {
    if (!proyectoId) return;
    const eds = ediciones ?? r.ediciones;
    const antes = informe?.proyecto.version ?? 0;
    try {
      if (eds?.length) {
        await postJson(`/api/proyectos/${proyectoId}/editar`, { ediciones: eds });
        decir({ de: "asistente", texto: t("listoRec", { titulo: fr(r.titulo) }), deshacer: { proyecto: proyectoId, version: antes } });
      } else if (r.accion === "renderizar") {
        await postJson(`/api/proyectos/${proyectoId}/render`, {});
        decir({ de: "asistente", texto: t("listoRender") });
      } else if (r.accion === "alinearMusica") {
        const x = await postJson<{ cambio: boolean; motivo?: string }>(`/api/proyectos/${proyectoId}/musica`, {});
        decir(x.cambio ? { de: "asistente", texto: t("listoMusica"), deshacer: { proyecto: proyectoId, version: antes } } : { de: "asistente", texto: x.motivo ?? t("noMusica"), error: true });
      } else if (r.accion === "sonidosSolos") {
        await postJson(`/api/proyectos/${proyectoId}/sonidos-solos`, {});
        decir({ de: "asistente", texto: t("listoRec", { titulo: fr(r.titulo) }), deshacer: { proyecto: proyectoId, version: antes } });
      } else if (r.escribir) {
        irA("#asistente-titulo");
        decir({ de: "asistente", texto: t(r.escribir.sugerir ? "escribirloSugerir" : "escribirlo", { etiqueta: r.escribir.etiqueta }) });
      } else if (r.ir) {
        const fue = r.ir.startsWith("#") ? irA(r.ir) : (router.push(r.ir), true);
        decir({ de: "asistente", texto: fue ? t("teLleve") : t("noEncontreParte") });
      }
      void cargarInforme();
    } catch (e) {
      decir({ de: "asistente", texto: e instanceof Error ? e.message : String(e), error: true });
    }
  }

  async function ejecutar(id: string) {
    const r = recPorId.get(id);
    if (r) return hacerRecomendacion(r);
    const a = porId.get(id);
    if (!a) return decir({ de: "asistente", texto: t("yaNoEsta"), error: true });
    if (a.deshabilitada) return decir({ de: "asistente", texto: t("enCurso"), error: true });
    if (a.confirmar && !confirm(a.confirmar)) return decir({ de: "asistente", texto: t("noLoHice") });
    try {
      await a.hacer();
      // Los botones de la página muestran su propio aviso (y si no había nada que cambiar, lo dicen ahí).
      const seccion = destinos.find(d => d.id === id);
      decir({ de: "asistente", texto: seccion ? t("estasEn", { seccion: seccion.titulo }) : t("hecho", { titulo: a.titulo }) });
      if (proyectoId) void cargarInforme();
    } catch (e) {
      decir({ de: "asistente", texto: e instanceof Error ? e.message : String(e), error: true });
    }
  }

  async function deshacer(d: NonNullable<Mensaje["deshacer"]>) {
    try {
      await postJson(`/api/proyectos/${d.proyecto}/version`, { numero: d.version });
      decir({ de: "asistente", texto: t("deshecho") });
      void cargarInforme();
    } catch (e) {
      decir({ de: "asistente", texto: e instanceof Error ? e.message : String(e), error: true });
    }
  }

  /** Un botón por acción ofrecida; una recomendación muestra también sus opciones. */
  function botones(ids: string[]) {
    return (
      <div className="mt-2 space-y-2">
        {ids.map((id) => {
          const r = recPorId.get(id);
          const a = porId.get(id);
          if (!r && !a) return null;
          if (r) {
            return (
              <div key={id} className="rounded-xl border border-borde bg-black/20 p-3">
                <p className="text-sm font-medium">{fr(r.titulo)}{r.efecto && <span className="ml-1 text-xs text-emerald-300">{fr(r.efecto)}</span>}</p>
                <p className="mt-0.5 text-xs text-tenue">{fr(r.porque)}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {r.opciones
                    ? r.opciones.map((o) => <button key={o.etiqueta} type="button" className="boton py-0.5 text-xs" disabled={haciendo} onClick={() => void conEspera(() => hacerRecomendacion(r, o.ediciones))}>{o.etiqueta}</button>)
                    : <button type="button" className="boton boton-primario py-0.5 text-xs" disabled={haciendo} onClick={() => void conEspera(() => hacerRecomendacion(r))}>
                        {r.ediciones?.length ? t("hacerlo") : r.accion === "renderizar" ? t("armar") : r.accion === "alinearMusica" ? t("alinear") : r.accion === "sonidosSolos" ? t("ponerlos") : r.escribir ? t("escribir") : t("llevame")}
                      </button>}
                  {r.gpu && <span className="self-center text-xs text-amber-300">{t("usaTarjeta")}</span>}
                </div>
              </div>
            );
          }
          return (
            <button key={id} type="button" disabled={a!.deshabilitada || haciendo} onClick={() => void conEspera(() => ejecutar(id))}
              className="block w-full rounded-xl border border-borde bg-black/20 px-3 py-2 text-left text-sm hover:bg-sky-900/40 disabled:opacity-50">
              {a!.titulo}
              {a!.detalle && <span className="block text-xs text-tenue">{a!.detalle}</span>}
            </button>
          );
        })}
      </div>
    );
  }

  /** Una idea queda en la barra, para cambiarla o enviarla. */
  function escribirIdea(idea: string) {
    setTexto(idea);
    document.getElementById(idTexto)?.focus();
  }

  /** Tocar una habilidad arma su paso: la tarjeta pregunta lo que falte antes de hacer nada. */
  async function elegirHabilidad(mano: string) {
    try {
      const { paso } = await postJson<{ paso: Paso }>("/api/asistente/manos", { accion: "armar", mano, datos: {} });
      decir({ de: "asistente", texto: t("planIntro"), plan: proponerPlan([paso], proyectoId) });
    } catch (e) {
      decir({ de: "asistente", texto: e instanceof Error ? e.message : String(e), error: true });
    }
    setHabilidades(false);
  }

  /** El saludo, mientras no se dijo nada en esta página. */
  function bienvenida() {
    if (habilidades) return <Habilidades hayVideo={!!proyectoId} ocupado={haciendo} elegir={(id) => void conEspera(() => elegirHabilidad(id))} volver={() => setHabilidades(false)} />;
    return (
      <Bienvenida titulo={saludo.texto} nota={proyectoId && !informe ? undefined : t(recs.length ? "saludoOtraCosa" : "saludoNota")} disabled={pensando}
        ideas={recs.length ? [] : proyectoId ? SUGERENCIAS_PROYECTO : SUGERENCIAS_INICIO} alElegir={escribirIdea}>
        {recs.length > 0 && botones(saludo.acciones!)}
        {saludo.enlaces?.map((e) => <button key={e.href} type="button" className="mx-auto block text-sm text-enlace" onClick={() => router.push(e.href)}>{e.texto}</button>)}
        <button type="button" className="boton mx-auto flex" onClick={() => setHabilidades(true)}>{t("habilidades.ver")}</button>
      </Bienvenida>
    );
  }

  function mensajesActuales() {
    // Al empezar a conversar, del saludo quedan las mejoras del video: se hacen de a una.
    return (
      [...(recs.length ? [saludo] : []), ...mensajes].map((m) => (
      <div key={m.id} className={m.de === "persona" ? "flex justify-end" : ""}>
      <div className={`max-w-[92%] rounded-lg px-3 py-2 text-sm ${m.de === "persona" ? "bg-sky-800 text-white" : m.error ? "border border-red-800 bg-red-950/50" : "bg-white/5"}`}>
        <p className="whitespace-pre-wrap wrap-break-word">{m.texto}</p>
        {m.acciones && m.acciones.length > 0 && botones(m.acciones)}
        {m.plan && <TarjetaPlan id={m.plan} proyectoAbierto={proyectoId} />}
        {m.enlaces && (
          <ul className="mt-2 space-y-1">
            {m.enlaces.map((e) => (
              <li key={`${e.href} ${e.texto}`}><button type="button" className="text-left text-sky-300 hover:underline" onClick={() => router.push(e.href)}>{e.texto}</button></li>
            ))}
          </ul>
        )}
        {m.deshacer && <button type="button" className="boton mt-2 py-0.5 text-xs" disabled={haciendo} onClick={() => void conEspera(() => deshacer(m.deshacer!))}>{t("deshacer")}</button>}
        {m.ofrecerIa && (
          <button type="button" disabled={pensando} onClick={() => void preguntarIa(m.ofrecerIa!)}
            className={m.acciones?.length || m.plan ? "mt-2 block text-xs text-tenue underline hover:text-white" : "boton mt-2 py-0.5 text-xs"}>
            {m.acciones?.length || m.plan ? t("noEraEsto") : t("preguntarIa")}
          </button>
        )}
        {m.sugerencias && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {m.sugerencias.map((s) => <button key={s} type="button" className="rounded-full border border-borde px-2 py-0.5 text-xs hover:bg-white/10" onClick={() => escribirIdea(s)}>{s}</button>)}
          </div>
        )}
      </div>
      </div>
      ))
    );
  }

  function planSugerido() {
    return (
      planVivo && (planVivo.estado === "propuesto" || planVivo.estado === "corriendo") && !mensajes.some((m) => m.plan === planVivo.id) && (
        <div className="rounded-lg bg-white/5 px-3 py-2 text-sm">
          <p>{t("planIntro")}</p>
          <TarjetaPlan id={planVivo.id} proyectoAbierto={proyectoId} />
        </div>
      )
    );
  }

  return (
    <>
      <h2 className="sr-only">{t("titulo")}</h2>
      {abierto && lugarBotones && createPortal(<BotonNueva etiqueta={t("empezarDeNuevo")} alPulsar={reiniciar} />, lugarBotones)}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3" aria-live="polite">
        {antes.map((m) => (
              <div key={m.id} className={`opacity-60 ${m.de === "persona" ? "flex justify-end" : ""}`}>
                <p className={`max-w-[92%] whitespace-pre-wrap wrap-break-word rounded-lg px-3 py-2 text-sm ${m.de === "persona" ? "bg-sky-900 text-white" : "bg-white/5"}`}>{m.texto}</p>
              </div>
            ))}
            {antes.length > 0 && <p className="border-t border-borde pt-2 text-center text-xs text-tenue">{t("ahoraEn", { pagina })}</p>}
            {mensajes.length || pensando ? mensajesActuales() : bienvenida()}
        {planSugerido()}
        {pensando && <p className="text-sm text-tenue" role="status">{t("pensando")}</p>}
        <div ref={final} />
      </div>
      <div className="shrink-0 border-t border-borde">
        <Compositor enPanel id={idTexto} max={500} etiqueta={t("escribe")} placeholder={t("placeholder")} texto={texto} cambiar={setTexto}
          enviar={() => void enviar(texto)} puedeEnviar={!!texto.trim()} ocupado={pensando}
          izquierda={null} derecha={<SelectorModelo tarea="asistente" pastilla />} />
      </div>
    </>
  );
}
