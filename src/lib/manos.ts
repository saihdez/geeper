/**
 * Las «manos» del asistente: lo que puede hacer por la persona desde cualquier página, no sólo decirle adónde ir.
 *
 * Cada mano es una acción que Geeper ya tiene (crear un video, traducirlo, publicarlo, crear una web, instalar una
 * app…): la ejecuta `src/app/api/asistente/manos-servidor.ts` llamando a la misma ruta de la API que usa el botón de su página, así que
 * valida y encola igual. Este archivo es puro (sin disco ni base): la lista, cómo se reconoce un pedido sin IA
 * (también varios pasos encadenados: «crea un video sobre X, tradúcelo al inglés y publícalo») y cómo se arma cada
 * paso para mostrarlo antes de hacerlo. Nada corre sin el «sí» de la persona; publicar pide un segundo «sí».
 */
import type { LugarFoto } from "./foto-video";
import { z } from "zod";
import accionesEs from "../../mensajes/es/acciones.json";
import { ACCIONES_FOTO } from "./acciones-foto";
import type { Giro } from "./clientes";
import type { IdDestino } from "./destinos";

export type Datos = Record<string, string>;

export interface Campo {
  clave: string;
  etiqueta: string;
  /** «archivo»: se elige en la tarjeta y viaja con el paso (en `datos` queda sólo su nombre). */
  tipo: "texto" | "largo" | "enlace" | "opcion" | "archivo" | "fecha" | "hora";
  opciones?: { valor: string; etiqueta: string }[];
  /** Las opciones salen del catálogo del servidor (voces, estilos de avatar…). */
  opcionesDe?: string;
  /** Para «archivo»: qué se puede subir. */
  acepta?: "imagen" | "audio";
  requerido?: boolean;
  /** Obligatorio sólo si se completó este otro campo (p. ej. el permiso cuando se sube una foto). */
  requeridoSi?: string;
}

/** Lo que el servidor sabe y el reconocedor necesita: apps de Media y cuentas conectadas para publicar. */
export interface Catalogo {
  apps: { id: string; nombre: string }[];
  /** `privacidad`: con la que publica esa cuenta si no se pide otra. */
  cuentas: { id?: string; red: string; nombre: string; privacidad?: string; huella?: string; pie?: string }[];
  /** Listas que sólo conoce el servidor, por nombre (`Campo.opcionesDe`). */
  opciones?: Record<string, { valor: string; etiqueta: string }[]>;
}

export interface Mano {
  id: string;
  titulo: string;
  /** Qué hace, para la IA y para el mapa de la plataforma. */
  que: string;
  /** Dónde vive lo que hace («video» = una herramienta dentro de un video). */
  destino: IdDestino | "video";
  campos: (c: Catalogo) => Campo[];
  /** Trabaja sobre un video: el abierto o el que dejó un paso anterior. */
  usaProyecto?: boolean;
  /** Lo que dice su tarjeta en el chat, si `que` (que también lee la IA) es muy largo. */
  breve?: string;
  /** Usa la tarjeta de video (va a la cola, un trabajo a la vez). */
  tarjeta: boolean;
  tarda?: string;
  /** Lo hace la página (pasarle el pedido a otra IA de Geeper), no el servidor. */
  cliente?: boolean;
  /** Pide un segundo «sí» con este texto (publicar a la vista de otros). */
  aparte?: (d: Datos, c: Catalogo) => string;
  resumen: (d: Datos, c: Catalogo) => string;
  /** Reconoce un pedido sin IA: los datos que sacó, o null si no es esto. `t` va normalizado; `original`, como lo escribió. */
  reconocer?: (t: string, original: string, c: Catalogo, x: { hayVideo: boolean }) => Datos | null;
}

// ---- Ayudas para reconocer ---------------------------------------------------------------------------

export const normalizar = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9:/.ñ ]+/g, " ").replace(/\s+/g, " ").trim();

const CREAR = /\b(crea|creame|crear|haz|hazme|hacer|genera|generame|generar|arma|armame|prepara|preparame|quiero|necesito|dame|disena|disename|monta|montame|construye|construyeme)\b/;
const URL = /https?:\/\/\S+/i;

/** Lo que va después de «sobre», «acerca de», «de», «para»… (en el texto original, para no perder tildes ni mayúsculas). */
function despuesDe(original: string, marcas: RegExp): string | null {
  const m = marcas.exec(original);
  if (!m) return null;
  const resto = original.slice(m.index + m[0].length).replace(/^[\s:«"']+|[\s.»"'!?]+$/g, "").trim();
  return resto.length >= 2 ? resto : null;
}

const IDIOMAS: [RegExp, string][] = [
  [/\b(ingles|english)\b/, "en"],
  [/\b(portugues|brasil)\b/, "pt"],
  [/\b(frances|francia)\b/, "fr"],
  [/\b(italiano|italia)\b/, "it"],
  [/\b(espanol|castellano)\b/, "es"],
];
const NOMBRE_IDIOMA: Datos = { en: "inglés", pt: "portugués", fr: "francés", it: "italiano", es: "español" };

const ANIMOS: [RegExp, string][] = [
  [/\b(alegre|animada|feliz|energica|movida|pop)\b/, "upbeat"],
  [/\b(tranquila|calma|calmada|suave|relajante|serena)\b/, "calm"],
  [/\blo ?fi\b/, "lofi"],
  [/\b(epica|cine|cinematografica|grandiosa)\b/, "cinematic"],
  [/\b(suspenso|dramatica|oscura|tension)\b/, "dramatic"],
  [/\b(corporativa|empresa|profesional|seria)\b/, "corporate"],
  [/\b(divertida|juguetona|graciosa|chistosa)\b/, "playful"],
  [/\b(romantica|amor|emotiva)\b/, "romantic"],
];
const NOMBRE_ANIMO: Datos = { upbeat: "alegre", calm: "tranquila", lofi: "lofi", cinematic: "épica", dramatic: "de suspenso", corporate: "profesional", playful: "divertida", romantic: "romántica" };

const REDES: [RegExp, string][] = [
  [/\byou ?tube\b|\bshorts\b/, "youtube"],
  [/\btik ?tok\b/, "tiktok"],
  [/\binstagram\b|\breels?\b|\binsta\b/, "instagram"],
  [/\bfacebook\b|\bface\b/, "facebook"],
  [/\b(twitter|x\.com)\b/, "x"],
  [/\blinked ?in\b/, "linkedin"],
  [/\bthreads\b/, "threads"],
  [/\bpinterest\b/, "pinterest"],
  [/\bbluesky\b/, "bluesky"],
];

/** Cómo se llama cada tipo de «Clientes posibles» en la tarjeta, y cómo lo dice la gente. */
const NOMBRES_GIRO: Record<Giro, string> = {
  belleza: "Salones y barberías", restaurantes: "Restaurantes", cafes: "Cafeterías y panaderías", abarrotes: "Pulperías, súper y carnicerías", ferreterias: "Ferreterías",
  ropa: "Ropa, calzado y joyerías", salud: "Clínicas y dentistas", mascotas: "Veterinarias y mascotas", gimnasios: "Gimnasios", hoteles: "Hoteles y hospedajes",
  talleres: "Talleres mecánicos", profesionales: "Abogados, contadores y bienes raíces", envios: "Envíos y mensajería",
};
const GIRO_DICHO: [RegExp, Giro][] = [
  [/\b(salon(es)?|barberias?|peluquerias?|esteticas?|belleza)\b/, "belleza"], [/\b(restaurantes?|sodas?|comedores)\b/, "restaurantes"], [/\b(cafes?|cafeterias?|panaderias?|reposterias?)\b/, "cafes"],
  [/\b(pulperias?|colmados?|supermercados?|minisuper|abarrotes|carnicerias?|verdulerias?)\b/, "abarrotes"], [/\bferreterias?\b/, "ferreterias"], [/\b(ropa|zapaterias?|joyerias?|boutiques?)\b/, "ropa"],
  [/\b(clinicas?|dentistas?|medicos|consultorios?)\b/, "salud"], [/\b(veterinarias?|mascotas)\b/, "mascotas"], [/\b(gimnasios?|gym)\b/, "gimnasios"], [/\b(hotel(es)?|hostales|hospedajes?)\b/, "hoteles"],
  [/\btaller(es)?\b/, "talleres"], [/\b(abogados?|contadores|inmobiliarias?|arquitectos?)\b/, "profesionales"], [/\b(mensajerias?|envios|logistica)\b/, "envios"],
];

const SIN_DATOS: Datos = {};

/** Acciones listas que se pueden pedir por el chat: las de pincel piden pintar, y juntar pide varias fotos. */
const ACCIONES_CHAT = ACCIONES_FOTO.filter((a) => a.modo !== "zona" && a.fotos[0] === 1);
const textosAccion = accionesEs.lista as Record<string, { titulo: string; opciones?: Record<string, string> }>;
/** «acción» o «acción:variante», con su nombre: cada variante se puede pedir por separado. */
const VARIANTES_ACCION = ACCIONES_CHAT.flatMap((a) => {
  const { titulo, opciones = {} } = textosAccion[a.id]!;
  const claves = Object.keys(a.opciones ?? {});
  return claves.length ? claves.map((k) => ({ valor: `${a.id}:${k}`, etiqueta: `${titulo}: ${opciones[k]!.toLowerCase()}` })) : [{ valor: a.id, etiqueta: titulo }];
});
const ACCION_DICHA: [RegExp, string][] = [
  [/\bacuarela\b/, "dibujo:acuarela"], [/\banime\b/, "dibujo:anime"], [/\blapiz\b/, "dibujo:lapiz"], [/\bplastilina\b/, "dibujo:plastilina"], [/\b(caricatura|dibujo|dibujame|dibujala)\b/, "dibujo:caricatura"],
  [/\blogo\b.*\btaza\b/, "logo-objeto:taza"], [/\blogo\b.*\bcamiseta\b/, "logo-objeto:camiseta"], [/\blogo\b.*\bbolsa\b/, "logo-objeto:bolsa"], [/\blogo\b.*\bgorra\b/, "logo-objeto:gorra"],
  [/\b(restaura|restaurar|foto vieja|foto antigua)\b/, "restaurar:color"], [/\b(amplia|ampliar|agranda|agrandar)\b.*\bvertical\b/, "ampliar:9:16"], [/\b(amplia|ampliar|agranda|agrandar)\b.*\bhorizontal\b/, "ampliar:16:9"],
  [/\b(nitida|borrosa|mejora la calidad)\b/, "mejorar"], [/\batardecer\b/, "luz:atardecer"], [/\bde noche\b/, "luz:noche"], [/\b(foto de perfil|foto profesional)\b/, "foto-profesional:estudio"],
  [/\b(foto de catalogo|fondo blanco)\b/, "producto-blanco"], [/\bnavidad\b/, "fiesta:navidad"], [/\bcumpleanos\b/, "fiesta:cumple"],
];

const primero = <T>(lista: [RegExp, T][], t: string): T | undefined => lista.find(([r]) => r.test(t))?.[1];

function accionDicha(t: string): Datos | null {
  const accion = primero(ACCION_DICHA, t);
  return accion ? { accion } : null;
}

/** La app de Media que nombra el pedido («vectorcraft», «vector craft», «filmcraft»…). */
function appNombrada(t: string, c: Catalogo): string | undefined {
  const plano = t.replace(/\s+/g, "");
  return c.apps.find((a) => plano.includes(normalizar(a.nombre).replace(/\s+/g, "")) || plano.includes(a.id))?.id;
}

const nombreApp = (id: string | undefined, c: Catalogo) => c.apps.find((a) => a.id === id)?.nombre ?? id ?? "la app";
const nombreRed = (red: string | undefined, c: Catalogo) => c.cuentas.find((x) => (x.id ?? x.red) === red)?.nombre ?? red ?? "la red";

const opcionesApps = (c: Catalogo) => c.apps.map((a) => ({ valor: a.id, etiqueta: a.nombre }));

const PRIVACIDAD: Datos = { publico: "a la vista de todos", no_listado: "sólo con el enlace", privado: "privado (sólo tú)", borrador: "como borrador (lo terminas en la app de la red)" };
const quienLoVe = (d: Datos, c: Catalogo) => {
  const p = d.privacidad ?? c.cuentas.find((x) => (x.id ?? x.red) === d.red)?.privacidad ?? "privado";
  return PRIVACIDAD[p] ?? p;
};

// ---- Las manos ---------------------------------------------------------------------------------------

const BASICAS: Mano[] = [
  {
    id: "video.crear",
    titulo: "Crear un video",
    que: "Crea un video corto completo sobre un tema (guion, voz, imágenes, música y el video terminado) con el estilo de tu negocio.",
    destino: "nuevo",
    tarjeta: true,
    tarda: "unos minutos",
    campos: () => [
      { clave: "tema", etiqueta: "¿Sobre qué es el video?", tipo: "largo", requerido: true },
      { clave: "formato", etiqueta: "Forma", tipo: "opcion", opciones: [
        { valor: "9:16", etiqueta: "Vertical (TikTok, Reels, Shorts)" }, { valor: "16:9", etiqueta: "Horizontal (YouTube)" }, { valor: "1:1", etiqueta: "Cuadrado" },
      ] },
    ],
    resumen: (d) => `Crear un video${d.tema ? ` sobre «${d.tema}»` : ""}${d.formato === "16:9" ? ", horizontal" : d.formato === "1:1" ? ", cuadrado" : ""}`,
    reconocer: (t, original) => {
      if (!/\bvideos?\b/.test(t) || !CREAR.test(t)) return null;
      const tema = despuesDe(original, /\bv[ií]deos?\b.*?\b(sobre|acerca de|que (hable|explique|muestre|cuente) (de |sobre )?|del tema|de|para)\s/i);
      if (!tema && /\b(este|el|mi) video\b/.test(t)) return null;
      const formato = /\b(horizontal|16:9|youtube normal)\b/.test(t) ? "16:9" : /\b(cuadrado|1:1)\b/.test(t) ? "1:1" : undefined;
      return { ...(tema ? { tema } : {}), ...(formato ? { formato } : {}) };
    },
  },
  {
    id: "video.armar",
    titulo: "Terminar el video",
    que: "Arma la versión final del video abierto para verla, descargarla o publicarla.",
    destino: "video",
    usaProyecto: true,
    tarjeta: true,
    tarda: "uno o dos minutos",
    campos: () => [],
    resumen: () => "Armar la versión final del video",
    reconocer: (t, _o, _c, x) =>
      /\b(renderiza(lo)?|exporta(lo)?|video final|version final|arma(lo)? de nuevo|vuelve a armar(lo)?)\b/.test(t) || (x.hayVideo && /\b(arma|termina)(lo)?\b/.test(t) && !/\bvideo (sobre|de|para)\b/.test(t)) ? {} : null,
  },
  {
    id: "video.traducir",
    titulo: "Hacer otra versión en otro idioma",
    que: "Crea una copia del video en otro idioma (inglés, portugués, francés, italiano o español) con la voz y los subtítulos traducidos.",
    destino: "video",
    usaProyecto: true,
    tarjeta: true,
    tarda: "unos minutos",
    campos: () => [{ clave: "idioma", etiqueta: "¿A qué idioma?", tipo: "opcion", requerido: true, opciones: Object.entries(NOMBRE_IDIOMA).map(([valor, etiqueta]) => ({ valor, etiqueta })) }],
    resumen: (d) => `Hacer una versión ${d.idioma ? `en ${NOMBRE_IDIOMA[d.idioma] ?? d.idioma}` : "en otro idioma"}`,
    reconocer: (t) => {
      if (!/\btradu|\bversion en\b|\b(al|en) (ingles|portugues|frances|italiano|espanol)\b/.test(t)) return null;
      const idioma = primero(IDIOMAS, t);
      return idioma ? { idioma } : SIN_DATOS;
    },
  },
  {
    id: "video.musica",
    titulo: "Crear música nueva para el video",
    que: "Compone música original para el video con el ánimo que pidas (alegre, tranquila, épica…) y la pone debajo.",
    destino: "video",
    usaProyecto: true,
    tarjeta: true,
    tarda: "uno o dos minutos",
    campos: () => [
      { clave: "animo", etiqueta: "¿Qué ánimo?", tipo: "opcion", requerido: true, opciones: Object.entries(NOMBRE_ANIMO).map(([valor, etiqueta]) => ({ valor, etiqueta })) },
      { clave: "descripcion", etiqueta: "Algo más (opcional, p. ej. «con guitarra»)", tipo: "texto" },
    ],
    resumen: (d) => `Crear música ${d.animo ? NOMBRE_ANIMO[d.animo] ?? d.animo : "nueva"}${d.descripcion ? ` (${d.descripcion})` : ""}`,
    reconocer: (t, original, _c, x) => {
      if (!/\bmusica\b/.test(t) || !/\b(pon|ponle|agrega|agregale|anade|crea|creale|genera|haz|hazle|cambia|cambiale|otra|nueva|compon)\b/.test(t)) return null;
      // Sin un video abierto (ni nombrado), la música va suelta a «Audio».
      if (!x.hayVideo && !/\b(al|del|el|este|mi) video\b/.test(t)) return null;
      const animo = primero(ANIMOS, t);
      const descripcion = despuesDe(original, /\bm[uú]sica\b.*?\bcon\s/i)?.slice(0, 300);
      return { ...(animo ? { animo } : {}), ...(descripcion ? { descripcion } : {}) };
    },
  },
  {
    id: "video.sonidos",
    titulo: "Poner efectos de sonido en el video",
    que: "Pone sonidos solos (cambios de escena, textos y lo que nombra la voz) o uno en particular (lluvia, puerta, aplausos…) en el segundo que digas.",
    destino: "video",
    usaProyecto: true,
    tarjeta: false,
    tarda: "un momento",
    campos: () => [
      { clave: "sonido", etiqueta: "¿Qué sonido? (vacío = los pongo yo donde van)", tipo: "texto" },
      { clave: "segundo", etiqueta: "¿En qué segundo? (vacío = al principio)", tipo: "texto" },
    ],
    resumen: (d) => d.sonido ? `Poner el sonido «${d.sonido}»${d.segundo ? ` en el segundo ${d.segundo}` : " al principio"}` : "Poner efectos de sonido en los cambios de escena, los textos y lo que nombra la voz",
    reconocer: (t, original, _c, x) => {
      if (!/\b(sonidos?|efectos? de sonido)\b/.test(t) || !/\b(pon|ponle|ponme|agrega|agregale|anade|anadele|mete|metele|quiero|suma|sumale)\b/.test(t)) return null;
      if (!x.hayVideo && !/\b(al|del|el|este|mi) video\b/.test(t)) return null;
      const segundo = /\bsegundo (\d+(?:[.,]\d+)?)\b/.exec(t)?.[1] ?? /\b(\d+) segundos?\b/.exec(t)?.[1];
      const sonido = despuesDe(original, /\b(?:un |el )?(?:sonido|efecto de sonido) (?:de |del |a )(?:una? |la |el |los |las )?/i)?.replace(/\s+(?:en el segundo|a los|al video|en el video|al (?:principio|inicio)).*$/i, "").slice(0, 80);
      return { ...(sonido ? { sonido } : {}), ...(segundo ? { segundo: segundo.replace(",", ".") } : {}) };
    },
  },
  {
    id: "video.fotos",
    titulo: "Poner fotos reales en el video",
    que: "Cambia las escenas hechas con IA por fotos libres de internet de lo que cuenta cada una. No toca las fotos ni los videos propios.",
    destino: "video",
    usaProyecto: true,
    tarjeta: false,
    tarda: "unos minutos",
    campos: () => [],
    resumen: () => "Cambiar las escenas hechas con IA por fotos reales",
    reconocer: (t, _o, _c, x) => (/\b(fotos?|imagenes) (reales|de verdad|de internet|libres|de stock)\b/.test(t) && (x.hayVideo || /\bvideo\b/.test(t)) ? {} : null),
  },
  {
    id: "video.voz",
    titulo: "Rehacer la voz",
    que: "Vuelve a grabar la voz del video con el guion actual (sirve después de cambiar el texto).",
    destino: "video",
    usaProyecto: true,
    tarjeta: true,
    tarda: "uno o dos minutos",
    campos: () => [],
    resumen: () => "Rehacer la voz del video",
    reconocer: (t) => (/\b(rehace|rehaz|rehacer|regenera|vuelve a (hacer|grabar)|graba de nuevo|otra vez|de nuevo)\b.*\bvoz\b|\bvoz\b.*\b(de nuevo|otra vez)\b/.test(t) ? {} : null),
  },
  {
    id: "video.publicar",
    titulo: "Publicar el video",
    que: "Sube la versión final aprobada del video a una red conectada (YouTube, TikTok, Instagram…), con su nombre de título.",
    destino: "cuentas",
    usaProyecto: true,
    tarjeta: false,
    tarda: "uno o dos minutos",
    campos: (c) => [
      { clave: "red", etiqueta: "¿Dónde?", tipo: "opcion", requerido: true, opciones: c.cuentas.map((x) => ({ valor: x.id ?? x.red, etiqueta: x.nombre })) },
      { clave: "privacidad", etiqueta: "¿Quién lo ve?", tipo: "opcion", opciones: Object.entries(PRIVACIDAD).map(([valor, etiqueta]) => ({ valor, etiqueta })) },
    ],
    resumen: (d, c) => `Publicarlo en ${d.red ? nombreRed(d.red, c) : "una red"}, ${quienLoVe(d, c)}`,
    aparte: (d, c) => `Se va a publicar en ${nombreRed(d.red, c)}, ${quienLoVe(d, c)}. Lo publicado lo puede ver otra gente. ¿Lo publico?`,
    reconocer: (t, _o, c) => {
      if (!/\b(publica|publicalo|publicala|publicar|sube(lo|la)?|subir|comparte(lo)?|postea(lo)?)\b/.test(t)) return null;
      if (/\b(archivo|foto|imagen|musica|cancion|logo)\b/.test(t) && !/\bvideo\b/.test(t)) return null;
      const redPedida = primero(REDES, t);
      const canales = c.cuentas.filter((x) => !redPedida || x.red === redPedida);
      const red = canales.length === 1 ? (canales[0]!.id ?? canales[0]!.red) : undefined;
      const privacidad = /\bprivad/.test(t) ? "privado" : /\b(no listado|solo con (el )?enlace|oculto)\b/.test(t) ? "no_listado" : undefined;
      return { ...(red ? { red } : {}), ...(privacidad ? { privacidad } : {}) };
    },
  },
  {
    id: "clips.buscar",
    titulo: "Sacar clips de un video largo",
    que: "Busca los mejores momentos de un video largo (enlace de YouTube, Twitch… o un archivo) para convertirlos en clips cortos.",
    destino: "clips",
    tarjeta: true,
    tarda: "unos minutos según lo largo",
    campos: () => [{ clave: "enlace", etiqueta: "Enlace del video largo", tipo: "enlace", requerido: true }],
    resumen: (d) => `Buscar los mejores momentos${d.enlace ? ` de ${d.enlace}` : " de un video largo"} para sacar clips`,
    reconocer: (t, original) => {
      const enlace = URL.exec(original)?.[0];
      if (!/\b(clips?|momentos|cortos de|recortes)\b/.test(t) && !(enlace && /\b(saca|corta|recorta)\b/.test(t))) return null;
      return enlace ? { enlace } : SIN_DATOS;
    },
  },
  {
    id: "ideas.video",
    titulo: "Buscar ideas de videos",
    que: "Busca ideas de videos sobre un tema con lo que está funcionando ahora en YouTube.",
    destino: "nuevo",
    tarjeta: false,
    campos: () => [{ clave: "tema", etiqueta: "¿Sobre qué tema?", tipo: "texto", requerido: true }],
    resumen: (d) => `Buscar ideas de videos${d.tema ? ` sobre «${d.tema}»` : ""}`,
    reconocer: (t, original) => {
      if (!/\bideas?\b/.test(t) || !/\b(videos?|temas?|contenido|publicar|subir)\b/.test(t)) return null;
      const tema = despuesDe(original, /\b(sobre|acerca de|de|para)\s(?!(videos?|temas?|contenido)\b)/i);
      return tema ? { tema: tema.slice(0, 80) } : SIN_DATOS;
    },
  },
  {
    id: "web.desdeOtra",
    titulo: "Crear una web parecida a otra",
    que: "Mira otra página web como un visitante (con el replicador de Craft Anything) y crea una web de tu negocio que se le parece: colores, letras y el orden de sus partes, lista para cambiar a mano. Sus textos sólo se copian si la web es tuya.",
    destino: "webs",
    tarjeta: false,
    tarda: "un minuto",
    campos: () => [
      { clave: "enlace", etiqueta: "Dirección de la web que te gusta", tipo: "enlace", requerido: true },
      { clave: "nombre", etiqueta: "Nombre de tu negocio (opcional)", tipo: "texto" },
      { clave: "propia", etiqueta: "¿Es tu web?", tipo: "opcion", opciones: [{ valor: "no", etiqueta: "No, sólo me gusta" }, { valor: "si", etiqueta: "Sí, es mía (copia sus textos)" }] },
    ],
    resumen: (d) => `Crear una web parecida a ${d.enlace ?? "otra"}${d.propia === "si" ? " con sus textos" : ""}`,
    reconocer: (t, original) => {
      const enlace = URL.exec(original)?.[0];
      if (!/\b(web|pagina|sitio|landing)\b/.test(t) || !/\b(parecida|parecido|como|igual|copia|copiar|replica|replicar|basada|inspirada|estilo de)\b/.test(t)) return null;
      if (!enlace && !/\b(otra|esta|esa)\b/.test(t)) return null;
      const propia = /\b(mi web|mi pagina|mi sitio|es mia|es mio)\b/.test(t) ? "si" : undefined;
      return { ...(enlace ? { enlace } : {}), ...(propia ? { propia } : {}) };
    },
  },
  {
    id: "pagina.revisar",
    titulo: "Revisar una página",
    que: "Revisa una web, una tienda o un canal de YouTube: si Google y los asistentes de IA (ChatGPT, Claude, Perplexity) la encuentran, qué falla y qué arreglar primero.",
    destino: "diagnostico",
    tarjeta: false,
    tarda: "1 a 2 min",
    campos: () => [{ clave: "enlace", etiqueta: "¿Qué página?", tipo: "enlace", requerido: true }],
    resumen: (d) => `Revisar ${d.enlace ?? "una página"}`,
    reconocer: (t, original) => {
      const enlace = URL.exec(original)?.[0];
      const pide = /\b(revisa|revisame|revisar|analiza|analizar|audita|auditar|diagnostica|diagnostico)\b/.test(t) && /\b(web|pagina|sitio|tienda|canal|seo)\b/.test(t);
      return pide || (enlace && /\bseo\b/.test(t)) ? (enlace ? { enlace } : SIN_DATOS) : null;
    },
  },
  {
    id: "clientes.buscar",
    titulo: "Buscar clientes posibles",
    que: "Busca negocios de una zona a los que venderles, dice qué le falta a cada uno y deja un mensaje listo. No le escribe a nadie.",
    destino: "diagnostico",
    tarjeta: false,
    tarda: "1 min",
    campos: () => [
      { clave: "giro", etiqueta: "¿Qué negocios?", tipo: "opcion", requerido: true, opciones: Object.entries(NOMBRES_GIRO).map(([valor, etiqueta]) => ({ valor, etiqueta })) },
      { clave: "zona", etiqueta: "¿Dónde? (ciudad y país)", tipo: "texto", requerido: true },
    ],
    resumen: (d) => `Buscar ${NOMBRES_GIRO[d.giro as Giro]?.toLowerCase() ?? "negocios"}${d.zona ? ` en ${d.zona}` : ""}`,
    reconocer: (t, original) => {
      if (!/\b(busca|buscame|buscar|encuentra|encuentrame|encontrar|consigue|consigueme|conseguir)\b/.test(t) || !/\b(clientes|prospectos|negocios)\b/.test(t)) return null;
      const giro = primero(GIRO_DICHO, t);
      const zona = /\ben\s+(.{3,100})$/i.exec(original.trim())?.[1]?.replace(/[.!?]+$/, "");
      return { ...(giro ? { giro } : {}), ...(zona ? { zona } : {}) };
    },
  },
  {
    id: "cuenta.seguir",
    titulo: "Aprender de otra cuenta",
    que: "Sigue una cuenta pública de YouTube, TikTok o Instagram en «Qué funciona» para saber qué tienen en común sus videos que destacan.",
    destino: "queFunciona",
    tarjeta: false,
    tarda: "1 a 2 minutos",
    campos: () => [
      { clave: "cuenta", etiqueta: "¿Qué cuenta? (su enlace o @usuario)", tipo: "texto", requerido: true },
      { clave: "red", etiqueta: "¿En qué red?", tipo: "opcion", opciones: [{ valor: "youtube", etiqueta: "YouTube" }, { valor: "tiktok", etiqueta: "TikTok" }, { valor: "instagram", etiqueta: "Instagram" }], requerido: true },
    ],
    resumen: (d) => `Aprender qué le funciona a ${d.cuenta ?? "otra cuenta"}`,
    reconocer: (t, original) => {
      if (!/\b(sigue a|sigue la cuenta|aprende de|mira que le funciona)\b/.test(t)) return null;
      const cuenta = /https?:\/\/\S+|@[\p{L}\p{N}_.-]+/u.exec(original)?.[0]?.replace(/[.,;!?]+$/, "");
      if (!cuenta) return null;
      const red = primero(REDES, t);
      return { cuenta, ...(red === "youtube" || red === "tiktok" || red === "instagram" ? { red } : {}) };
    },
  },
  {
    id: "gente.pregunta",
    titulo: "Ver qué pregunta la gente",
    que: "Mira qué busca, qué pregunta y qué videos ve la gente sobre un tema, para saber de qué hacer el próximo video.",
    destino: "diagnostico",
    tarjeta: false,
    tarda: "15 segundos",
    campos: () => [{ clave: "tema", etiqueta: "¿Sobre qué tema? (una o dos palabras)", tipo: "texto", requerido: true }],
    resumen: (d) => `Ver qué pregunta la gente${d.tema ? ` sobre ${d.tema}` : ""}`,
    reconocer: (t, original) => {
      if (!/\b(que|lo que)\b.*\b(pregunta|preguntan|busca|buscan|habla|hablan)\b/.test(t) || !/\b(gente|personas|clientes)\b/.test(t)) return null;
      const tema = /\b(?:sobre|acerca de)\s+(.{3,60})$/i.exec(original.trim())?.[1]?.replace(/[.!?]+$/, "");
      return tema ? { tema } : SIN_DATOS;
    },
  },
  {
    id: "web.crear",
    titulo: "Crear una página web",
    que: "Crea la página web de tu negocio lista para publicar (con WhatsApp, horarios, productos…), que luego ajustas a mano.",
    destino: "webs",
    tarjeta: false,
    campos: () => [
      { clave: "nombre", etiqueta: "Nombre del negocio", tipo: "texto", requerido: true },
      { clave: "descripcion", etiqueta: "¿Qué hace? (opcional)", tipo: "largo" },
      { clave: "objetivo", etiqueta: "¿Para qué?", tipo: "opcion", opciones: [
        { valor: "escriban", etiqueta: "Que me escriban" }, { valor: "vender", etiqueta: "Vender" }, { valor: "mostrar", etiqueta: "Mostrar mi trabajo" },
        { valor: "lanzamiento", etiqueta: "Lanzar algo nuevo" }, { valor: "evento", etiqueta: "Un evento" },
      ] },
    ],
    resumen: (d) => `Crear la página web${d.nombre ? ` de «${d.nombre}»` : ""}`,
    reconocer: (t, original) => {
      if (!/\b(web|pagina|sitio|landing)\b/.test(t) || !CREAR.test(t)) return null;
      const nombre = despuesDe(original, /\b(web|p[aá]gina|sitio|landing)\b.*?\b(para|de|del)\s+(mi |la |el |una |un )?/i)?.slice(0, 80);
      const objetivo = /\b(vender|tienda|venta)\b/.test(t) ? "vender" : /\bevento\b/.test(t) ? "evento" : /\blanzamiento|lanzar\b/.test(t) ? "lanzamiento" : /\b(portafolio|mostrar)\b/.test(t) ? "mostrar" : undefined;
      return { ...(nombre ? { nombre } : {}), ...(objetivo ? { objetivo } : {}) };
    },
  },
  {
    id: "campana.crear",
    titulo: "Crear una campaña de anuncios",
    que: "Abre una campaña de anuncios nueva con su nombre; dentro la completas con el asistente de creación.",
    destino: "anuncios",
    tarjeta: false,
    campos: () => [{ clave: "nombre", etiqueta: "Nombre de la campaña", tipo: "texto", requerido: true }],
    resumen: (d) => `Crear la campaña de anuncios${d.nombre ? ` «${d.nombre}»` : ""}`,
    reconocer: (t, original) => {
      if (!/\b(campana|anuncios?|publicidad)\b/.test(t) || !CREAR.test(t)) return null;
      const nombre = despuesDe(original, /\b(campa[nñ]a|anuncios?|publicidad)(\s+de\s+(anuncios|publicidad))?\s+(para|sobre|de|del)\s+((el|la|los|las|mi|mis)\s+)?/i)?.slice(0, 120);
      return nombre ? { nombre } : SIN_DATOS;
    },
  },
  {
    id: "juego.crear",
    titulo: "Crear un juego",
    que: "Crea un juego para el navegador a partir de lo que cuentes (qué haces, contra qué, cómo se gana).",
    destino: "juegos",
    tarjeta: true,
    tarda: "varios minutos",
    campos: () => [{ clave: "descripcion", etiqueta: "¿Cómo es el juego? (qué haces, contra qué, cómo se gana)", tipo: "largo", requerido: true }],
    resumen: (d) => `Crear un juego${d.descripcion ? `: «${d.descripcion.slice(0, 80)}»` : ""}`,
    reconocer: (t, original) => {
      if (!/\bjuegos?\b/.test(t) || !CREAR.test(t)) return null;
      const descripcion = despuesDe(original, /\bjuegos?\b\s*/i);
      return descripcion && descripcion.length >= 15 ? { descripcion: original.trim().slice(0, 3000) } : SIN_DATOS;
    },
  },
  {
    id: "app.instalar",
    titulo: "Instalar una app",
    que: "Instala (o actualiza) una app de Media: VectorCraft, FilmCraft, PhotoCraft y las demás.",
    destino: "apps",
    tarjeta: false,
    tarda: "uno o dos minutos",
    campos: (c) => [{ clave: "app", etiqueta: "¿Qué app?", tipo: "opcion", requerido: true, opciones: opcionesApps(c) }],
    resumen: (d, c) => `Instalar ${nombreApp(d.app, c)}`,
    reconocer: (t, _o, c) => {
      if (!/\b(instala|instalar|instalame|actualiza|descarga)\b/.test(t)) return null;
      const app = appNombrada(t, c);
      return app ? { app } : null;
    },
  },
  {
    id: "app.abrir",
    titulo: "Abrir una app",
    que: "Abre una app de Media instalada en su propia ventana.",
    destino: "apps",
    tarjeta: false,
    campos: (c) => [{ clave: "app", etiqueta: "¿Qué app?", tipo: "opcion", requerido: true, opciones: opcionesApps(c) }],
    resumen: (d, c) => `Abrir ${nombreApp(d.app, c)}`,
    reconocer: (t, _o, c) => {
      if (!/\b(abre|abrir|abreme|lanza|inicia|ejecuta)\b/.test(t)) return null;
      const app = appNombrada(t, c);
      return app ? { app } : null;
    },
  },
  {
    id: "app.pedir",
    titulo: "Pedírselo a una app",
    que: "Le pasa el pedido al asistente que maneja una app de Media por dentro (dibujar un logo en VectorCraft, editar en FilmCraft…).",
    destino: "apps",
    tarjeta: true,
    cliente: true,
    campos: (c) => [
      { clave: "app", etiqueta: "¿En qué app?", tipo: "opcion", requerido: true, opciones: opcionesApps(c) },
      { clave: "pedido", etiqueta: "¿Qué hago ahí?", tipo: "largo", requerido: true },
    ],
    resumen: (d, c) => `Pedirle a ${nombreApp(d.app, c)}: «${(d.pedido ?? "").slice(0, 80)}»`,
    reconocer: (t, original, c) => {
      const app = appNombrada(t, c);
      if (!app || !/\b(en|con|usando)\b/.test(t) || /\b(instala|abre|abrir|que es|para que sirve)\b/.test(t)) return null;
      return { app, pedido: original.trim().slice(0, 4000) };
    },
  },
  {
    id: "programa.pedir",
    titulo: "Hacerlo con un programa",
    que: "Le pasa el pedido a «Programas», que propone la orden exacta en un programa instalado (GIMP, Inkscape, Kdenlive, LibreOffice…) y la corre si dices que sí.",
    destino: "programas",
    tarjeta: false,
    cliente: true,
    campos: () => [{ clave: "pedido", etiqueta: "¿Qué hago con el programa?", tipo: "largo", requerido: true }],
    resumen: (d) => `Pedírselo a Programas: «${(d.pedido ?? "").slice(0, 80)}»`,
    reconocer: (t, original) => (/\b(con|en|usando) (un |el )?programa\b|\b(gimp|inkscape|kdenlive|libreoffice|audacity|obs|krita|shotcut|musescore)\b/.test(t) ? { pedido: original.trim().slice(0, 800) } : null),
  },
  {
    id: "shady.pedir",
    titulo: "Pedírselo a ShadyAI",
    que: "Le pasa el pedido a ShadyAI: un chat de uso general que también puede cambiar el código de Geeper (sumar un botón, arreglar algo, una función nueva).",
    destino: "shady",
    tarjeta: false,
    cliente: true,
    campos: () => [{ clave: "pedido", etiqueta: "¿Qué le pido?", tipo: "largo", requerido: true }],
    resumen: (d) => `Pedírselo a ShadyAI: «${(d.pedido ?? "").slice(0, 80)}»`,
    reconocer: (t, original) =>
      /\bshady\b|\b(cambia|modifica|arregla|agrega|anade|programa|mejora|quita)\b.*\b(geeper|la app|la aplicacion|el codigo|esta pantalla|este boton|la interfaz)\b/.test(t)
        ? { pedido: original.trim().slice(0, 4000) }
        : null,
  },
];

// ---- Lo que en la app es un formulario: el asistente hace sólo las preguntas que faltan ----------------------

const SI_PERMISO = [{ valor: "si", etiqueta: "Sí: soy yo o tengo su permiso" }];
const LADOS: Datos = { izquierda: "desde la izquierda", derecha: "desde la derecha", perfil: "de perfil", atras: "desde atrás", arriba: "desde arriba", abajo: "desde abajo" };
const TIPOS_INVITACION: [RegExp, string][] = [
  [/\b(boda|casamiento|nos casamos)\b/, "boda"],
  [/\b(xv|quince|quinceanera|15 anos)\b/, "xv"],
  [/\b(cumple|cumpleanos)\b/, "cumpleanos"],
  [/\bbautizo\b/, "bautizo"],
  [/\bbaby ?shower\b/, "babyshower"],
  [/\bgraduacion\b/, "graduacion"],
  [/\b(inauguracion|negocio|lanzamiento)\b/, "negocio"],
];
const NOMBRE_LUGAR: Record<LugarFoto, string> = { estudio: "Estudio", mesa: "Mesa con luz de mañana", naturaleza: "Naturaleza", ciudad: "Terraza en la ciudad", oscuro: "Elegante y oscuro" };
const NOMBRE_INVITACION: Datos = { boda: "Boda", xv: "XV años", cumpleanos: "Cumpleaños", bautizo: "Bautizo", babyshower: "Baby shower", graduacion: "Graduación", negocio: "Evento de negocio", otro: "Otra fiesta" };
const NUMEROS: Datos = { un: "1", una: "1", dos: "2", tres: "3", cuatro: "4" };

/** Van antes que las de siempre: «crea un avatar para mis videos» es un avatar, no un video. */
const ANTES: Mano[] = [
  {
    id: "oneshot.crear",
    titulo: "Crear un one-shot",
    que: "Crea una imagen con IA y la anima en un solo clip continuo, sin cortes, con música si quieres.",
    destino: "oneShot",
    tarjeta: true,
    tarda: "10 a 25 minutos; uno de 1 minuto, más de una hora; uno de 10, unas 14 horas",
    campos: (c) => [
      { clave: "imagen", etiqueta: "¿Qué se ve?", tipo: "largo", requerido: true },
      { clave: "movimiento", etiqueta: "¿Qué se mueve y cómo va la cámara?", tipo: "largo", requerido: true },
      { clave: "animo", etiqueta: "Música", tipo: "opcion", opciones: Object.entries(NOMBRE_ANIMO).map(([valor, etiqueta]) => ({ valor, etiqueta })) },
      { clave: "duracion", etiqueta: "Cuánto dura (opcional, p. ej. «30 segundos» o «3 minutos»)", tipo: "texto" },
      { clave: "avatar", etiqueta: "¿Quién sale? (de «Avatares»)", tipo: "opcion", opcionesDe: "avatar.inventado", opciones: c.opciones?.["avatar.inventado"] },
    ],
    resumen: (d) => `Crear un one-shot${d.imagen ? ` de «${d.imagen}»` : ""}`,
    reconocer: (t) => (/\bone[- ]?shot\b/.test(t) && CREAR.test(t) ? SIN_DATOS : null),
  },
  {
    id: "producto.video",
    titulo: "Tu producto en video",
    que: "De una foto de tu producto hace un video con música: en un lugar bonito, con alguien que lo muestra o con la cámara alrededor.",
    destino: "fotoVideo",
    tarjeta: true,
    tarda: "unos 40 minutos",
    campos: () => [
      { clave: "foto", etiqueta: "Una foto del producto", tipo: "archivo", acepta: "imagen", requerido: true },
      { clave: "texto", etiqueta: "¿Qué es? (opcional)", tipo: "texto" },
      { clave: "tipo", etiqueta: "¿Cómo lo mostramos?", tipo: "opcion", opciones: [{ valor: "producto", etiqueta: "En un lugar bonito" }, { valor: "persona", etiqueta: "Alguien lo muestra" }, { valor: "giro", etiqueta: "La cámara gira alrededor" }] },
      { clave: "lugar", etiqueta: "¿Dónde? (en un lugar bonito)", tipo: "opcion", opciones: Object.entries(NOMBRE_LUGAR).map(([valor, etiqueta]) => ({ valor, etiqueta })) },
    ],
    resumen: (d) => `Pasar a video la foto de ${d.texto ? `«${d.texto}»` : "tu producto"}`,
    reconocer: (t) => (/\bproducto\b/.test(t) && /\b(fotos?|imagen)\b/.test(t) && /\b(video|anima|animar)\b/.test(t) ? SIN_DATOS : null),
  },
  {
    id: "modelo.crear",
    titulo: "Crear un video de modelo",
    que: "Crea una modelo o un modelo con IA que posa en un video corto de moda con música.",
    destino: "videoModelo",
    tarjeta: true,
    tarda: "unos 45 minutos",
    campos: (c) => [
      { clave: "genero", etiqueta: "¿Mujer u hombre?", tipo: "opcion", opciones: [{ valor: "mujer", etiqueta: "Mujer" }, { valor: "hombre", etiqueta: "Hombre" }] },
      { clave: "avatar", etiqueta: "¿Alguien que ya posó?", tipo: "opcion", opcionesDe: "avatar.posa", opciones: c.opciones?.["avatar.posa"] },
    ],
    resumen: (d) => `Crear un video de modelo${d.genero ? ` (${d.genero})` : ""}`,
    reconocer: (t) => (/\bvideos? de (una? )?modelos?\b/.test(t) && !/\b3d\b/.test(t) && CREAR.test(t) ? (/\bhombre\b/.test(t) ? { genero: "hombre" } : SIN_DATOS) : null),
  },
  {
    id: "avatar.crear",
    titulo: "Crear un avatar",
    que: "Crea un presentador virtual (un retrato que luego habla en tus videos) desde una descripción o desde una foto tuya.",
    destino: "avatares",
    tarjeta: true,
    tarda: "unos minutos",
    campos: (c) => [
      { clave: "descripcion", etiqueta: "¿Cómo es? (edad, pelo, ropa…)", tipo: "largo", requerido: true },
      { clave: "estilo", etiqueta: "Estilo", tipo: "opcion", opcionesDe: "avatar.estilo", opciones: c.opciones?.["avatar.estilo"] },
      { clave: "fondo", etiqueta: "Fondo", tipo: "opcion", opcionesDe: "avatar.fondo", opciones: c.opciones?.["avatar.fondo"] },
      { clave: "foto", etiqueta: "O una foto de la persona (opcional)", tipo: "archivo", acepta: "imagen" },
      { clave: "consiento", etiqueta: "¿Eres tú o tienes su permiso?", tipo: "opcion", opciones: SI_PERMISO, requeridoSi: "foto" },
    ],
    resumen: (d) => `Crear un avatar${d.descripcion ? `: «${d.descripcion.slice(0, 80)}»` : ""}${d.foto ? " con tu foto" : ""}`,
    reconocer: (t, original) => {
      if (!/\b(avatar|avatares|presentador virtual|presentadora virtual|mi doble|clon mio)\b/.test(t) || !CREAR.test(t)) return null;
      const descripcion = despuesDe(original, /\b(avatar|presentador(a)? virtual)\b\s*(que sea|de|con|como)?\s*/i);
      return descripcion && descripcion.length >= 4 && !/^(para|en)\b/i.test(descripcion) ? { descripcion } : SIN_DATOS;
    },
  },
  {
    id: "escena3d.crear",
    titulo: "Crear una escena 3D",
    que: "Arma una animación 3D a partir de lo que describas (tu logo girando, un gráfico, un producto, un personaje que habla…).",
    destino: "escenas3d",
    tarjeta: true,
    tarda: "unos minutos",
    campos: () => [
      { clave: "descripcion", etiqueta: "¿Qué quieres ver en 3D?", tipo: "largo", requerido: true },
      { clave: "archivo", etiqueta: "Tu logo o una foto, si la escena la usa (opcional)", tipo: "archivo", acepta: "imagen" },
    ],
    resumen: (d) => `Crear una escena 3D${d.descripcion ? `: «${d.descripcion.slice(0, 80)}»` : ""}`,
    reconocer: (t, original) => {
      if (!/\b(3d|tres d)\b/.test(t) || !(CREAR.test(t) || /\b(escena|animacion|anima)\b/.test(t))) return null;
      return original.trim().length >= 12 ? { descripcion: original.trim().slice(0, 600) } : SIN_DATOS;
    },
  },
  {
    id: "invitacion.crear",
    titulo: "Crear una invitación",
    que: "Crea una invitación digital para una fiesta o evento (boda, XV, cumpleaños…) con fecha, lugar, mapa y confirmación por WhatsApp.",
    destino: "invitaciones",
    tarjeta: false,
    campos: () => [
      { clave: "tipo", etiqueta: "¿Qué celebras?", tipo: "opcion", requerido: true, opciones: Object.entries(NOMBRE_INVITACION).map(([valor, etiqueta]) => ({ valor, etiqueta })) },
      { clave: "nombres", etiqueta: "¿De quién es? (nombres)", tipo: "texto", requerido: true },
      { clave: "fecha", etiqueta: "Fecha", tipo: "fecha", requerido: true },
      { clave: "hora", etiqueta: "Hora", tipo: "hora", requerido: true },
      { clave: "lugar", etiqueta: "Lugar", tipo: "texto", requerido: true },
      { clave: "direccion", etiqueta: "Dirección (opcional)", tipo: "texto" },
      { clave: "whatsapp", etiqueta: "WhatsApp para confirmar, con código de país", tipo: "texto", requerido: true },
      { clave: "mensaje", etiqueta: "Un mensaje para los invitados (opcional)", tipo: "largo" },
      { clave: "foto", etiqueta: "Una foto (opcional)", tipo: "archivo", acepta: "imagen" },
    ],
    resumen: (d) => `Crear la invitación${d.tipo ? ` de ${NOMBRE_INVITACION[d.tipo]?.toLowerCase() ?? d.tipo}` : ""}${d.nombres ? ` de ${d.nombres}` : ""}${d.fecha ? ` para el ${d.fecha}` : ""}`,
    reconocer: (t, original) => {
      if (!/\binvitacion(es)?\b/.test(t) || !(CREAR.test(t) || /\bnueva\b/.test(t))) return null;
      const tipo = primero(TIPOS_INVITACION, t);
      const nombres = despuesDe(original, /\b(boda|xv|quince|cumplea[nñ]os|cumple|bautizo|graduaci[oó]n)\s+(de|para)\s+/i)?.slice(0, 80);
      const fecha = /\b(\d{4}-\d{2}-\d{2})\b/.exec(original)?.[1];
      return { ...(tipo ? { tipo } : {}), ...(nombres ? { nombres } : {}), ...(fecha ? { fecha } : {}) };
    },
  },
  {
    id: "voz.clonar",
    titulo: "Copiar una voz",
    que: "Copia una voz (la tuya o la de alguien que te dio permiso) a partir de una grabación, para que diga tus guiones.",
    destino: "audio",
    tarjeta: true,
    tarda: "unos minutos",
    campos: () => [
      { clave: "nombre", etiqueta: "Nombre para la voz", tipo: "texto", requerido: true },
      { clave: "audio", etiqueta: "Una grabación de esa voz (10 a 30 segundos, sin música)", tipo: "archivo", acepta: "audio", requerido: true },
      { clave: "idioma", etiqueta: "Idioma", tipo: "opcion", opciones: Object.entries(NOMBRE_IDIOMA).map(([valor, etiqueta]) => ({ valor, etiqueta })) },
      { clave: "consiento", etiqueta: "¿Es tu voz o tienes permiso?", tipo: "opcion", requerido: true, opciones: SI_PERMISO },
    ],
    resumen: (d) => `Copiar una voz${d.nombre ? ` («${d.nombre}»)` : ""}`,
    reconocer: (t) => (/\b(clona|clonar|clonen|copia|copiar|imita)\b.*\bvoz\b|\bmi propia voz\b/.test(t) ? SIN_DATOS : null),
  },
  {
    id: "voz.disenar",
    titulo: "Diseñar una voz",
    que: "Inventa una voz nueva a partir de una descripción («mujer joven, cálida, que hable despacio») para usarla en tus videos.",
    destino: "audio",
    tarjeta: true,
    tarda: "uno o dos minutos",
    campos: () => [{ clave: "descripcion", etiqueta: "¿Cómo suena? (edad, tono, ritmo…)", tipo: "largo", requerido: true }],
    resumen: (d) => `Diseñar una voz${d.descripcion ? `: «${d.descripcion.slice(0, 80)}»` : ""}`,
    reconocer: (t, original) => {
      if (!/\bvoz\b/.test(t) || !/\b(disena|disename|disenar|inventa|inventame|crea|creame|haz|hazme|genera)\b/.test(t) || /\b(que diga|video|clona|copia)\b/.test(t)) return null;
      const descripcion = despuesDe(original, /\bvoz\b\s*(de|que sea|con|como)?\s*/i);
      return descripcion && descripcion.length >= 8 ? { descripcion } : SIN_DATOS;
    },
  },
  {
    id: "imagen.fondo",
    titulo: "Quitar el fondo de una foto",
    que: "Le quita el fondo a una imagen y deja sólo a la persona u objeto (PNG transparente, en la biblioteca).",
    destino: "quitarFondo",
    tarjeta: true,
    tarda: "menos de un minuto",
    campos: () => [{ clave: "imagen", etiqueta: "La imagen", tipo: "archivo", acepta: "imagen", requerido: true }],
    resumen: () => "Quitarle el fondo a la imagen",
    reconocer: (t) => (/\b(quita|quitale|quitar|borra|borrale|elimina|saca|sacale)\b.*\bfondo\b|\bsin fondo\b/.test(t) ? SIN_DATOS : null),
  },
  {
    id: "imagen.a3d",
    titulo: "Pasar una foto a 3D",
    que: "Convierte la foto de una cosa, una persona o un animal en un modelo 3D con sus colores, que se gira y se puede abrir en Blender.",
    destino: "fotoA3d",
    tarjeta: true,
    tarda: "unos minutos (la primera vez baja unos 10 GB)",
    campos: () => [{ clave: "imagen", etiqueta: "La foto", tipo: "archivo", acepta: "imagen", requerido: true }],
    resumen: () => "Pasar la foto a un modelo 3D",
    reconocer: (t) => (/\b(foto|imagen|esto)\b.*\b(a|en) (un )?(modelo |objeto )?(3d|tres dimensiones)\b|\b(modelo|objeto) 3d\b.*\b(foto|imagen)\b/.test(t) ? SIN_DATOS : null),
  },
  {
    id: "imagen.angulo",
    titulo: "Ver una foto desde otro ángulo",
    que: "Crea otra versión de una imagen como si la cámara estuviera en otro lugar (de lado, de perfil, desde arriba…).",
    destino: "angulos",
    tarjeta: true,
    tarda: "un minuto",
    campos: () => [
      { clave: "imagen", etiqueta: "La imagen", tipo: "archivo", acepta: "imagen", requerido: true },
      { clave: "lado", etiqueta: "¿Desde dónde?", tipo: "opcion", requerido: true, opciones: Object.entries(LADOS).map(([valor, etiqueta]) => ({ valor, etiqueta })) },
      { clave: "detalle", etiqueta: "Algo más (opcional)", tipo: "texto" },
    ],
    resumen: (d) => `Ver la imagen ${d.lado ? LADOS[d.lado] : "desde otro ángulo"}`,
    reconocer: (t) => {
      if (!/\b(otro angulo|otros angulos|angulo|desde otro lado|de lado|de perfil|desde arriba|desde abajo|por detras|desde atras)\b/.test(t) || !/\b(foto|imagen|producto|esto)\b/.test(t)) return null;
      const lado = /\bperfil\b/.test(t) ? "perfil" : /\b(detras|atras)\b/.test(t) ? "atras" : /\barriba\b/.test(t) ? "arriba" : /\babajo\b/.test(t) ? "abajo" : /\bizquierd/.test(t) ? "izquierda" : /\bderech/.test(t) ? "derecha" : undefined;
      return lado ? { lado } : SIN_DATOS;
    },
  },
  {
    id: "cuenta.conectar",
    titulo: "Conectar una cuenta",
    que: "Conecta tu cuenta de YouTube, TikTok, Instagram o Facebook para publicar desde Geeper (te lleva a la página de la red para dar permiso).",
    destino: "cuentas",
    tarjeta: false,
    campos: (c) => [{ clave: "red", etiqueta: "¿Qué red?", tipo: "opcion", requerido: true, opcionesDe: "redes", opciones: c.opciones?.["redes"] }],
    resumen: (d, c) => `Conectar tu cuenta de ${c.opciones?.["redes"]?.find((o) => o.valor === d.red)?.etiqueta ?? "una red"}`,
    reconocer: (t) => {
      if (!/\b(conecta|conectar|conectame|vincula|vincular|enlaza|enlazar)\b/.test(t) || !/\b(cuenta|canal|youtube|tiktok|instagram|facebook)\b/.test(t)) return null;
      const red = primero(REDES, t);
      return red ? { red } : SIN_DATOS;
    },
  },
];

/** Van después de las de siempre: son las más generales («crea una imagen…», «una canción…»). */
const DESPUES: Mano[] = [
  {
    id: "audio.musica",
    titulo: "Crear una canción o música",
    que: "Compone una pieza de música suelta (instrumental o con letra), que queda en la biblioteca para usarla donde quieras.",
    destino: "audio",
    tarjeta: true,
    tarda: "uno o dos minutos",
    campos: (c) => [
      { clave: "animo", etiqueta: "¿Qué ánimo?", tipo: "opcion", requerido: true, opciones: Object.entries(NOMBRE_ANIMO).map(([valor, etiqueta]) => ({ valor, etiqueta })) },
      { clave: "descripcion", etiqueta: "¿Cómo suena o de qué trata? (opcional)", tipo: "texto" },
      { clave: "letra", etiqueta: "Letra (opcional; vacía = instrumental)", tipo: "largo" },
      { clave: "segundos", etiqueta: "Duración", tipo: "opcion", opcionesDe: "audio.segundos", opciones: c.opciones?.["audio.segundos"] },
    ],
    resumen: (d) => `Crear música ${d.animo ? NOMBRE_ANIMO[d.animo] ?? d.animo : ""}${d.letra ? " con letra" : ""}${d.descripcion ? ` («${d.descripcion.slice(0, 60)}»)` : ""}`.replace(/\s+/g, " ").trim(),
    reconocer: (t, original) => {
      if (!/\b(cancion|canciones|musica|jingle|pista|melodia|beat|base musical)\b/.test(t) || !(CREAR.test(t) || /\b(compon|componme|pon|ponle|ponme)\b/.test(t))) return null;
      const animo = primero(ANIMOS, t);
      const descripcion = despuesDe(original, /\b(canci[oó]n|m[uú]sica|jingle|pista|melod[ií]a|beat)\b\s*(de|sobre|para|con)?\s*/i)?.slice(0, 300);
      return { ...(animo ? { animo } : {}), ...(descripcion ? { descripcion } : {}) };
    },
  },
  {
    id: "audio.voz",
    titulo: "Grabar una voz que diga un texto",
    que: "Convierte un texto en audio con una de tus voces (locución, mensaje, narración), que queda en la biblioteca.",
    destino: "audio",
    tarjeta: false,
    tarda: "menos de un minuto",
    campos: (c) => [
      { clave: "texto", etiqueta: "¿Qué tiene que decir?", tipo: "largo", requerido: true },
      { clave: "voz", etiqueta: "Voz", tipo: "opcion", opcionesDe: "voces", opciones: c.opciones?.["voces"] },
    ],
    resumen: (d) => `Grabar una voz que diga «${(d.texto ?? "…").slice(0, 80)}»`,
    reconocer: (t, original) => {
      if (!/\b(locucion|narracion|narra|narrame|graba|grabame|lee|leeme|que diga|audio que diga|voz que diga)\b/.test(t) || /\bvideo\b/.test(t)) return null;
      // «que diga» manda sobre «graba» («graba una voz que diga: …»).
      const texto = (despuesDe(original, /\bque (lo )?diga\s*:?\s*/i) ?? despuesDe(original, /\b(narra(me)?|l[eé]e(me)?|locuci[oó]n( de| con)?|narraci[oó]n( de| con)?|gr[aá]ba(me)?)\s*:?\s*/i))?.slice(0, 4000);
      return texto && texto.length >= 3 ? { texto } : SIN_DATOS;
    },
  },
  {
    id: "imagen.accion",
    titulo: "Hacerle algo a una foto",
    que: `Transforma una foto de la persona con una acción lista: ${ACCIONES_CHAT.map((a) => textosAccion[a.id]!.titulo.toLowerCase()).join(", ")}.`,
    breve: "Cambia una foto con una acción lista: un lugar bonito, otra luz, un dibujo, una portada con texto y más.",
    destino: "crearImagen",
    tarjeta: true,
    tarda: "uno o dos minutos",
    campos: () => [
      { clave: "imagen", etiqueta: "La foto", tipo: "archivo", acepta: "imagen", requerido: true },
      { clave: "accion", etiqueta: "¿Qué le hago?", tipo: "opcion", requerido: true, opciones: VARIANTES_ACCION },
      { clave: "texto", etiqueta: "Tu frase o un detalle (portada, anuncio y tarjeta la necesitan)", tipo: "texto" },
    ],
    resumen: (d) => `${VARIANTES_ACCION.find((o) => o.valor === d.accion)?.etiqueta ?? "Hacerle algo a la foto"}${d.texto ? `: «${d.texto}»` : ""}`,
    // Sólo si habla de una foto suya: «una imagen de un gato en acuarela» es crear una desde cero.
    reconocer: (t) => (/\b(esta|mi|mis|la|una) (foto|imagen|logo|producto)\b/.test(t) && !/\b(una|crea|dibuja) (una )?imagen de\b|\bvideo\b/.test(t) ? accionDicha(t) : null),
  },
  {
    id: "imagen.crear",
    titulo: "Crear una imagen",
    que: "Crea imágenes nuevas a partir de una descripción (hasta 4 a la vez), que quedan en la biblioteca.",
    destino: "crearImagen",
    tarjeta: true,
    tarda: "un minuto",
    campos: () => [
      { clave: "prompt", etiqueta: "¿Qué quieres ver?", tipo: "largo", requerido: true },
      { clave: "formato", etiqueta: "Forma", tipo: "opcion", opciones: [{ valor: "cuadrada", etiqueta: "Cuadrada" }, { valor: "vertical", etiqueta: "Vertical" }, { valor: "horizontal", etiqueta: "Horizontal" }] },
      { clave: "cantidad", etiqueta: "¿Cuántas?", tipo: "opcion", opciones: ["1", "2", "3", "4"].map((v) => ({ valor: v, etiqueta: v })) },
    ],
    resumen: (d) => `Crear ${d.cantidad && d.cantidad !== "1" ? `${d.cantidad} imágenes` : "una imagen"}${d.prompt ? `: «${d.prompt.slice(0, 80)}»` : ""}`,
    reconocer: (t, original) => {
      if (!/\b(imagen|imagenes|foto|fotos|ilustracion|ilustraciones|dibujo|poster|fondo de pantalla)\b/.test(t) || !(CREAR.test(t) || /\bdibuja(me)?\b/.test(t))) return null;
      const prompt = despuesDe(original, /\b(im[aá]gen(es)?|fotos?|ilustraci[oó]n(es)?|dibujo|p[oó]ster|fondo de pantalla)\b\s*(de|con|que|sobre|del|para)?\s*/i)?.slice(0, 1000);
      const formato = /\bvertical\b/.test(t) ? "vertical" : /\bhorizontal\b/.test(t) ? "horizontal" : undefined;
      const n = /\b([1-4]|un|una|dos|tres|cuatro) (imagenes|fotos|ilustraciones|versiones|opciones)\b/.exec(t)?.[1];
      const cantidad = n ? (NUMEROS[n] ?? n) : undefined;
      return { ...(prompt && prompt.length >= 3 ? { prompt } : {}), ...(formato ? { formato } : {}), ...(cantidad ? { cantidad } : {}) };
    },
  },
  {
    id: "tablero.crear",
    titulo: "Crear un tablero de ideas",
    que: "Abre un tablero nuevo para juntar imágenes de referencia y crear a partir de ellas.",
    destino: "tablero",
    tarjeta: false,
    campos: () => [{ clave: "nombre", etiqueta: "Nombre del tablero", tipo: "texto", requerido: true }],
    resumen: (d) => `Crear el tablero${d.nombre ? ` «${d.nombre}»` : ""}`,
    reconocer: (t, original) => {
      if (!/\b(tablero|moodboard)\b/.test(t) || !CREAR.test(t)) return null;
      const nombre = despuesDe(original, /\b(tablero|moodboard)\b(\s+de\s+ideas)?\s+(de|para|sobre|llamado)\s+/i)?.slice(0, 80);
      return nombre ? { nombre } : SIN_DATOS;
    },
  },
  {
    id: "estilo.crear",
    titulo: "Crear una identidad",
    que: "Crea una identidad nueva (colores, letras, voz y forma de los videos) para un canal o para varias marcas.",
    destino: "negocio",
    tarjeta: false,
    campos: () => [
      { clave: "nombre", etiqueta: "Nombre de la identidad", tipo: "texto", requerido: true },
      { clave: "color", etiqueta: "Color principal (opcional, p. ej. #E4572E)", tipo: "texto" },
    ],
    resumen: (d) => `Crear la identidad${d.nombre ? ` «${d.nombre}»` : ""}`,
    reconocer: (t, original) => {
      if (!/\b(estilo|plantilla|identidad)\b/.test(t) || !CREAR.test(t) || /\b(invitacion|web|pagina|avatar|imagen|cancion|voz)\b/.test(t)) return null;
      const nombre = despuesDe(original, /\b(estilo|plantilla|identidad)\b.*?\b(llamad[oa]|que se llame|para|de)\s+/i)?.slice(0, 80);
      const color = /#[0-9a-fA-F]{6}\b/.exec(original)?.[0];
      return { ...(nombre ? { nombre } : {}), ...(color ? { color } : {}) };
    },
  },
  {
    id: "negocio.crear",
    titulo: "Agregar un negocio",
    que: "Suma un negocio a «Mi negocio» para que los videos, webs y anuncios usen sus datos.",
    destino: "negocio",
    tarjeta: false,
    campos: () => [
      { clave: "nombre", etiqueta: "Nombre del negocio", tipo: "texto", requerido: true },
      { clave: "enlace", etiqueta: "¿A dónde lleva a la gente? (tu página o tu WhatsApp)", tipo: "texto", requerido: true },
      { clave: "ciudad", etiqueta: "Ciudad (opcional)", tipo: "texto" },
    ],
    resumen: (d) => `Agregar el negocio${d.nombre ? ` «${d.nombre}»` : ""}`,
    reconocer: (t, original) => {
      if (!/\bnegocio\b/.test(t) || !/\b(agrega|agregar|registra|registrar|anade|crea|crear|nuevo|alta)\b/.test(t) || /\b(web|pagina|video|campana|anuncio|invitacion|imagen|logo)\b/.test(t)) return null;
      const nombre = despuesDe(original, /\bnegocio\b\s*(llamado|que se llama|:)?\s*/i)?.slice(0, 80);
      return nombre && nombre.length >= 2 ? { nombre } : SIN_DATOS;
    },
  },
];

export const MANOS: Mano[] = [...ANTES, ...BASICAS, ...DESPUES];

export const manoPorId = (id: string) => MANOS.find((m) => m.id === id);

// ---- Pasos: lo que se muestra antes de hacerlo -------------------------------------------------------

export interface Paso {
  mano: string;
  titulo: string;
  resumen: string;
  datos: Datos;
  /** Todos los campos, para que la persona complete o cambie lo que falte. */
  campos: Campo[];
  faltan: string[];
  usaProyecto: boolean;
  tarjeta: boolean;
  tarda?: string;
  cliente: boolean;
  aparte?: string;
}

/** Deja sólo los datos que la mano conoce (texto corto) y las opciones válidas. */
export function limpiarDatos(m: Mano, datos: Datos, c: Catalogo): Datos {
  const limpio: Datos = {};
  for (const campo of m.campos(c)) {
    const v = datos[campo.clave];
    if (typeof v !== "string" || !v.trim()) continue;
    if (campo.tipo === "opcion" && (campo.opciones ?? []).length && !campo.opciones!.some((o) => o.valor === v)) continue;
    if (campo.tipo === "opcion" && (campo.opcionesDe || m.id === "video.publicar") && !campo.opciones?.length) continue;
    if (campo.tipo === "fecha" && !/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) continue;
    if (campo.tipo === "hora" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.trim())) continue;
    limpio[campo.clave] = v.trim().slice(0, campo.tipo === "largo" ? 4000 : 400);
  }
  return limpio;
}

export function armarPaso(m: Mano, datos: Datos, c: Catalogo): Paso {
  const d = limpiarDatos(m, datos, c);
  const campos = m.campos(c);
  const faltan = campos.filter((x) => (x.requerido || (x.requeridoSi && d[x.requeridoSi])) && !d[x.clave]).map((x) => x.clave);
  return {
    mano: m.id, titulo: m.titulo, resumen: m.resumen(d, c), datos: d, campos, faltan,
    usaProyecto: !!m.usaProyecto, tarjeta: m.tarjeta, tarda: m.tarda, cliente: !!m.cliente,
    aparte: m.aparte && !faltan.length ? m.aparte(d, c) : undefined,
  };
}

/**
 * «…, tradúcelo y luego publícalo»: corta donde empieza otra orden (una coma, «y», «luego»… seguidos de un verbo de
 * Geeper). Se busca en una copia sin tildes del mismo largo y se corta el texto original en los mismos lugares.
 */
const UNION = /\s*(?:[,;.]\s*(?:(?:y luego|y despues|luego|despues|y tambien|y al final|al final|y)\s+)?|\s(?:y luego|y despues|luego|despues|y tambien|y al final|al final|y)\s+)(?=(?:(?:lo|la|los|las|le|les|me|se)\s+)?(?:tradu|publi|sub|arma|export|renderi|pon|agreg|anad|rehac|rehaz|cambi|instal|abr|crea|cre[ae]l|haz|hac|gener|compart|busc|saca|dise))/gi;

function partirPedido(texto: string): string[] {
  const nfc = texto.normalize("NFC");
  const plano = [...nfc].map((ch) => { const x = ch.normalize("NFD").replace(/\p{M}/gu, ""); return x.length === ch.length ? x : ch; }).join("");
  const partes: string[] = [];
  let desde = 0;
  for (const m of plano.matchAll(UNION)) {
    partes.push(nfc.slice(desde, m.index));
    desde = m.index + m[0].length;
  }
  partes.push(nfc.slice(desde));
  return partes.map((p) => p.trim()).filter(Boolean).slice(0, 5);
}

/** «¿Para qué sirve Clips?» nombra una herramienta pero no la pide. Sólo al empezar: «un video sobre cómo funciona…» sí es una orden. */
const PREGUNTA = /^(.{0,16}\bgeepy )?((hola|oye|hey|geeper|y) )*(para que (sirve|es|se usa)|que (es|hace|significa)|como (funciona|se usa))\b/;

/** Reconoce sin IA uno o varios pasos en el pedido. Vacío si no es una orden que Geeper sepa hacer. */
export function entenderPedido(texto: string, c: Catalogo, op: { hayVideo: boolean }): Paso[] {
  if (PREGUNTA.test(normalizar(texto))) return [];
  const reconocer = (partes: string[]): Paso[] | null => {
    const pasos: Paso[] = [];
    let hayVideo = op.hayVideo;
    for (const parte of partes) {
      const t = normalizar(parte);
      const m = MANOS.find((x) => x.reconocer?.(t, parte, c, { hayVideo }));
      if (!m) return null;
      pasos.push(armarPaso(m, m.reconocer!(t, parte, c, { hayVideo })!, c));
      if (m.id === "video.crear" || m.id === "video.traducir") hayVideo = true;
    }
    return pasos;
  };
  const partes = partirPedido(texto);
  // Si una parte no se entiende («crea un video sobre perros y haz que sea gracioso»), era una sola orden.
  return (partes.length > 1 ? reconocer(partes) : null) ?? reconocer([texto.trim()]) ?? [];
}

// ---- Para la IA ----------------------------------------------------------------------------------------

/** La lista de manos en pocas líneas para el prompt del chat. */
export function textoManos(c: Catalogo): string {
  return MANOS.map((m) => {
    const campos = m.campos(c).map((x) =>
      x.tipo === "archivo" ? `${x.clave}?(archivo: lo elige la persona, no lo pongas)`
      : `${x.clave}${x.requerido ? "" : "?"}${x.opciones?.length ? `=${x.opciones.map((o) => o.valor).slice(0, 25).join("|")}` : x.tipo === "fecha" ? "=AAAA-MM-DD" : x.tipo === "hora" ? "=HH:MM" : ""}`);
    return `- ${m.id}(${campos.join(", ")}): ${m.que}${m.usaProyecto ? " [sobre el video abierto o el que dejó el paso anterior]" : ""}`;
  }).join("\n");
}

const PasoIa = z.object({ mano: z.string(), datos: z.record(z.string(), z.unknown()).default({}) });
export const PlanIa = z.array(PasoIa).max(5).default([]);
/** Un plan largo que se manda a ejecutar puede traer más pasos que un pedido suelto. */
const TOPE_PASOS = 10;

/** Pasa el plan de la IA a pasos válidos: descarta manos inventadas y datos que no existen. */
export function pasosDeIa(plan: z.infer<typeof PlanIa>, c: Catalogo): Paso[] {
  const pasos: Paso[] = [];
  for (const p of plan) {
    const m = manoPorId(p.mano.trim());
    if (!m) continue;
    const datos: Datos = {};
    // Los archivos los elige la persona en la tarjeta: la IA no puede ponerlos.
    const archivos = new Set(m.campos(c).filter((x) => x.tipo === "archivo").map((x) => x.clave));
    for (const [k, v] of Object.entries(p.datos)) if ((typeof v === "string" || typeof v === "number") && !archivos.has(k)) datos[k] = String(v);
    pasos.push(armarPaso(m, datos, c));
  }
  return pasos;
}

const BLOQUE_PLAN = /```plan\s*([\s\S]*?)(?:```|$)/;

/**
 * Lo que se le suma al mensaje de una charla libre (ShadyAI en el panel) para que cualquier modelo pueda proponer
 * pasos: responde con sus palabras y, si hay algo que hacer, cierra con un bloque «plan» que lee `leerPlanIa`.
 */
export function guiaManos(manos: string, op: { hayVideo: boolean; contexto?: string }): string {
  return [
    "(Instrucciones de Geeper. Estás dentro de Geeper y puedes HACER cosas por la persona con las «manos» de abajo.",
    `Si pide que hagas algo que esas manos hacen, dilo en una o dos frases y termina con los pasos en orden (hasta ${TOPE_PASOS}), así:`,
    '```plan\n[{"mano": "id", "datos": {"clave": "valor"}}]\n```',
    "Pon sólo los datos que dio; lo que falte, Geeper se lo pregunta. La persona aprueba el plan antes de que empiece: no digas que ya está hecho.",
    "Si te da un plan ya escrito para ejecutar, conviértelo en pasos con sus datos completos; lo que ninguna mano haga, dilo en una frase.",
    "Si pide varias cosas, encadénalas en un solo plan. Si pide cambiar cómo funciona Geeper (un botón, un arreglo, una función), usa shady.pedir.",
    "Si sólo pregunta o conversa, responde normal y sin bloque. No inventes manos, y no hagas nada que no pidió.",
    op.contexto ? `\nLo que sabes de Geeper:\n${op.contexto}` : "",
    `\nManos (id(datos; ? = opcional; = opciones válidas): qué hace):\n${manos}`,
    op.hayVideo ? "Hay un video abierto.)" : "No hay un video abierto.)",
  ].filter(Boolean).join("\n");
}

/** Separa la respuesta de su bloque «plan». Un bloque mal escrito se quita y no propone nada. */
export function leerPlanIa(respuesta: string): { texto: string; plan: z.infer<typeof PlanIa> } {
  const bloque = BLOQUE_PLAN.exec(respuesta);
  if (!bloque) return { texto: respuesta, plan: [] };
  const texto = respuesta.replace(BLOQUE_PLAN, "").trim();
  try {
    return { texto, plan: z.array(PasoIa).parse(JSON.parse(bloque[1]!)).slice(0, TOPE_PASOS) };
  } catch {
    return { texto, plan: [] };
  }
}

// ---- Ejecutar ------------------------------------------------------------------------------------------

export const PedidoManos = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("entender"), texto: z.string().trim().min(1).max(4000), proyecto: z.string().max(80).nullable().optional() }),
  z.object({ accion: z.literal("guia"), texto: z.string().max(20_000), proyecto: z.string().max(80).nullable().optional() }),
  z.object({ accion: z.literal("leer"), texto: z.string().max(200_000) }),
  z.object({ accion: z.literal("revisarEnvio"), datos: z.record(z.string(), z.string().max(4000)), proyecto: z.string().min(1).max(80) }),
  z.object({ accion: z.literal("hacer"), mano: z.string().max(40), datos: z.record(z.string(), z.string().max(4000)).default({}), proyecto: z.string().max(80).nullable().optional() }),
  z.object({ accion: z.literal("armar"), mano: z.string().max(40), datos: z.record(z.string(), z.string().max(4000)).default({}) }),
]);

/** Lo que devuelve un paso hecho. `proyecto`: el video con el que siguen los pasos de después. */
export interface ResultadoMano {
  trabajo?: string;
  texto: string;
  href?: string;
  proyecto?: string;
  /** Hay que esperar a que el video termine sus trabajos antes del paso siguiente. */
  esperar?: boolean;
  /** Para los pasos que hace la página: pasarle el pedido a otra IA. */
  delegar?: { a: "shady" | "app" | "programas"; pedido: string; app?: string };
  /** Una página fuera de la app a la que hay que ir (dar permiso en una red social). */
  abrir?: string;
}
