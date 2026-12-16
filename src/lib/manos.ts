/**
 * Las «manos» del asistente: lo que puede hacer por la persona desde cualquier página, no sólo decirle adónde ir.
 *
 * Cada mano es una acción que Geeper ya tiene (crear un video, traducirlo, publicarlo, crear una web, instalar una
 * app…): la ejecuta `manos-servidor.ts` llamando a la misma ruta de la API que usa el botón de su página, así que
 * valida y encola igual. Este archivo es puro (sin disco ni base): la lista, cómo se reconoce un pedido sin IA
 * (también varios pasos encadenados: «crea un video sobre X, tradúcelo al inglés y publícalo») y cómo se arma cada
 * paso para mostrarlo antes de hacerlo. Nada corre sin el «sí» de la persona; publicar pide un segundo «sí».
 */
import { z } from "zod";
import type { IdDestino } from "./destinos";

export type Datos = Record<string, string>;

export interface Campo {
  clave: string;
  etiqueta: string;
  tipo: "texto" | "largo" | "enlace" | "opcion";
  opciones?: { valor: string; etiqueta: string }[];
  requerido?: boolean;
}

/** Lo que el servidor sabe y el reconocedor necesita: apps de Media y cuentas conectadas para publicar. */
export interface Catalogo {
  apps: { id: string; nombre: string }[];
  cuentas: { red: string; nombre: string }[];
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

const SIN_DATOS: Datos = {};

const primero = <T>(lista: [RegExp, T][], t: string): T | undefined => lista.find(([r]) => r.test(t))?.[1];

/** La app de Media que nombra el pedido («vectorcraft», «vector craft», «filmcraft»…). */
function appNombrada(t: string, c: Catalogo): string | undefined {
  const plano = t.replace(/\s+/g, "");
  return c.apps.find((a) => plano.includes(normalizar(a.nombre).replace(/\s+/g, "")) || plano.includes(a.id))?.id;
}

const nombreApp = (id: string | undefined, c: Catalogo) => c.apps.find((a) => a.id === id)?.nombre ?? id ?? "la app";
const nombreRed = (red: string | undefined, c: Catalogo) => c.cuentas.find((x) => x.red === red)?.nombre ?? red ?? "la red";

const opcionesApps = (c: Catalogo) => c.apps.map((a) => ({ valor: a.id, etiqueta: a.nombre }));

const PRIVACIDAD: Datos = { publico: "a la vista de todos", no_listado: "sólo con el enlace", privado: "privado (sólo tú)" };

// ---- Las manos ---------------------------------------------------------------------------------------

export const MANOS: Mano[] = [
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
    reconocer: (t, original) => {
      if (!/\bmusica\b/.test(t) || !/\b(pon|ponle|agrega|agregale|anade|crea|creale|genera|haz|hazle|cambia|cambiale|otra|nueva|compon)\b/.test(t)) return null;
      const animo = primero(ANIMOS, t);
      const descripcion = despuesDe(original, /\bm[uú]sica\b.*?\bcon\s/i)?.slice(0, 300);
      return { ...(animo ? { animo } : {}), ...(descripcion ? { descripcion } : {}) };
    },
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
      { clave: "red", etiqueta: "¿Dónde?", tipo: "opcion", requerido: true, opciones: c.cuentas.map((x) => ({ valor: x.red, etiqueta: x.nombre })) },
      { clave: "privacidad", etiqueta: "¿Quién lo ve?", tipo: "opcion", opciones: Object.entries(PRIVACIDAD).map(([valor, etiqueta]) => ({ valor, etiqueta })) },
    ],
    resumen: (d, c) => `Publicarlo en ${d.red ? nombreRed(d.red, c) : "una red"}, ${PRIVACIDAD[d.privacidad ?? "publico"] ?? d.privacidad}`,
    aparte: (d, c) => `Se va a publicar en ${nombreRed(d.red, c)}, ${PRIVACIDAD[d.privacidad ?? "publico"]}. Lo publicado lo puede ver otra gente. ¿Lo publico?`,
    reconocer: (t, _o, c) => {
      if (!/\b(publica|publicalo|publicala|publicar|sube(lo|la)?|subir|comparte(lo)?|postea(lo)?)\b/.test(t)) return null;
      if (/\b(archivo|foto|imagen|musica|cancion|logo)\b/.test(t) && !/\bvideo\b/.test(t)) return null;
      const red = primero(REDES, t) ?? (c.cuentas.length === 1 ? c.cuentas[0]!.red : undefined);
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
    if (campo.tipo === "opcion" && campo.opciones && !campo.opciones.some((o) => o.valor === v)) continue;
    limpio[campo.clave] = v.trim().slice(0, campo.tipo === "largo" ? 4000 : 400);
  }
  return limpio;
}

export function armarPaso(m: Mano, datos: Datos, c: Catalogo): Paso {
  const d = limpiarDatos(m, datos, c);
  const campos = m.campos(c);
  const faltan = campos.filter((x) => x.requerido && !d[x.clave]).map((x) => x.clave);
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

/** Reconoce sin IA uno o varios pasos en el pedido. Vacío si no es una orden que Geeper sepa hacer. */
export function entenderPedido(texto: string, c: Catalogo, op: { hayVideo: boolean }): Paso[] {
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
    const campos = m.campos(c).map((x) => `${x.clave}${x.requerido ? "" : "?"}${x.opciones?.length ? `=${x.opciones.map((o) => o.valor).slice(0, 25).join("|")}` : ""}`);
    return `- ${m.id}(${campos.join(", ")}): ${m.que}${m.usaProyecto ? " [sobre el video abierto o el que dejó el paso anterior]" : ""}`;
  }).join("\n");
}

export const PlanIa = z.array(z.object({ mano: z.string(), datos: z.record(z.string(), z.unknown()).default({}) })).max(5).default([]);

/** Pasa el plan de la IA a pasos válidos: descarta manos inventadas y datos que no existen. */
export function pasosDeIa(plan: z.infer<typeof PlanIa>, c: Catalogo): Paso[] {
  const pasos: Paso[] = [];
  for (const p of plan) {
    const m = manoPorId(p.mano.trim());
    if (!m) continue;
    const datos: Datos = {};
    for (const [k, v] of Object.entries(p.datos)) if (typeof v === "string" || typeof v === "number") datos[k] = String(v);
    pasos.push(armarPaso(m, datos, c));
  }
  return pasos;
}

// ---- Ejecutar ------------------------------------------------------------------------------------------

export const PedidoManos = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("entender"), texto: z.string().trim().min(1).max(4000), proyecto: z.string().max(80).nullable().optional() }),
  z.object({ accion: z.literal("hacer"), mano: z.string().max(40), datos: z.record(z.string(), z.string().max(4000)).default({}), proyecto: z.string().max(80).nullable().optional() }),
  z.object({ accion: z.literal("armar"), mano: z.string().max(40), datos: z.record(z.string(), z.string().max(4000)).default({}) }),
]);

/** Lo que devuelve un paso hecho. `proyecto`: el video con el que siguen los pasos de después. */
export interface ResultadoMano {
  texto: string;
  href?: string;
  proyecto?: string;
  /** Hay que esperar a que el video termine sus trabajos antes del paso siguiente. */
  esperar?: boolean;
  /** Para los pasos que hace la página: pasarle el pedido a otra IA. */
  delegar?: { a: "shady" | "app" | "programas"; pedido: string; app?: string };
}
