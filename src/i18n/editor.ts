/**
 * Lo que la página del proyecto dice de la revisión (QC) y de las voces, en el idioma de la interfaz.
 * Los datos (qué regla falló, qué escenas) los dan `src/lib/qc-explicado.ts` y `src/lib/ediciones.ts`, que
 * siguen en español porque también los usa el servidor; aquí sólo se arma la frase.
 */
import type { useTranslations } from "next-intl";
import { enLista } from "@/lib/formato";
import { frasesQc, LIMITES_SUBTITULOS, resumirQc, type FraseQc, type SubtitulosRapidos } from "@/lib/qc-explicado";

/** El traductor de la página del proyecto (mensajes «editor.editorProyecto»); estas funciones dicen lo que deciden en el idioma de la interfaz. */
export type TraductorEditor = ReturnType<typeof useTranslations<"editor.editorProyecto">>;

const REGLAS = ["sonoridad", "pico", "color", "resolucion", "fps", "duracion", "fotogramas", "ampliacion", "duplicados", "negro", "silencio", "subtitulos", "subtitulos-ritmo", "zonas-seguras", "hyperframes-check", "licencias", "alineacion", "ritmo", "clip"] as const;
type IdRegla = (typeof REGLAS)[number];
const esRegla = (id: string): id is IdRegla => (REGLAS as readonly string[]).includes(id);

/** Qué se revisa y qué hacer si falla, como `explicarRegla` de qc-explicado.ts (con la causa real de los subtítulos). */
export function explicarReglaT(t: TraductorEditor, r: { id: string; medido?: unknown; detalle?: string }): { que: string; hacer: string; frases: FraseQc[] } {
  const base = esRegla(r.id)
    ? { que: t(`qc.reglas.${r.id}.que`), hacer: t(`qc.reglas.${r.id}.hacer`) }
    : { que: t("qc.otraQue"), hacer: t("qc.otraHacer") };
  if (r.id !== "subtitulos" && r.id !== "subtitulos-ritmo") return { ...base, frases: [] };
  const frases = frasesQc(r.detalle);
  if (r.id === "subtitulos-ritmo") return { ...base, frases };
  const m = (r.medido ?? {}) as { peorCps?: number; peorCaracteresLinea?: number; peorLineas?: number };
  const rapida = frases.length ? frases.some((f) => f.rapida) : (m.peorCps ?? 0) > LIMITES_SUBTITULOS.maxCps;
  const larga = frases.length
    ? frases.some((f) => f.larga)
    : (m.peorLineas ?? 0) > LIMITES_SUBTITULOS.maxLineas || (m.peorCaracteresLinea ?? 0) > LIMITES_SUBTITULOS.maxCaracteresLinea;
  if (rapida && !larga) return { que: t("qc.subRapidaQue"), hacer: t("qc.subRapidaHacer"), frases };
  if (rapida && larga) return { que: t("qc.subAmbasQue"), hacer: t("qc.subAmbasHacer"), frases };
  if (larga) return { que: base.que, hacer: t("qc.subLargaHacer"), frases };
  return { ...base, frases };
}

/** «pasa muy rápido (19,2 letras por segundo)» / «es muy larga (3 líneas)». */
export function porQueFallaT(t: TraductorEditor, f: FraseQc): string {
  const partes: string[] = [];
  if (f.rapida) partes.push(t("qc.porRapido", { cps: f.cps.toFixed(1), max: LIMITES_SUBTITULOS.maxCps }));
  if (f.larga) partes.push(f.lineas > LIMITES_SUBTITULOS.maxLineas ? t("qc.porLarga", { n: f.lineas }) : t("qc.porLinea"));
  return partes.join(t("qc.y"));
}

/** Resumen para la persona: ¿se puede publicar?, y qué falta o conviene mirar. */
export function resumirQcT(t: TraductorEditor, reglas: Parameters<typeof resumirQc>[0]) {
  const r = resumirQc(reglas);
  const titulo = r.estado === "falta" ? t("qc.tFalta", { n: r.bloquean.length }) : r.estado === "con-avisos" ? t("qc.tAvisos") : t("qc.tListo");
  return { ...r, titulo };
}

/** El aviso junto a «Crear el video» y la pregunta antes de crearlo si el QC lo va a rechazar (REN-04). */
export function avisoSubtitulosRapidosT(t: TraductorEditor, sr: SubtitulosRapidos | null | undefined, idioma: string): { texto: string; confirmar: string | null } | null {
  const escenas = (sr?.escenas ?? []).filter((e) => e.indice >= 0);
  if (!sr || !escenas.length) return null;
  const nums = escenas.map((e) => e.indice + 1);
  const donde = t("qc.dondeEscenas", { n: nums.length, lista: enLista(nums, idioma) });
  const peor = Math.max(...escenas.map((e) => e.cps)).toFixed(1);
  if (!sr.bloquea) return { texto: t("qc.rapidoAviso", { donde, peor }), confirmar: null };
  return { texto: t("qc.rapidoBloquea", { donde, peor, limite: sr.limite }), confirmar: t("qc.rapidoConfirmar", { donde }) };
}

interface EscenaConVoz { indice: number; voz: { voz?: string | null } }

/** «El video mezcla dos voces: Dora y Álex (escena 3).» como `avisoMezclaVoces` de ediciones.ts; null si todas suenan igual. */
export function avisoMezclaVocesT(t: TraductorEditor, escenas: EscenaConVoz[], voces: { elegida: string | null; nombres: Record<string, string> } | null, idioma: string): string | null {
  const con = escenas.filter((e): e is EscenaConVoz & { voz: { voz: string } } => !!e.voz.voz);
  const cuenta = new Map<string, number>();
  for (const e of con) cuenta.set(e.voz.voz, (cuenta.get(e.voz.voz) ?? 0) + 1);
  if (cuenta.size < 2) return null;
  const elegida = voces?.elegida ?? null;
  const nombre = (v: string) => voces?.nombres[v] ?? v;
  const principal = [...cuenta.entries()].sort((a, b) => b[1] - a[1] || Number(b[0] === elegida) - Number(a[0] === elegida))[0]![0];
  const resto = con.filter((e) => e.voz.voz !== principal).map((e) => e.indice + 1);
  const nombres = [principal, ...[...cuenta.keys()].filter((v) => v !== principal)].map(nombre);
  const lista = new Intl.ListFormat(idioma, { style: "long", type: "conjunction" }).format(nombres);
  return t("qc.mezcla", { cuantas: String(cuenta.size), n: cuenta.size, lista, n2: resto.length, escenas: enLista(resto, idioma) });
}
