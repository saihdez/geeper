/**
 * «Lo que pregunta la gente»: qué se busca, qué se pregunta y qué se está viendo sobre un tema. La idea (contar lo que
 * la gente hace y no lo que dicen los artículos) es de last30days (github.com/mvanhorn/last30days-skill, MIT); el código y
 * las fuentes son propios. Puro: la red y el disco, en servicios/conversacion.ts.
 */
import { llano } from "./memoria";
import type { IdPreset } from "./perfil";

export const IDIOMAS_TEMA = ["es", "en"] as const;
export type IdiomaTema = (typeof IDIOMAS_TEMA)[number];

export interface Busqueda { texto: string; esPregunta: boolean; nueva: boolean }
/** Un comentario con su enlace: lo que se muestra siempre se puede comprobar. */
export interface Pregunta { texto: string; gustas: number; fecha: string; url: string; video: string }
export interface VideoVisto { titulo: string; canal: string; vistas: number; fecha: string; url: string; porDia: number }
export interface IdeaDeGente { titulo: string; gancho: string; responde: string }

export interface Conversacion {
  id: string;
  tema: string;
  idioma: IdiomaTema;
  negocioId: string | null;
  creado: string;
  /** Se vuelve a mirar cada semana. */
  seguir: boolean;
  /** La última vez la hizo Geeper solo. */
  solo: boolean;
  buscan: Busqueda[];
  /** Huellas de todo lo que alguna vez se buscó, para saber qué es nuevo. */
  conocidas: string[];
  preguntan: Pregunta[];
  videos: VideoVisto[];
  /** Lo que no respondió esta vez: se dice en vez de darlo por vacío. */
  sinRespuesta: ("buscador" | "youtube")[];
  ideas?: IdeaDeGente[];
}

export const SEMANA_MS = 7 * 86_400_000;
const DIA_MS = 86_400_000;

/** Temas cortos para empezar con un toque: con una o dos palabras el buscador responde mucho más. */
export const TEMAS_DE: Record<IdPreset, string[]> = {
  restaurante: ["restaurante", "cafetería", "comida saludable"],
  belleza: ["barbería", "uñas", "cabello rizado"],
  tienda: ["tienda en línea", "ropa", "regalos"],
  servicios: ["plomero", "limpieza de casas", "mudanzas"],
  tecnologia: ["inteligencia artificial", "página web", "facturación electrónica"],
  creador: ["crear contenido", "youtube", "tiktok"],
  eventos: ["bodas", "quince años", "fiestas infantiles"],
  organizacion: ["voluntariado", "recaudar fondos", "actividades para la comunidad"],
  personal: ["videos familiares", "cumpleaños", "ideas para regalar"],
  generico: ["emprender", "vender por WhatsApp", "redes sociales"],
};

const VACIAS: Record<IdiomaTema, Set<string>> = {
  es: new Set("que de la el en y los las un una es por para con no se lo como mi me te su del al pero mas si hay esta este cuando donde porque puedo cuanto tengo".split(" ")),
  en: new Set("the a an of to in and is it for on with that this my i you how what why do does can are be your from not so if or have".split(" ")),
};

/** Si un texto está en ese idioma, por sus palabras más comunes. */
export function enIdioma(texto: string, idioma: IdiomaTema): boolean {
  const p = llano(texto).split(" ").filter(Boolean);
  return p.length > 0 && p.filter((x) => VACIAS[idioma].has(x)).length >= Math.max(1, p.length * 0.18);
}

/** Las raíces del tema: «pasteles» y «pastel» cuentan como lo mismo. */
export const raices = (tema: string): string[] => llano(tema).split(" ").filter((p) => p.length > 2 && !VACIAS.es.has(p) && !VACIAS.en.has(p)).map((p) => p.slice(0, 5));
export function hablaDe(texto: string, tema: string): boolean {
  const palabras = llano(texto).split(" ");
  return raices(tema).some((r) => palabras.some((p) => p.startsWith(r)));
}

/** Lo que se le escribe al buscador para que complete. Con un tema largo casi no responde: se prueba también lo principal. */
export function semillas(tema: string, idioma: IdiomaTema): string[] {
  const t = tema.trim().toLowerCase();
  return idioma === "en"
    ? [t, `how to ${t}`, `why ${t}`, `${t} for`, `${t} vs`, `how much ${t}`]
    : [t, `como ${t}`, `por que ${t}`, `${t} para`, `${t} precio`, `cuanto cuesta ${t}`];
}
export const temaCorto = (tema: string): string | null => {
  const p = tema.trim().split(/\s+/);
  return p.length > 1 ? (p.find((x) => raices(x).length) ?? null) : null;
};

const EMPIEZA_PREGUNTA = /^(como|que|cual|cuales|cuanto|cuanta|cuantos|cuando|donde|por que|para que|quien|how|what|why|which|when|where|who|can|is|are|does) /;
/** Lo que no da para un video: cómo se escribe la palabra, dibujos, o un local cercano. */
const NO_SIRVE = /\b(escrib\w+|se dice|en ingles|significa|dibuj\w+|letra|foami|cerca|por porque|near me|spell\w*|meaning|drawing|lyrics|in spanish)\b/;
/** «difusor cabello rizado precio» y «precio difusor para cabello rizado» son lo mismo. */
const huella = (t: string) => llano(t).split(" ").filter((p) => p.length > 2 && !VACIAS.es.has(p) && !VACIAS.en.has(p)).map((p) => p.slice(0, 6)).sort().join(" ");

const PRECIO = /\b(precios?|cuestan?|valen?|cost|price|how much)\b/;
const A_LA_VISTA = 24;
const DE_PRECIO = 5;

/**
 * Las búsquedas en una sola lista, tomando una de cada semilla por turno: sin repetir, las preguntas primero y, entre ellas, las nuevas.
 * `conocidas` son las huellas de todo lo visto antes; se devuelven sumadas, para que algo que va y viene no cuente como nuevo.
 */
export function ordenarBusquedas(listas: string[][], tema: string, antes: string[] | null): { buscan: Busqueda[]; conocidas: string[] } {
  const vistas = new Set([huella(tema)]);
  const conocidas = new Set(antes);
  let precios = 0;
  const todas = Array.from({ length: Math.max(0, ...listas.map((l) => l.length)) }, (_, i) => listas.flatMap((l) => l.slice(i, i + 1))).flat()
    .map((t) => t.trim())
    .filter((t) => t.length <= 80 && hablaDe(t, tema) && !NO_SIRVE.test(llano(t)) && !vistas.has(huella(t)) && Boolean(vistas.add(huella(t))))
    .map((texto) => ({ texto, esPregunta: EMPIEZA_PREGUNTA.test(llano(texto)), nueva: !!antes && !conocidas.has(huella(texto)) }));
  return {
    // El buscador completa decenas de precios de tiendas: con unos pocos basta.
    buscan: todas.filter((b) => !PRECIO.test(llano(b.texto)) || ++precios <= DE_PRECIO)
      .sort((a, b) => Number(b.esPregunta) - Number(a.esPregunta) || Number(b.nueva) - Number(a.nueva)).slice(0, A_LA_VISTA),
    conocidas: [...new Set([...conocidas, ...todas.map((b) => huella(b.texto))])].slice(-400),
  };
}

export interface ComentarioCrudo { id?: string; text?: string; like_count?: number | null; timestamp?: number; author_is_uploader?: boolean }
export interface VideoCrudo {
  id?: string; title?: string; channel?: string; uploader?: string; view_count?: number; upload_date?: string; language?: string | null; is_live?: boolean;
  comments?: ComentarioCrudo[] | null;
}

/** Una duda que alguien del oficio puede contestar, no un saludo ni una pregunta para el autor del video. */
const DUDA = /\b(como (se|puedo|hago|hacer|hacen|le hago|quito|evito|puede)|cuant[oa]s? (cuesta|vale|cobra|cobran|cobro|tiempo|dura|sale|es|veces|dias)|(donde|en donde) (compro|compras|consigo|puedo|venden|se)|que \w+ (estas|usas|usaste|recomiendas|es mejor)|con cuant[oa]s|que (hago|recomiendas?|me recomiendas?|pasa si|necesito|producto|productos|marca|crema|diferencia|puedo|debo|usas|usaste)|cual (es|sirve|seria|me|recomiendas?)|por que (se|no|me|mi)|se puede|puedo|podria|sirve|funciona|es (bueno|malo|normal|necesario|mejor)|how (do|can|much|long|often)|what (is|do|should|kind)|where (can|do)|why (is|do|does)|can i|does it|should i)\b/;
/** Lo que es para el autor, o pide otra cosa. */
const PARA_EL_AUTOR = /\b(saluda\w*|mandar? un saludo|colaboracion|capitulos?|serie|guia|siguiente video|subes?|suban|suscri\w+|shout ?out|episode|subscribe)\b/;

/** La frase de un comentario que pregunta algo útil, tal cual se escribió; null si no hay. */
export function dudaDe(comentario: string, idioma: IdiomaTema): string | null {
  if (/https?:/.test(comentario)) return null;
  const frases = comentario.replace(/\s+/g, " ").match(/[^.!?¿¡]*¿?[^.!?¿]*\?/g) ?? [];
  for (const f of frases) {
    const t = f.replace(/^[^\p{L}¿@]+/u, "").trim();
    const l = llano(t);
    if (t.length >= 25 && t.length <= 240 && !/@|\d:\d\d/.test(t) && DUDA.test(l) && !PARA_EL_AUTOR.test(l) && enIdioma(t, idioma)) return t;
  }
  return null;
}

const fechaDe = (d: string | undefined) => (/^\d{8}$/.test(d ?? "") ? `${d!.slice(0, 4)}-${d!.slice(4, 6)}-${d!.slice(6)}` : null);

/** Sólo los del idioma pedido: YouTube traduce los títulos, así que manda el idioma en que se habla. */
const delIdioma = (v: VideoCrudo, idioma: IdiomaTema) => (v.language ? v.language.toLowerCase().startsWith(idioma) : enIdioma(v.title ?? "", idioma));

export function preguntasDe(videos: VideoCrudo[], tema: string, idioma: IdiomaTema, ahora: number): Pregunta[] {
  const vistas = new Set<string>();
  /** Pesa lo que otros apoyaron, que nombre el tema y, a igual apoyo, lo más nuevo. */
  const peso = (p: Pregunta) => Math.log1p(p.gustas) * 2 + (hablaDe(p.texto, tema) ? 3 : 0) - (ahora - Date.parse(p.fecha)) / (90 * DIA_MS);
  return videos
    .filter((v) => v.id && delIdioma(v, idioma))
    .flatMap((v) => (v.comments ?? []).flatMap((c): Pregunta[] => {
      const texto = dudaDe(c.text ?? "", idioma);
      if (!texto || c.author_is_uploader || !c.timestamp || ahora - c.timestamp * 1000 > 365 * DIA_MS || vistas.has(llano(texto))) return [];
      vistas.add(llano(texto));
      const url = `https://www.youtube.com/watch?v=${v.id}${c.id ? `&lc=${encodeURIComponent(c.id)}` : ""}`;
      return [{ texto, gustas: c.like_count ?? 0, fecha: new Date(c.timestamp * 1000).toISOString().slice(0, 10), url, video: v.title ?? "" }];
    }))
    .sort((a, b) => peso(b) - peso(a))
    .slice(0, 12);
}

/** Los que más vistas suman por día desde que salieron: así uno nuevo no pierde contra uno viejo. */
export function videosVistos(videos: VideoCrudo[], tema: string, idioma: IdiomaTema, ahora: number): VideoVisto[] {
  const titulos = new Set<string>();
  return videos
    .flatMap((v): VideoVisto[] => {
      const fecha = fechaDe(v.upload_date);
      if (!v.id || !fecha || !v.view_count || v.is_live || !delIdioma(v, idioma) || !hablaDe(v.title ?? "", tema)) return [];
      const dias = Math.max(1, (ahora - Date.parse(fecha)) / DIA_MS);
      return [{ titulo: v.title!, canal: v.channel ?? v.uploader ?? "", vistas: v.view_count, fecha, url: `https://www.youtube.com/watch?v=${v.id}`, porDia: Math.round(v.view_count / dias) }];
    })
    .sort((a, b) => b.porDia - a.porDia)
    // Hay canales que suben el mismo título muchas veces.
    .filter((v) => !titulos.has(llano(v.titulo)) && Boolean(titulos.add(llano(v.titulo))))
    .slice(0, 6);
}

/** El primero que lleva una semana sin mirarse. */
export const temaQueToca = (lista: Conversacion[], ahora: number): Conversacion | null =>
  lista.filter((c) => c.seguir && ahora - Date.parse(c.creado) >= SEMANA_MS).sort((a, b) => a.creado.localeCompare(b.creado))[0] ?? null;

const cifras = (t: string) => t.match(/\d+(?:[.,]\d+)*/g) ?? [];
/** Fuera las ideas sin una pregunta real detrás o con cifras que nadie dio. */
export function ideasConBase(ideas: { titulo: string; gancho: string; n: number }[], base: string[], sabido = ""): IdeaDeGente[] {
  const dadas = new Set(cifras(`${base.join("\n")}\n${sabido}`));
  return ideas.flatMap(({ titulo, gancho, n }) => {
    const responde = base[n - 1];
    return responde && titulo && gancho && titulo.length <= 120 && gancho.length <= 220 && cifras(`${titulo} ${gancho}`).every((c) => dadas.has(c)) ? [{ titulo, gancho, responde }] : [];
  }).slice(0, 5);
}
