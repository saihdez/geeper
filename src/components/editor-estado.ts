/**
 * Lo que la página del proyecto decide a partir de la vista, sin React (puro, para poder probarlo):
 * qué mostrar, qué avisar y qué ofrecer como paso siguiente.
 */
import type { useTranslations } from "next-intl";
import { numero } from "@/lib/formato";

/** El traductor de la página del proyecto (mensajes «editor.editorProyecto»); estas funciones dicen lo que deciden en el idioma de la interfaz. */
export type TraductorEditor = ReturnType<typeof useTranslations<"editor.editorProyecto">>;

/** UX-02: un subtítulo vacío deja una palabra que se oye y no se ve, sin un campo para recuperarla. */
export function errorSubtitulo(t: TraductorEditor, texto: string): string | null {
  return texto.trim() ? null : t("estado.subtituloVacio");
}

/** UX-02: correcciones vacías que dejaron versiones anteriores: se oyen sin subtítulo y no tienen campo. */
export function correccionesVacias(
  palabras: { texto: string }[],
  correcciones: { desde: number; hasta: number; texto: string }[],
): { desde: number; oido: string }[] {
  return correcciones
    .filter((c) => !c.texto.trim())
    .map((c) => ({ desde: c.desde, oido: palabras.slice(c.desde, c.hasta).map((w) => w.texto).join(" ") }));
}

/**
 * UX-21: dos versiones con el mismo contenido (mismo hash) dan el mismo video. Ir y volver en el
 * historial o guardar sin cambios no deja «cambios sin renderizar».
 */
export function mismoContenido(versiones: { numero: number; hash?: string | null }[], a: number, b: number): boolean {
  if (a === b) return true;
  const ha = versiones.find((x) => x.numero === a)?.hash;
  const hb = versiones.find((x) => x.numero === b)?.hash;
  return !!ha && ha === hb;
}

export interface TrabajoV {
  id: string;
  tipo: string;
  estado: string;
  etapa?: string | null;
  progreso?: number | null;
  error?: string | null;
  /** Usa la tarjeta de video: «Volver a intentar» pide antes «Ya guardé». */
  usaGpu?: boolean;
  creado?: string;
  iniciado?: string | null;
  terminado?: string | null;
}

export const estaActivo = (t: { estado: string }) => t.estado === "pendiente" || t.estado === "corriendo";

/** UX-10: el render en curso de este proyecto (la vista trae los trabajos más nuevos primero). */
export function renderEnCurso(trabajos: TrabajoV[]): TrabajoV | null {
  return trabajos.find((t) => t.tipo === "render.entregar" && estaActivo(t)) ?? null;
}

/**
 * UX-19: el aviso tras guardar. Ofrece «Crear el video» sólo si no hay uno creándose (si no, pediría
 * otro igual encima); en ese caso dice que el que se está creando no tiene el cambio.
 */
export function avisoGuardado(t: TraductorEditor, trabajos: TrabajoV[]): { texto: string; ofrecerCrear: boolean } {
  return renderEnCurso(trabajos)
    ? { texto: t("estado.guardadoSinCrear"), ofrecerCrear: false }
    : { texto: t("estado.guardado"), ofrecerCrear: true };
}

/**
 * UX-10: el último render que falló o se cortó, si es más nuevo que el último video guardado (si falla
 * antes de guardar, no queda fila Render y arriba no se decía nada). Uno cancelado por la persona no cuenta.
 */
export function renderFallido(trabajos: TrabajoV[], ultimoRender?: { creado: string } | null): TrabajoV | null {
  const t = trabajos.find((x) => x.tipo === "render.entregar");
  if (!t || (t.estado !== "fallido" && t.estado !== "interrumpido")) return null;
  if (ultimoRender && t.creado && new Date(t.creado).getTime() <= new Date(ultimoRender.creado).getTime()) return null;
  return t;
}

/** UX-10: el paso del render en palabras de quien no sabe de video. */
export function pasoRender(t: TraductorEditor, trabajo: Pick<TrabajoV, "estado" | "etapa">): string {
  if (trabajo.estado === "pendiente") return t("estado.pasoEspera");
  // La etapa la escribe el worker en español: se reconoce por su texto y se dice en el idioma de la interfaz.
  const e = (trabajo.etapa ?? "").toLowerCase();
  if (e.startsWith("esperando la gpu")) return t("estado.pasoEspera");
  if (e.includes("mezclando")) return t("estado.pasoMezcla");
  if (e.includes("compilando") || e.includes("color del canal")) return t("estado.pasoEscenas");
  if (e.includes("hyperframes check")) return t("estado.pasoRevisando");
  if (e.includes("renderizando")) return t("estado.pasoRender");
  if (e.includes("sonoridad")) return t("estado.pasoVolumen");
  if (e.includes("máster")) return t("estado.pasoMaster");
  if (e.includes("control de calidad")) return t("estado.pasoCalidad");
  return trabajo.etapa || t("estado.pasoEmpezando");
}

/**
 * UX-29: qué decir mientras el proyecto todavía no tiene geeper.json. Si el último trabajo falló o se
 * cortó, no se dice que «se está generando».
 */
export function estadoCreacion(trabajos: TrabajoV[]): { fase: "en-curso" | "fallo" | "esperando" | "pausa"; trabajo: TrabajoV | null } {
  const activo = trabajos.find(estaActivo);
  if (activo) return { fase: "en-curso", trabajo: activo };
  const pausado = trabajos.find((t) => t.estado === "pausado");
  if (pausado) return { fase: "pausa", trabajo: pausado };
  const ultimo = trabajos[0] ?? null;
  if (ultimo && ["fallido", "interrumpido", "cancelado"].includes(ultimo.estado)) return { fase: "fallo", trabajo: ultimo };
  return { fase: "esperando", trabajo: ultimo };
}

/** UX-29: qué decir cuando no se pudo hacer el video. Si lo canceló la persona, no se dice que «no se pudo». */
export function textoFalloCreacion(t: TraductorEditor, trabajo: Pick<TrabajoV, "estado"> | null): string {
  return trabajo?.estado === "cancelado" ? t("estado.falloCancelado") : t("estado.falloCreacion");
}

/**
 * WEB-10: la lista de trabajos pide /api/trabajos cada 2 s mientras está montada. Se monta sólo si la
 * persona la abrió, si hay algo en marcha, si el proyecto aún se está creando o si el último trabajo
 * acaba de fallar (para que su registro se vea sin buscarlo); en reposo, cero.
 */
export function verTrabajos(abiertaPorPersona: boolean | null, hayActivos: boolean, creando: boolean, falloReciente = false): boolean {
  return abiertaPorPersona ?? (hayActivos || creando || falloReciente);
}

/** Cuánto sigue abierta sola la lista tras un fallo: después vuelve a no pedir nada en reposo. */
export const MINUTOS_FALLO_VISIBLE = 10;

/** WEB-10: el último trabajo del proyecto falló o se cortó hace menos de MINUTOS_FALLO_VISIBLE. */
export function falloReciente(trabajos: TrabajoV[], ahora: number = Date.now()): boolean {
  const c = estadoCreacion(trabajos);
  if (c.fase !== "fallo" || c.trabajo?.estado === "cancelado") return false;
  const cuando = c.trabajo?.terminado ?? c.trabajo?.creado;
  return !!cuando && ahora - new Date(cuando).getTime() < MINUTOS_FALLO_VISIBLE * 60_000;
}

/** «2», «2 y 5», «2, 4 y 5» (en inglés, «2, 4, and 5»). */
export function enLista(n: number[], idioma = "es"): string {
  return n.length <= 1 ? String(n[0] ?? "") : new Intl.ListFormat(idioma, { style: "long", type: "conjunction" }).format(n.map(String));
}

interface EscenaVoz { id: string; indice: number; voz: { voz?: string | null } }
export interface VocesV { elegida: string | null; nombres: Record<string, string> }

/** UX-12: escenas (n.º desde 1) que hoy suenan con otra voz que la elegida. Sin voz conocida, no cuentan. */
export function escenasConOtraVoz(escenas: EscenaVoz[], elegida: string | null): number[] {
  if (!elegida) return [];
  return escenas.filter((e) => e.voz.voz && e.voz.voz !== elegida).map((e) => e.indice + 1);
}

/**
 * GPU-07: los ids de las escenas que suenan con otra voz que la elegida, para rehacerlas en UN solo
 * trabajo (con una voz diseñada, el modelo se carga una vez y el video se crea una vez al final).
 */
export function idsConOtraVoz(escenas: EscenaVoz[], elegida: string | null): string[] {
  if (!elegida) return [];
  return escenas.filter((e) => e.voz.voz && e.voz.voz !== elegida).map((e) => e.id);
}

/**
 * UX-12: antes de regenerar una sola escena con la voz elegida, si el resto del video suena con otra:
 * «Esta escena quedará con la voz Álex y las otras 7 escenas seguirán con Dora.» Si no hay mezcla, null.
 */
export function preguntaVozEscena(t: TraductorEditor, escenaId: string, escenas: EscenaVoz[], voces: VocesV | null): string | null {
  const elegida = voces?.elegida;
  if (!elegida) return null;
  const otras = escenas.filter((e) => e.id !== escenaId && e.voz.voz && e.voz.voz !== elegida);
  if (!otras.length) return null;
  const cuenta = new Map<string, number>();
  for (const e of otras) cuenta.set(e.voz.voz!, (cuenta.get(e.voz.voz!) ?? 0) + 1);
  const comun = [...cuenta].sort((a, b) => b[1] - a[1])[0]![0];
  const nombre = (x: string) => voces.nombres[x] ?? x;
  return t("estado.vozEscena", { elegida: nombre(elegida), n: otras.length, otras: cuenta.size === 1 ? nombre(comun) : t("estado.otrasVoces") });
}

/** UX-27: el ritmo de la voz en palabras (los números quedan sólo por dentro). */
export const RITMOS = [
  { valor: 0.85, clave: "r085" },
  { valor: 0.9, clave: "r09" },
  { valor: 0.95, clave: "r095" },
  { valor: 1, clave: "r1" },
  { valor: 1.05, clave: "r105" },
] as const;

/** Las opciones del selector; si el proyecto tiene otro valor, se agrega para no perderlo. */
export function opcionesRitmo(t: TraductorEditor, actual: number): { valor: number; nombre: string }[] {
  const lista = RITMOS.map((r) => ({ valor: r.valor as number, nombre: t(`estado.ritmos.${r.clave}`) }));
  return RITMOS.some((r) => r.valor === actual) ? lista : [...lista, { valor: actual, nombre: t("estado.ritmoOtro", { n: numero(actual, 2) }) }].sort((a, b) => a.valor - b.valor);
}

/** Desde 0,9 los subtítulos pueden pasar de 17 letras por segundo y el QC rechaza el video. */
export function avisoRitmo(t: TraductorEditor, velocidad: number): string | null {
  return velocidad >= 0.9 ? t("estado.avisoRitmo") : null;
}

/**
 * UX-18: si la ruta de editar responde que nada cambió (`sinCambios`), no se dice «Guardado» ni se pide
 * crear el video otra vez. Hasta que la ruta lo responda, devuelve null y vale el mensaje de siempre.
 */
export function mensajeSinCambios(t: TraductorEditor, ediciones: { tipo?: unknown }[], r: unknown): string | null {
  if (!r || typeof r !== "object" || (r as { sinCambios?: unknown }).sinCambios !== true) return null;
  const tipos = ediciones.map((e) => e.tipo);
  if (tipos.length === 1 && tipos[0] === "quitarMuletillas") return t("estado.sinMuletillas");
  if (tipos.length === 1 && tipos[0] === "quitarSilencios") return t("estado.sinSilencios");
  return t("estado.sinCambios");
}

interface VersionV { numero: number; nota: string; hash?: string | null }

const RE_VUELTA = /^Vuelta a la versión (\d+)$/;

/**
 * UX-38: a qué versión lleva «Deshacer». «Volver a la anterior» dos veces seguidas rehacía (la anterior
 * de una vuelta atrás es la versión que se acaba de deshacer): se sigue la cadena de vueltas hasta el
 * cambio real y se salta lo que tenga el mismo contenido que hoy.
 */
export function versionParaDeshacer(versiones: VersionV[], actual: number): VersionV | null {
  const por = new Map(versiones.map((x) => [x.numero, x]));
  const hoy = por.get(actual);
  let cur = actual;
  const vistos = new Set<number>();
  for (;;) {
    const m = RE_VUELTA.exec(por.get(cur)?.nota ?? "");
    if (!m || vistos.has(cur)) break;
    vistos.add(cur);
    cur = Number(m[1]);
  }
  const antes = versiones.filter((x) => x.numero < cur).sort((a, b) => b.numero - a.numero);
  return antes.find((x) => !hoy?.hash || !x.hash || x.hash !== hoy.hash) ?? null;
}

/**
 * UX-37: la escena que cambia una edición, para que la vista en vivo salte a ella al guardar. Quitar una
 * escena no salta (ya no está) y lo que es de todo el video tampoco.
 */
export function escenaDeEdicion(ed: object): string | null {
  const e = ed as { tipo?: unknown; escena?: unknown };
  return typeof e.escena === "string" && e.escena && e.tipo !== "quitarEscena" ? e.escena : null;
}

/** UX-08: los 4 pasos del editor, en el orden en que se usan. El índice fijo de arriba salta a cada uno. */
export const PASOS_EDITOR = [{ id: "paso-1" }, { id: "paso-2" }, { id: "paso-3" }, { id: "paso-4" }] as const;

/**
 * UX-08: la línea fija «Siguiente paso: …» del editor. `ir` es el ancla a la que lleva.
 * - creando: hay un video creándose; fallo: el último intento falló (el aviso con «Volver a intentar» está arriba).
 * - alDia: el último video tiene los últimos cambios; qc: el resultado de su revisión.
 */
export function siguientePaso(t: TraductorEditor, a: { creando: boolean; fallo: boolean; hayVideo: boolean; alDia: boolean; qc: "listo" | "con-avisos" | "falta" | null; aprobado: boolean }): { texto: string; ir: string } {
  if (a.creando) return { texto: t("estado.sigCreando"), ir: "#paso-2" };
  if (a.fallo) return { texto: t("estado.sigFallo"), ir: "#arriba" };
  if (!a.hayVideo) return { texto: t("estado.sigSinVideo"), ir: "#paso-2" };
  if (!a.alDia) return { texto: t("estado.sigDesactualizado"), ir: "#arriba" };
  if (a.qc && (a.qc === "falta" || !a.aprobado)) return { texto: t("estado.sigQc"), ir: "#listo" };
  if (!a.aprobado) return { texto: t("estado.sigNoAprobado"), ir: "#arriba" };
  return { texto: t("estado.sigListo"), ir: "#paso-4" };
}
