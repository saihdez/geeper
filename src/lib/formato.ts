/**
 * A11-11: una sola forma de escribir números, duraciones y fechas en la pantalla. Todo pasa por
 * `Intl` con un único idioma (`IDIOMA_FORMATO`): si algún día se prefiere la coma decimal, se cambia
 * aquí y en ningún otro sitio. Sin dependencias de React ni del servidor: sirve en ambos lados.
 */

/** México: punto decimal y coma de miles («1,234.5»), como ya salían las fechas de Cuentas. */
export const IDIOMA_FORMATO = "es-MX";

/**
 * El idioma de la interfaz (docs/PLAN-INGLES.md) cambia las fechas y las palabras («hace 5 min» → «5 min
 * ago»). Lo fijan el servidor en cada pedido (src/i18n/request.ts) y el navegador al pintar
 * (src/i18n/formato-cliente.tsx). Geeper lo usa una persona a la vez: un valor por proceso alcanza.
 */
const LOCALES = { es: IDIOMA_FORMATO, en: "en-US" } as const;
type IdiomaFormato = keyof typeof LOCALES;
let actual: IdiomaFormato = "es";
let enteros = new Intl.NumberFormat(IDIOMA_FORMATO, { maximumFractionDigits: 0 });

export function fijarIdiomaFormato(idioma: string) {
  const nuevo: IdiomaFormato = idioma === "en" ? "en" : "es";
  if (nuevo === actual) return;
  actual = nuevo;
  enteros = new Intl.NumberFormat(LOCALES[actual], { maximumFractionDigits: 0 });
}

/** El locale de Intl para el idioma en uso («es-MX» o «en-US»). */
export const idiomaFormato = (): string => LOCALES[actual];

/** Un número para leer: «1,234», «12.5». `decimales` es el máximo (no rellena con ceros). */
export function numero(n: number, decimales = 0): string {
  if (!Number.isFinite(n)) return "—";
  if (decimales === 0) return enteros.format(n);
  return new Intl.NumberFormat(idiomaFormato(), { maximumFractionDigits: decimales }).format(n);
}

/**
 * Una duración en palabras: «12.3 s», «45 s», «2 min 30 s», «1 h 20 min». Con menos de 10 s lleva
 * un decimal; desde ahí, segundos enteros. Sin dato: «—».
 */
export function segundos(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return "—";
  const t = Math.max(0, s);
  if (t < 10) return `${numero(Math.round(t * 10) / 10, 1)} s`;
  const r = Math.round(t);
  if (r < 60) return `${r} s`;
  if (r < 3600) {
    const m = Math.floor(r / 60);
    const ss = r % 60;
    return ss ? `${m} min ${ss} s` : `${m} min`;
  }
  // Desde dos días se cuenta en días: «1284 h 9 min» no le dice nada a nadie.
  if (r >= 48 * 3600) {
    const d = Math.floor(r / 86400);
    const hh = Math.round((r % 86400) / 3600);
    return hh === 24 ? `${d + 1} d` : hh ? `${d} d ${hh} h` : `${d} d`;
  }
  const h = Math.floor(r / 3600);
  const m = Math.round((r % 3600) / 60);
  return m === 60 ? `${h + 1} h` : m ? `${h} h ${m} min` : `${h} h`;
}

/** Fecha y hora: «21 nov 2026, 3:28 p.m.». */
export function fecha(d: Date | string | number): string {
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "—";
  return x.toLocaleString(idiomaFormato(), { dateStyle: "medium", timeStyle: "short" });
}

/** Sólo la hora: «3:28 p.m.». */
export function hora(d: Date | string | number): string {
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "—";
  return x.toLocaleTimeString(idiomaFormato(), { hour: "numeric", minute: "2-digit" });
}

/** Cuánto hace: «hace un momento», «hace 5 min», «hace 2 h», «ayer» o la fecha si pasó más. */
export function haceCuanto(d: Date | string | number, ahora: number = Date.now()): string {
  const x = new Date(d).getTime();
  if (Number.isNaN(x)) return "—";
  const s = Math.max(0, (ahora - x) / 1000);
  const en = actual === "en";
  if (s < 60) return en ? "just now" : "hace un momento";
  if (s < 3600) return en ? `${Math.floor(s / 60)} min ago` : `hace ${Math.floor(s / 60)} min`;
  if (s < 86_400) return en ? `${Math.floor(s / 3600)} h ago` : `hace ${Math.floor(s / 3600)} h`;
  if (s < 2 * 86_400) return en ? `yesterday, ${hora(x)}` : `ayer, ${hora(x)}`;
  return fecha(x);
}

/** «2», «2 y 5», «2, 4 y 5» (en inglés, «2, 4, and 5»). */
export function enLista(n: number[], idioma = "es"): string {
  return n.length <= 1 ? String(n[0] ?? "") : new Intl.ListFormat(idioma, { style: "long", type: "conjunction" }).format(n.map(String));
}
