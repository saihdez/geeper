/**
 * El calendario de «Tareas programadas» (docs/DECISIONES.md §98): junta los cambios de código, los videos y las tareas
 * programadas, y dice qué se puede hacer con cada uno desde ahí. Puro: usa las rutas que ya tiene cada parte.
 */
import type { ItemAgenda } from "../../lib/anuncios/agenda";
import { cuandoDe } from "../../lib/anuncios/agenda-vista";
import { decisionesPr, momentoPr, planNoConviene, SOLO_PR, type DecisionPr, type MomentoPr, type PrTarea } from "./prs";
import { MS_HORA, proximaVez, type Programada } from "./programadas";

export type Que = "codigo" | "video" | "programada";
/** Lo que le toca a la persona, lo que sigue solo y lo que sólo se mira. */
export type Tono = "decidir" | "atascado" | "curso" | "cola" | "pausa" | "futuro" | "hecho" | "fallo" | "apagado";
export const AHORA: Tono[] = ["decidir", "atascado", "curso", "cola", "pausa"];

type TextoAccion = "pausar" | "reanudar" | "seguir" | "integrar" | "reintentar" | "cancelar" | "probar";
export type AccionCalendario = { ruta: string; cuerpo: object } & ({ texto: TextoAccion } | { dePr: DecisionPr["texto"]; base: string });
export interface Entrada {
  id: string;
  que: Que;
  tono: Tono;
  titulo: string;
  /** Dónde pasa: el repo, el video o la cuenta. */
  lugar?: string;
  momento: number;
  /** El paso en que va un PR. */
  momentoPr?: MomentoPr | "noConviene";
  progreso?: number;
  problema?: string;
  pr?: PrTarea;
  /** La primera es la que hace avanzar. */
  acciones: AccionCalendario[];
  abrir?: { tipo: "tarea" | "charla"; id: string } | { href: string };
}

export interface TareaCal { id: string; repo: string; estado: string; pedido: string; creada: string; pc?: boolean; pr?: PrTarea }
export interface TrabajoCal { id: string; tipo: string; estado: string; progreso: number; error: string | null; creado: string; terminado: string | null; proyectoId: string | null; proyecto: { nombre: string } | null }
export type ProgramadaCal = Omit<Programada, "ancla"> & { corriendo?: boolean };

const DIA = 24 * MS_HORA;
/** Un video que falló hace más tiempo ya no pide atención: queda en su día. */
const RECIENTE = 7 * DIA;
const SEGUIR = "Sigue donde quedaste: revisa lo que ya cambiaste, no lo repitas y termina lo que falta.";

export function deTarea(t: TareaCal, ahora: number): Entrada {
  const ruta = `/api/shady/tareas/${t.id}`;
  const e: Entrada = { id: `tarea:${t.id}`, que: "codigo", tono: "hecho", titulo: t.pedido, lugar: t.repo, momento: ahora, acciones: [], abrir: { tipo: "tarea", id: t.id } };
  const detener = (texto: "pausar" | "cancelar"): AccionCalendario => ({ texto, ruta: `${ruta}/detener`, cuerpo: {} });
  if (t.estado === "integrada" || t.estado === "descartada") return { ...e, tono: t.estado === "integrada" ? "hecho" : "apagado", momento: Date.parse(t.creada) };
  if (t.pr) {
    const m = momentoPr(t);
    const noConviene = m === "aprobar" && planNoConviene(t.pr.plan!);
    const solo = SOLO_PR.includes(m);
    return {
      ...e, pr: t.pr, momentoPr: noConviene ? "noConviene" : m, problema: solo ? undefined : t.pr.problema,
      tono: solo ? "curso" : m === "cortada" || m === "problema" ? "atascado" : "decidir",
      acciones: solo ? (m === "subiendo" ? [] : [detener(m === "integrando" ? "cancelar" : "pausar")])
        : decisionesPr(t.pr, m).map((d) => ({ dePr: d.texto, base: t.pr!.base, ruta: `/api/shady/prs/${t.id}/${d.que}`, cuerpo: d.cuerpo ?? {} })),
    };
  }
  if (t.estado === "trabajando") return { ...e, tono: "curso", acciones: [detener("pausar")] };
  if (t.estado === "error") return { ...e, tono: "atascado", acciones: [{ texto: "seguir", ruta: t.pc ? "/api/shady/pc/tareas" : "/api/shady/tareas", cuerpo: { modo: "cambiar", repo: t.repo, tarea: t.id, pedido: SEGUIR } }] };
  // En «Esta PC» lo hecho ya quedó hecho: no hay nada que integrar.
  return t.pc ? { ...e, momento: Date.parse(t.creada) } : { ...e, tono: "decidir", acciones: [{ texto: "integrar", ruta: `${ruta}/integrar`, cuerpo: {} }] };
}

export function deTrabajo(t: TrabajoCal, nombre: string, ahora: number): Entrada {
  const accion = (accion: string, texto: TextoAccion): AccionCalendario => ({ texto, ruta: `/api/trabajos/${t.id}`, cuerpo: { accion } });
  const suyo = Date.parse(t.terminado ?? t.creado);
  const e: Entrada = { id: `trabajo:${t.id}`, que: "video", tono: "hecho", titulo: nombre, lugar: t.proyecto?.nombre, momento: suyo, acciones: [], abrir: { href: t.proyectoId ? `/proyectos/${t.proyectoId}` : "/cola" } };
  switch (t.estado) {
    case "corriendo": return { ...e, tono: "curso", momento: ahora, progreso: t.progreso, acciones: [accion("pausar", "pausar"), accion("cancelar", "cancelar")] };
    case "pendiente": return { ...e, tono: "cola", momento: ahora, acciones: [accion("pausar", "pausar"), accion("cancelar", "cancelar")] };
    case "pausado": return { ...e, tono: "pausa", momento: ahora, acciones: [accion("reanudar", "reanudar"), accion("cancelar", "cancelar")] };
    // Lo cortó un reinicio: sólo lo relanza la persona.
    case "interrumpido": return { ...e, tono: "atascado", problema: t.error ?? undefined, acciones: [accion("relanzar", "reintentar"), accion("cancelar", "cancelar")] };
    case "fallido": return { ...e, tono: ahora - suyo < RECIENTE ? "atascado" : "fallo", problema: t.error ?? undefined, acciones: [accion("relanzar", "reintentar")] };
    case "cancelado": return { ...e, tono: "apagado", acciones: [accion("relanzar", "reintentar")] };
    default: return e;
  }
}

/** Las fechas del plan de las campañas y las publicaciones. Aprobar una fecha exige ver su video: se hace en su pantalla. */
export function deAgenda(i: ItemAgenda, ahora: number): Entrada {
  const c = cuandoDe(i);
  const momento = c ? new Date(`${c.dia}T${c.hora || "00:00"}`).getTime() : ahora;
  const e: Entrada = { id: i.id, que: "video", tono: "futuro", titulo: i.titulo, lugar: i.red, momento, acciones: [] };
  if (i.tipo === "plan") return { ...e, tono: i.hecho ? "hecho" : momento < ahora ? "apagado" : "futuro", abrir: { href: `/anuncios/semana?desde=${i.dia}` } };
  const accion = (accion: string, texto: TextoAccion): AccionCalendario => ({ texto, ruta: `/api/publicaciones/${i.id.replace(/^pub:/, "")}`, cuerpo: { accion } });
  const abrir = i.proyectoId ? { href: `/proyectos/${i.proyectoId}` } : undefined;
  switch (i.estado) {
    case "publicada": return { ...e, abrir, tono: "hecho" };
    case "subiendo": case "procesando": return { ...e, abrir, tono: "curso", momento: ahora };
    case "fallida": return { ...e, abrir, tono: ahora - momento < RECIENTE ? "atascado" : "fallo", acciones: [accion("reintentar", "reintentar"), accion("cancelar", "cancelar")] };
    case "cancelada": case "borrador": return { ...e, abrir, tono: "apagado" };
    default: return { ...e, abrir, acciones: [accion("cancelar", "cancelar")] };
  }
}

/** Lo que ya corrió, y las próximas veces hasta `hasta` (una por día: «cada hora» llenaría la semana). */
export function deProgramada(p: ProgramadaCal, hasta: number, ahora: number): Entrada[] {
  const ruta = `/api/shady/programadas/${p.id}`;
  const e: Entrada = { id: `programada:${p.id}`, que: "programada", tono: "futuro", titulo: p.titulo, momento: ahora, acciones: [{ texto: "pausar", ruta, cuerpo: { activa: false } }] };
  const lista = p.historial.map((r): Entrada => ({
    ...e, id: `${e.id}:${r.id}`, tono: r.estado === "ok" ? "hecho" : "fallo", momento: Date.parse(r.fin), problema: r.estado === "error" ? r.texto : undefined,
    acciones: r.estado === "error" ? [{ texto: "probar", ruta: `${ruta}/probar`, cuerpo: {} }] : [], abrir: r.charla ? { tipo: "charla", id: r.charla } : undefined,
  }));
  if (p.corriendo) lista.push({ ...e, tono: "curso", acciones: [] });
  else if (!p.activa && !(p.cuando.tipo === "una" && p.ultimaCorrida)) lista.push({ ...e, tono: "pausa", acciones: [{ texto: "reanudar", ruta, cuerpo: { activa: true } }] });
  let dia = "";
  for (let d = p.activa && p.proxima ? new Date(p.proxima) : null; d && d.getTime() < hasta; d = proximaVez(p.cuando, d)) {
    if (d.toDateString() !== dia) lista.push({ ...e, id: `${e.id}:${d.getTime()}`, momento: d.getTime() });
    dia = d.toDateString();
  }
  return lista;
}

/** Lo que pide algo primero; dentro de cada grupo, lo más nuevo arriba. */
export const deAhora = (lista: Entrada[]) =>
  lista.filter((e) => AHORA.includes(e.tono)).sort((a, b) => AHORA.indexOf(a.tono) - AHORA.indexOf(b.tono) || b.momento - a.momento);
