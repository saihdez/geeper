/**
 * «Qué funciona»: qué tienen en común los videos que destacan en las cuentas que la marca sigue (y en las suyas).
 * Pura: sin disco ni red (referentes-disco.ts guarda, servicios/referentes.ts lee las redes). DECISIONES.md §141.
 *
 * De soyenriquerocha/matriz-viralidad (MIT, © 2026 Enrique Rocha) salen el método y sus reglas: cada video se
 * compara con la mediana de su propia cuenta, sin dato no es cero, menos de 5 videos no prueban nada y una
 * estimación nunca es una promesa. Se cambió la medida del grupo: la mediana del grupo casi nunca se aleja de 1
 * (0 de 9 grupos con 196 videos reales), así que se mira cuántos destacan frente a lo normal.
 */
import { z } from "zod";
import { mediana } from "./anuncios/espia";
import { llano } from "./memoria";

export const REDES_REFERENTE = ["youtube", "tiktok", "instagram"] as const;
export const MAX_CUENTAS = 8;
/** Un video «destaca» desde esta cantidad de veces lo normal de su cuenta. */
export const DESTACA = 1.5;
/** Con menos videos medidos en una cuenta no se sabe qué es lo normal en ella. */
export const MINIMO_CUENTA = 5;
/** Con menos videos no se afirma nada de una forma de hacerlos. */
export const MINIMO_PATRON = 5;
/** Con menos videos en total todavía no se compara. */
export const MINIMO_TOTAL = 20;
/** Un video más nuevo todavía está juntando vistas. */
const DIAS_MADURO = 7;
/** Desde esta parte de los videos, algo ya lo hacen todos. */
const MUY_USADO = 0.3;
/** Palabras seguidas iguales que ya son copiar. */
export const PALABRAS_COPIA = 5;

export const Pieza = z.object({
  url: z.string().max(600),
  texto: z.string().max(400),
  /** Vistas o «me gusta», según la red; null = la red no lo da. */
  valor: z.number().nullable(),
  /** Segundos Unix. */
  fecha: z.number().nullable(),
  duracion: z.number().nullable(),
});
export type Pieza = z.infer<typeof Pieza>;

export const CuentaReferente = z.object({
  red: z.enum(REDES_REFERENTE),
  /** Lo que se le pasa al lector (la dirección o, en Instagram, el usuario). */
  url: z.string().max(300),
  nombre: z.string().max(80),
  leida: z.string().nullable().default(null),
  error: z.string().max(400).default(""),
  piezas: z.array(Pieza).max(60).default([]),
});
export type CuentaReferente = z.infer<typeof CuentaReferente>;

export const TIPOS_PREGUNTA = ["pregunta", "pedido"] as const;
export const PreguntaGente = z.object({ texto: z.string().max(240), tipo: z.enum(TIPOS_PREGUNTA), meGusta: z.number(), url: z.string().max(600) });
export type PreguntaGente = z.infer<typeof PreguntaGente>;

export const Referentes = z.object({
  version: z.literal(1).default(1),
  cuentas: z.array(CuentaReferente).max(MAX_CUENTAS).default([]),
  /** Los videos publicados de la marca, copiados aquí en cada lectura. */
  propias: z.array(Pieza.extend({ cuenta: z.string().max(120) })).max(500).default([]),
  preguntas: z.array(PreguntaGente).max(40).default([]),
  /** Última lectura terminada. */
  medido: z.string().nullable().default(null),
  /** Cuándo empezó la lectura en curso. */
  leyendo: z.string().nullable().default(null),
  /** Cómo estaba cada patrón en la última lectura, para decir qué cambió. */
  antes: z.object({ cuentas: z.string(), estados: z.record(z.string(), z.string()) }).nullable().default(null),
  cambios: z.object({ cuando: z.string(), suben: z.array(z.string()), bajan: z.array(z.string()) }).nullable().default(null),
});
export type Referentes = z.infer<typeof Referentes>;
export const sinReferentes = (): Referentes => Referentes.parse({});

// ── Cómo es cada video ──────────────────────────────────────────────────────────────────────────────

export const COMIENZOS = ["pregunta", "confesion", "advertencia", "lista", "promesa", "contraste", "historia", "numero"] as const;
export type Comienzo = (typeof COMIENZOS)[number];
export const LARGOS = ["corto", "medio", "largo", "extenso"] as const;
export type Largo = (typeof LARGOS)[number];
export const PEDIDOS = ["comentar", "guardar", "seguir", "enlace", "nada"] as const;
export type Pide = (typeof PEDIDOS)[number];

/** Gana la primera que coincide, sobre el texto sin acentos ni signos. En español e inglés. */
const FORMAS: [Exclude<Comienzo, "pregunta">, RegExp][] = [
  ["confesion", /\b(me equivoque|mi (peor )?error|fracase|confieso|me arrepiento|perdi (todo|mi|\d)|renuncie|i was wrong|my (biggest )?mistake|i (failed|quit|regret))\b/],
  ["advertencia", /\b(no hagas|no compres|no uses|evita|cuidado|deja de|dejen de|nunca (hagas|uses|compres)|errores?|stop|don t|avoid|never|mistakes?|warning)\b/],
  ["lista", /^(los |las |the |estas? |estos |top )?\d{1,2} (?!anos|dias|horas|minutos|segundos|meses|semanas|years|days|hours|minutes|seconds|months|weeks|millones|mil\b|million)[a-z]{3,}|^top \d/],
  ["promesa", /\b(como|asi (se|es|puedes|de)|aprende|te enseno|guia|trucos?|tips?|tutorial|paso a paso|how to|here s how|learn|guide|hacks?)\b/],
  ["contraste", /\b(vs|versus|en vez de|en lugar de|antes y despues|no es .+ es|todos .+ (pero|nadie)|nadie te|instead of|before and after|nobody|everyone .+ but)\b/],
  ["historia", /^(cuando|un dia|hace \d|la historia|mi historia|esta (mujer|persona|chica)|este (hombre|chico|senor)|when|one day|the story|my story|this (man|woman|guy))\b/],
  ["numero", /\d/],
];

/** La primera frase, sin etiquetas (#) ni menciones. */
export function primeraFrase(texto: string): string {
  const limpio = texto.replace(/[#@][\p{L}\p{N}_.]+/gu, " ").replace(/\s*\n[\s\S]*$/, "").trim();
  return (/^[\s\S]*?[.!?…]+(?=\s|$)/.exec(limpio)?.[0] ?? limpio).replace(/\s+/g, " ").trim();
}

/** Cómo empieza; null si no se parece a ninguna forma conocida (no se adivina). */
export function comienzoDe(texto: string): Comienzo | null {
  const frase = primeraFrase(texto);
  if (/[?¿]/.test(frase)) return "pregunta";
  const t = llano(frase);
  return FORMAS.find(([, re]) => re.test(t))?.[0] ?? null;
}

export const largoDe = (s: number | null): Largo | null => (!s || s <= 0 ? null : s <= 15 ? "corto" : s <= 30 ? "medio" : s <= 60 ? "largo" : "extenso");

/** Qué le pide a la gente en el texto de la publicación. YouTube sólo da el título: ahí no se sabe. */
export function pideDe(texto: string, red: string): Pide | null {
  if (red === "youtube" || !texto.trim()) return null;
  const t = llano(texto);
  if (/\b(comenta|comentame|comentarios?|escribeme|etiqueta a|comment|tag (a|someone))\b/.test(t)) return "comentar";
  if (/\b(guarda|guardalo|guardate|save this|save it)\b/.test(t)) return "guardar";
  if (/\b(sigueme|siguenos|sigue (la|esta) cuenta|follow (me|us|for))\b/.test(t)) return "seguir";
  if (/\b(link|enlace|bio|perfil|whatsapp|descarga|registrate|visita|shop now|sign up)\b/.test(t)) return "enlace";
  return "nada";
}

// ── Las cuentas ─────────────────────────────────────────────────────────────────────────────────────

export interface Medida {
  cuenta: string;
  red: string;
  propia: boolean;
  url: string;
  texto: string;
  valor: number;
  /** Cuántas veces lo normal de su cuenta. */
  veces: number;
  rasgos: { comienzo: Comienzo | null; largo: Largo | null; pide: Pide | null };
}

interface Grupo { cuenta: string; red: string; propia: boolean; piezas: Pieza[] }

function gruposDe(r: Referentes): Grupo[] {
  const propias = new Map<string, Pieza[]>();
  for (const p of r.propias) propias.set(p.cuenta, [...(propias.get(p.cuenta) ?? []), p]);
  return [
    ...r.cuentas.map((c) => ({ cuenta: c.nombre, red: c.red, propia: false, piezas: c.piezas })),
    ...[...propias].map(([cuenta, piezas]) => ({ cuenta, red: cuenta.split(" · ")[0]!.toLowerCase(), propia: true, piezas })),
  ];
}

/** Cada video contra la mediana de su cuenta. Fuera: los que no tienen cifra y los de la última semana. */
export function medir(r: Referentes, ahora: number): Medida[] {
  const limite = ahora / 1000 - DIAS_MADURO * 86_400;
  return gruposDe(r).flatMap((g) => {
    const utiles = g.piezas.filter((p): p is Pieza & { valor: number } => p.valor !== null && (p.fecha === null || p.fecha <= limite));
    const normal = mediana(utiles.map((p) => p.valor));
    if (utiles.length < MINIMO_CUENTA || normal <= 0) return [];
    return utiles.map((p) => ({
      cuenta: g.cuenta, red: g.red, propia: g.propia, url: p.url, texto: p.texto, valor: p.valor, veces: Math.round((p.valor / normal) * 10) / 10,
      rasgos: { comienzo: comienzoDe(p.texto), largo: largoDe(p.duracion), pide: pideDe(p.texto, g.red) },
    }));
  });
}

export const RASGOS = ["comienzo", "largo", "pide"] as const;
export type Rasgo = (typeof RASGOS)[number];
/** oportunidad: funciona y pocos lo hacen · comun: funciona y ya lo hacen muchos · dejar: destaca menos que lo normal. */
export type EstadoPatron = "oportunidad" | "comun" | "dejar" | "parejo" | "pocos";

export interface Patron {
  rasgo: Rasgo;
  valor: string;
  videos: number;
  destacan: number;
  cuentas: number;
  /** De cada 10 videos así, cuántos destacan; y lo normal en estas cuentas. */
  deCada10: number;
  normal10: number;
  estado: EstadoPatron;
}

/** Entre qué valores está de verdad una proporción (Wilson, 95 % de cada lado): con pocos videos, muy abierto. */
function margen(k: number, n: number): [number, number] {
  const z = 1.645;
  const p = k / n;
  const centro = p + (z * z) / (2 * n);
  const ancho = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  const base = 1 + (z * z) / n;
  return [(centro - ancho) / base, (centro + ancho) / base];
}

const diez = (x: number) => Math.round(x * 10);
const ORDEN: EstadoPatron[] = ["oportunidad", "comun", "dejar", "parejo", "pocos"];

export function patrones(medidas: Medida[]): Patron[] {
  const cuantasCuentas = new Set(medidas.map((m) => m.cuenta)).size;
  return RASGOS.flatMap((rasgo) => {
    const conDato = rasgo === "comienzo" ? medidas : medidas.filter((m) => m.rasgos[rasgo] !== null);
    if (!conDato.length) return [];
    const normal = conDato.filter((m) => m.veces >= DESTACA).length / conDato.length;
    const grupos = new Map<string, Medida[]>();
    for (const m of conDato) if (m.rasgos[rasgo]) grupos.set(m.rasgos[rasgo], [...(grupos.get(m.rasgos[rasgo]) ?? []), m]);
    return [...grupos].map(([valor, l]): Patron => {
      const destacan = l.filter((m) => m.veces >= DESTACA).length;
      const cuentas = new Set(l.map((m) => m.cuenta)).size;
      const [bajo, alto] = margen(destacan, l.length);
      // Si todo sale de una sola cuenta, puede ser cosa de esa cuenta.
      const prueba = medidas.length >= MINIMO_TOTAL && l.length >= MINIMO_PATRON && (cuentas > 1 || cuantasCuentas === 1);
      const estado = !prueba ? "pocos" : bajo > normal ? (l.length / conDato.length >= MUY_USADO ? "comun" : "oportunidad") : alto < normal ? "dejar" : "parejo";
      return { rasgo, valor, videos: l.length, destacan, cuentas, deCada10: diez(destacan / l.length), normal10: diez(normal), estado };
    });
  }).sort((a, b) => ORDEN.indexOf(a.estado) - ORDEN.indexOf(b.estado) || b.destacan / b.videos - a.destacan / a.videos);
}

/** Los que más se salieron de lo normal, sin que una cuenta tape a las demás (hasta 3 de cada una). */
export function losQueDestacan(medidas: Medida[], max = 12): Medida[] {
  const van = new Map<string, number>();
  return medidas
    .filter((m) => m.veces >= DESTACA)
    .sort((a, b) => b.veces - a.veces)
    .filter((m) => { const n = van.get(m.cuenta) ?? 0; van.set(m.cuenta, n + 1); return n < 3; })
    .slice(0, max);
}

// ── Comprobar un comienzo propio ────────────────────────────────────────────────────────────────────

const enPalabras = (s: string) => llano(s).split(" ").filter(Boolean);

/** El video del que se copiaron `PALABRAS_COPIA` palabras seguidas o más; null si no se copió. */
export function copiaDe<T extends { texto: string }>(texto: string, otros: T[]): T | null {
  const p = enPalabras(texto);
  const trozos = p.slice(0, Math.max(0, p.length - PALABRAS_COPIA + 1)).map((_, i) => ` ${p.slice(i, i + PALABRAS_COPIA).join(" ")} `);
  return (trozos.length && otros.find((o) => { const t = ` ${enPalabras(o.texto).join(" ")} `; return trozos.some((x) => t.includes(x)); })) || null;
}

export interface Comprobacion {
  /** Nunca es una promesa: sólo dice a qué se parece. */
  nivel: "bien" | "normal" | "flojo" | "sinDatos";
  comienzo: Comienzo | null;
  largo: Largo | null;
  apoyo: Patron[];
  ejemplos: Medida[];
  copia: Medida | null;
}

export function comprobar(texto: string, duracion: number | null, medidas: Medida[]): Comprobacion {
  const comienzo = comienzoDe(texto);
  const largo = largoDe(duracion);
  const apoyo = patrones(medidas).filter((p) => (p.rasgo === "comienzo" && p.valor === comienzo) || (p.rasgo === "largo" && p.valor === largo));
  const con = (...e: EstadoPatron[]) => apoyo.some((p) => e.includes(p.estado));
  const nivel = con("dejar") ? "flojo" : con("oportunidad", "comun") ? "bien" : con("parejo") ? "normal" : "sinDatos";
  const ejemplos = comienzo ? medidas.filter((m) => !m.propia && m.rasgos.comienzo === comienzo && m.veces >= DESTACA).sort((a, b) => b.veces - a.veces).slice(0, 3) : [];
  return { nivel, comienzo, largo, apoyo, ejemplos, copia: copiaDe(texto, medidas.filter((m) => !m.propia)) };
}

// ── Qué cambió desde la última lectura ──────────────────────────────────────────────────────────────

const clave = (p: Pick<Patron, "rasgo" | "valor">) => `${p.rasgo}.${p.valor}`;
const BUENOS = new Set<string>(["oportunidad", "comun"]);
/** Lo que cambió se sigue mostrando una semana, aunque se vuelva a leer antes. */
export const VER_CAMBIOS_MS = 7 * 86_400_000;

/** Compara con la lectura anterior, sólo si eran las mismas cuentas: sumar una cambia todo sin que nada pasara. */
export function conCambios(r: Referentes, ahora: number): Referentes {
  const lista = patrones(medir(r, ahora));
  const cuentas = r.cuentas.filter((c) => c.piezas.length).map((c) => c.url).sort().join(" ");
  const estados = Object.fromEntries(lista.map((p) => [clave(p), p.estado]));
  const viejos = r.antes?.cuentas === cuentas ? r.antes.estados : null;
  const suben = viejos ? lista.filter((p) => BUENOS.has(p.estado) && viejos[clave(p)] && !BUENOS.has(viejos[clave(p)]!)).map(clave) : [];
  const bajan = viejos ? Object.keys(viejos).filter((k) => BUENOS.has(viejos[k]!) && !BUENOS.has(estados[k] ?? "")) : [];
  const vigente = r.cambios && ahora - Date.parse(r.cambios.cuando) < VER_CAMBIOS_MS ? r.cambios : null;
  return { ...r, antes: { cuentas, estados }, cambios: suben.length || bajan.length ? { cuando: new Date(ahora).toISOString(), suben, bajan } : viejos ? vigente : null };
}

// ── Lo que pregunta la gente ────────────────────────────────────────────────────────────────────────

/** Un pedido claro («haz uno de…»). */
const PIDE_VIDEO = /\b(haz (un|una|uno|otro|mas)|hagan (un|una|uno)|podrias (hacer|explicar|mostrar)|puedes (hacer|explicar|mostrar)|sube (un|una|mas)|quiero (ver|saber)|me gustaria (ver|saber)|falta(ria)? (un|una|explicar)|can you (make|do|show|explain)|please (make|do|show)|do (a|one) (video|on)|make (a|one) (video|on))\b/;
const DUDA = /\b(como|cual|cuales|cuanto (cuesta|vale|cobra|cobran|cobro|gana|tarda|tiempo|dura|sale|es|hay|se)|cuanta|cuantos|cuantas|donde|cuando|por que|para que|sirve|se puede|funciona|how|what|which|where|when|why|does|can i|is there)\b/;

export interface Comentario { texto: string; meGusta: number; url: string; delAutor?: boolean }

/** Las preguntas y los pedidos, sin quién los escribió ni datos de contacto, de los más apoyados a los menos. */
export function preguntasDe(comentarios: Comentario[], max = 30): PreguntaGente[] {
  const vistos = new Set<string>();
  return comentarios.flatMap((c): PreguntaGente[] => {
    const texto = c.texto.replace(/@[\p{L}\p{N}_.-]+/gu, " ").replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
    const t = llano(texto);
    if (c.delAutor || texto.length < 15 || texto.length > 240 || t.split(" ").length < 4 || vistos.has(t)) return [];
    if (/https?:|www\.|\S@\S|(?:\d[\s().-]?){7,}/i.test(c.texto.replace(/(^|\s)@[\p{L}\p{N}_.-]+/gu, " "))) return [];
    const tipo = PIDE_VIDEO.test(t) ? "pedido" : /\?/.test(texto) && DUDA.test(t) ? "pregunta" : null;
    if (!tipo) return [];
    vistos.add(t);
    return [{ texto, tipo, meGusta: Math.max(0, Math.floor(c.meGusta) || 0), url: c.url }];
  }).sort((a, b) => b.meGusta - a.meGusta).slice(0, max);
}

// ── Lo que recibe la IA ─────────────────────────────────────────────────────────────────────────────

const EN_PALABRAS: Record<string, string> = {
  "comienzo.pregunta": "empezar con una pregunta", "comienzo.confesion": "empezar admitiendo un error propio", "comienzo.advertencia": "empezar con una advertencia o un error común",
  "comienzo.lista": "empezar anunciando una lista con su número", "comienzo.promesa": "empezar diciendo qué se va a aprender", "comienzo.contraste": "empezar comparando dos cosas",
  "comienzo.historia": "empezar en medio de una historia", "comienzo.numero": "empezar con una cifra",
  "largo.corto": "durar hasta 15 segundos", "largo.medio": "durar de 16 a 30 segundos", "largo.largo": "durar de 31 a 60 segundos", "largo.extenso": "durar más de un minuto",
  "pide.comentar": "pedir un comentario", "pide.guardar": "pedir que lo guarden", "pide.seguir": "pedir que sigan la cuenta", "pide.enlace": "mandar a un enlace", "pide.nada": "no pedir nada",
};

/** Sólo las formas, con nuestras palabras: nunca títulos ni nombres de otras cuentas. null si no hay nada probado. */
export function paraLaIA(r: Referentes, ahora: number): { datos: Record<string, string[]>; regla: string } | null {
  const lista = patrones(medir(r, ahora));
  const decir = (...e: EstadoPatron[]) => lista.filter((p) => e.includes(p.estado)).map((p) => EN_PALABRAS[clave(p)]!);
  const si = decir("oportunidad", "comun");
  const no = decir("dejar");
  if (!si.length && !no.length) return null;
  return {
    datos: { ...(si.length ? { en_su_rubro_funciona: si } : {}), ...(no.length ? { en_su_rubro_no_funciona: no } : {}) },
    regla: "«en_su_rubro_funciona» y «en_su_rubro_no_funciona» salen de medir videos del mismo rubro: prefiere lo primero y evita lo segundo cuando le quede bien al tema, sin forzarlo ni inventar cifras o historias para cumplirlo.",
  };
}
