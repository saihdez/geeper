/**
 * Las piezas que existen: tipos de sección con sus variantes y campos, objetivos y estilos. La persona
 * (y más adelante la IA) sólo elige de aquí. Puro: sirve en el navegador.
 */
import type { IdPreset } from "../perfil";
import { temaDeAspecto } from "./aspecto";
import { TEMAS, type Datos, type IdObjetivo, type IdTema, type IdTipo, type NegocioWeb, type Web } from "./esquema";

/** Lo que se escribe a mano; las imágenes y el dibujo van aparte. */
type Campo = Exclude<keyof Datos, "imagenes" | "telon" | "dibujo">;

export interface TipoSeccion {
  nombre: string;
  /** La primera es la de partida. */
  variantes: string[];
  campos: Campo[];
  /** Menú arriba y pie abajo: no se quitan ni se mueven. */
  fija?: boolean;
  /** Todavía no se ofrece en «Agregar sección» (falta cómo poner sus imágenes). */
  oculta?: boolean;
  /** Sale aunque no tenga puntos: trae otra cosa que mostrar. */
  sinPuntos?: boolean;
}

export const CATALOGO: Record<IdTipo, TipoSeccion> = {
  menu: { nombre: "Menú", variantes: ["simple", "flotante", "centrado", "pantalla"], campos: ["sobretitulo", "boton"], fija: true },
  portada: { nombre: "Portada", variantes: ["centrada", "lateral", "luz"], campos: ["sobretitulo", "titulo", "texto", "boton"] },
  objeto: { nombre: "Objeto que gira", variantes: ["giro"], campos: ["titulo", "texto"], oculta: true },
  beneficios: { nombre: "Beneficios", variantes: ["tarjetas", "mosaico", "lista"], campos: ["sobretitulo", "titulo", "texto", "items"] },
  pasos: { nombre: "Paso a paso", variantes: ["fila", "vertical"], campos: ["sobretitulo", "titulo", "texto", "items"] },
  muestra: { nombre: "Lo que haces, con imagen", variantes: ["alternada"], campos: ["sobretitulo", "titulo", "texto", "items"] },
  detalle: { nombre: "Todo lo que incluye", variantes: ["columnas", "etiquetas"], campos: ["sobretitulo", "titulo", "texto", "items"] },
  precios: { nombre: "Precios", variantes: ["planes"], campos: ["sobretitulo", "titulo", "texto", "boton", "items"] },
  opiniones: { nombre: "Opiniones", variantes: ["tarjetas", "grande"], campos: ["sobretitulo", "titulo", "items"] },
  equipo: { nombre: "Equipo", variantes: ["tarjetas", "renglones"], campos: ["sobretitulo", "titulo", "texto", "items"] },
  galeria: { nombre: "Fotos", variantes: ["cuadricula", "desliza"], campos: ["titulo", "texto", "items"] },
  aliados: { nombre: "Con quién trabajas", variantes: ["fila", "cinta"], campos: ["titulo", "items"] },
  preguntas: { nombre: "Preguntas", variantes: ["plegadas", "abiertas"], campos: ["titulo", "items"] },
  lugar: { nombre: "Dónde estás y horario", variantes: ["datos"], campos: ["titulo", "texto", "items"], sinPuntos: true },
  llamado: { nombre: "Llamado a escribir", variantes: ["banda", "tarjeta", "contactos"], campos: ["titulo", "texto", "boton"] },
  pie: { nombre: "Pie de página", variantes: ["minimo", "columnas", "gigante"], campos: ["texto"], fija: true },
};

export const ETIQUETAS: Record<Campo, string> = {
  sobretitulo: "Texto pequeño de arriba",
  titulo: "Título",
  texto: "Texto",
  boton: "Texto del botón",
  items: "Puntos",
};

export const NOMBRE_OBJETIVO: Record<IdObjetivo, string> = {
  escriban: "Que me escriban",
  vender: "Vender algo",
  mostrar: "Mostrar mis trabajos",
  lanzamiento: "Anunciar un lanzamiento",
  evento: "Anunciar un evento",
};

export interface Tema {
  nombre: string;
  descripcion: string;
  titulos: string;
  texto: string;
  fondo: string;
  /** Fondo de las tarjetas. */
  superficie: string;
  tinta: string;
  tenue: string;
  borde: string;
  /** Color principal si el negocio no tiene el suyo. */
  acento: string;
  radio: string;
  /** Grosor de los títulos; sin él, 700. */
  peso?: number;
  /** Fondo de la franja que contrasta; sin él, la tinta (o la superficie en un estilo oscuro). */
  banda?: string;
  /** Lo que hace distinto al estilo además de colores y letras: bordes, esquinas, sombras. CSS que va al final. */
  rasgos?: string;
  /** Manchas suaves de color detrás de toda la página (malla.ts); el fondo toma el tono del negocio. */
  malla?: boolean;
  /** Sólo el de una marca: su botón y su letra mandan sobre el color del negocio. */
  propio?: { boton: string; sobreBoton: string; peso: number; banda: string };
}

export const ESTILOS: Record<IdTema, Tema> = {
  limpio: { nombre: "Limpio", descripcion: "Claro y ordenado", titulos: "DM Sans", texto: "DM Sans", fondo: "#ffffff", superficie: "#f3f4f6", tinta: "#111418", tenue: "#4b5260", borde: "#e2e4e9", acento: "#1d4ed8", radio: "10px" },
  nocturno: { nombre: "Nocturno", descripcion: "Oscuro y moderno", titulos: "Space Grotesk", texto: "Inter", fondo: "#0c0e13", superficie: "#161a22", tinta: "#f2f4f8", tenue: "#a7aebd", borde: "#272d3a", acento: "#5eead4", radio: "4px" },
  calido: { nombre: "Cálido", descripcion: "Crema con letra de revista", titulos: "Playfair Display", texto: "Inter", fondo: "#faf5ec", superficie: "#f1e8d8", tinta: "#2a2118", tenue: "#5f5244", borde: "#e0d3bd", acento: "#9a3b1b", radio: "2px" },
  // De aquí en adelante, materiales de Hallmark (Together AI, MIT) llevados a las secciones de Geeper (docs/DECISIONES.md).
  huerta: {
    nombre: "Huerta", descripcion: "Natural, crema y verde hoja", titulos: "Vollkorn", texto: "Hanken Grotesk", peso: 600,
    fondo: "#f7f1df", superficie: "#eee6d1", tinta: "#072311", tenue: "#4d5d4c", borde: "#c7c9b8", acento: "#1f6a19", radio: "999px",
    rasgos: ".sec h1,.sec h2{letter-spacing:-.012em}.sec .tarjetas>li,.planes>li,.sec.llamado-tarjeta .cuadro,.foto img{border-radius:4px}",
  },
  velada: {
    nombre: "Velada", descripcion: "Oscuro y cálido, de noche", titulos: "Young Serif", texto: "Instrument Sans", peso: 400,
    fondo: "#0f0a06", superficie: "#19120e", tinta: "#efe7d8", tenue: "#b3a99c", borde: "#372f28", acento: "#e89f92", radio: "999px", banda: "#271d17",
    rasgos: ".sec h1,.sec h2{letter-spacing:-.012em;line-height:1.1}.sec .tarjetas>li,.planes>li,.foto img{border-radius:14px}",
  },
  bosque: {
    nombre: "Bosque", descripcion: "Verde profundo y elegante", titulos: "Prata", texto: "Manrope", peso: 400,
    fondo: "#032615", superficie: "#001b0d", tinta: "#eee7d8", tenue: "#b2c8b5", borde: "#224230", acento: "#cae430", radio: "999px", banda: "#eee7d8",
    rasgos: ".sec h1,.sec h2{letter-spacing:-.005em;line-height:1.12}.sec h1,.sec h2,.sec h3,.marca{font-synthesis:none}.sec .lista{border-top:1.5px solid var(--luz)}.sec .lista li:first-child{border-top:0}.sec .tarjetas>li,.planes>li,.sec.llamado-tarjeta .cuadro{border-radius:0}",
  },
  galeria: {
    nombre: "Galería", descripcion: "Blanco frío para lucir tu trabajo", titulos: "Hedvig Letters Serif", texto: "Instrument Sans", peso: 400,
    fondo: "#f1f7f8", superficie: "#e5edef", tinta: "#030e1a", tenue: "#4f5961", borde: "#c4cccf", acento: "#e97219", radio: "3px",
    rasgos: ".sec h1,.sec h2{letter-spacing:-.022em}.foto:not(.dibujo) img{width:auto;max-width:100%;margin-inline:auto;box-shadow:1px 2px 0 rgb(3 14 26/.07),10px 18px 36px -14px rgb(3 14 26/.32)}",
  },
  agua: {
    nombre: "Agua", descripcion: "Luminoso, suave y tranquilo", titulos: "Funnel Display", texto: "Funnel Sans", peso: 400,
    fondo: "#faf9f5", superficie: "#eaf3f6", tinta: "#0e1f2c", tenue: "#4d5b66", borde: "#d7dde1", acento: "#006c9c", radio: "999px",
    rasgos: ".sec .tarjetas>li,.planes>li{border-color:transparent;border-radius:22px;box-shadow:18px 28px 48px -26px rgb(0 108 156/.38),2px 3px 6px -2px rgb(14 31 44/.12)}.planes>li.destacado{border-color:var(--acento)}.foto img{border-radius:22px}",
  },
  vitrina: {
    nombre: "Vitrina", descripcion: "Letra ancha y bordes firmes", titulos: "Syne", texto: "Onest", peso: 700,
    fondo: "#f5f1eb", superficie: "#e9e4dc", tinta: "#0f0d0b", tenue: "#55504c", borde: "#c5c0b8", acento: "#b14420", radio: "0px",
    rasgos: ".sec h1,.sec h2{letter-spacing:-.025em}.sec h1{font-size:clamp(2.2rem,5.8vw,4.9rem)}.sec .tarjetas,.planes{gap:2rem}.sec .tarjetas>li,.planes>li{background:#fefdfb;color:#0f0d0b;border:1px solid var(--tinta);box-shadow:10px 10px 0 color-mix(in srgb,var(--tinta) 16%,var(--fondo))}.planes>li.destacado{border:2px solid var(--acento)}",
  },
  cancha: {
    nombre: "Cancha", descripcion: "Letra alta y deportiva", titulos: "Saira Condensed", texto: "Instrument Sans", peso: 800,
    fondo: "#f6f9fc", superficie: "#ebeff2", tinta: "#00082e", tenue: "#4c5561", borde: "#b4b8bc", acento: "#c8e928", radio: "4px",
    rasgos: ".sec h1,.sec h2{text-transform:uppercase;letter-spacing:-.015em;line-height:1}.sec h1{font-size:clamp(3.2rem,9vw,7.5rem)}.sec h1.largo{font-size:clamp(2.6rem,6.4vw,5.2rem);line-height:1.02}.sec h2{font-size:clamp(2.5rem,6vw,4.8rem)}.sec .lista,.pasos-fila li{border-top:2px solid var(--tinta)}.sec .lista li:first-child{border-top:0}",
  },
  fruta: {
    nombre: "Fruta", descripcion: "Verde alegre y redondo", titulos: "Gabarito", texto: "Manrope", peso: 800,
    fondo: "#075930", superficie: "#004523", tinta: "#fdfcf8", tenue: "#d1e4d4", borde: "#3c8256", acento: "#ffb37c", radio: "16px", banda: "#ffe3cc",
    rasgos: ".sec h1,.sec h2{letter-spacing:-.025em}.sec h1{font-size:clamp(2.9rem,7.6vw,6.4rem);line-height:.98}.sec h1.largo{font-size:clamp(2.2rem,5vw,4.2rem);line-height:1.06}.sec .tarjetas>li,.planes>li,.foto img,.sec.llamado-tarjeta .cuadro{border-radius:24px}",
  },
  consulta: {
    nombre: "Consulta", descripcion: "Sereno, claro y cuidado", titulos: "Schibsted Grotesk", texto: "Instrument Sans", peso: 700,
    fondo: "#faf7ef", superficie: "#e4f3e9", tinta: "#0c1c16", tenue: "#4b5c54", borde: "#cbd6c9", acento: "#007948", radio: "12px",
    rasgos: ".sec .tarjetas>li,.planes>li{border-radius:14px;box-shadow:0 1px 2px rgb(12 28 22/.08),0 24px 48px -24px rgb(0 121 72/.35)}.foto img{border-radius:14px}",
  },
  // Glassmorphism sobre una malla de color. Sólo el menú desenfoca: es lo único que tiene contenido pasando por detrás.
  cristal: {
    nombre: "Cristal", descripcion: "Vidrio translúcido sobre color", titulos: "Onest", texto: "Onest", peso: 700, malla: true,
    fondo: "#2a0d18", superficie: "#391e28", tinta: "#fff6f2", tenue: "#ecd2d0", borde: "#5b414a", acento: "#ff8a4c", radio: "999px", banda: "#170710",
    rasgos: ".sec,.sec.f-alterna,body .g-alterna,body .g-enlaces{background:none}.sec .tarjetas>li,.planes>li,.sec.llamado-tarjeta .cuadro,body .g-tarjetas li,body .g-oferta,body .g-cuenta>div{background:linear-gradient(145deg,rgb(255 255 255/.1),rgb(255 255 255/.04));border:1px solid rgb(255 255 255/.24);border-radius:20px;box-shadow:inset 0 1px 0 rgb(255 255 255/.16),0 18px 40px -24px rgb(0 0 0/.6)}.planes>li.destacado{border:2px solid var(--acento)}.foto img{border-radius:20px}.menu-simple{background:color-mix(in srgb,var(--fondo) 82%,transparent);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)}@media(prefers-reduced-transparency:reduce){.menu-simple{background:var(--fondo);-webkit-backdrop-filter:none;backdrop-filter:none}body::before{display:none}}",
  },
  // Neumorphism: el relieve va en las tarjetas; los botones llevan color y borde, porque sólo con sombra no se distinguen.
  relieve: {
    nombre: "Relieve", descripcion: "Suave, con volumen y sombras", titulos: "Outfit", texto: "Onest", peso: 600,
    fondo: "#e7ebf1", superficie: "#dfe4ec", tinta: "#1b2430", tenue: "#48546a", borde: "#cbd3de", acento: "#b93d0e", radio: "14px",
    rasgos: ".sec,body{--carta:var(--fondo);--sombra:color-mix(in srgb,var(--fondo) 82%,#1b2b45);--brillo:color-mix(in srgb,var(--fondo) 15%,#fff)}.sec.f-alterna{--carta:var(--fondo);background:var(--fondo)}body .g-alterna{background:none}.sec.f-oscura{--sombra:color-mix(in srgb,var(--fondo) 55%,#000);--brillo:color-mix(in srgb,var(--fondo) 90%,#fff)}.sec .tarjetas>li,.planes>li,.sec.llamado-tarjeta .cuadro,body .g-tarjetas li,body .g-oferta,body .g-cuenta>div{border-color:transparent;border-radius:24px;box-shadow:10px 10px 24px var(--sombra),-10px -10px 24px var(--brillo)}.planes>li.destacado{border-color:var(--acento)}.sec .tarjetas,.planes,body .g-tarjetas{gap:1.75rem}.foto img{border-radius:24px}.sec .etiquetas li{border-color:transparent;box-shadow:inset 2px 2px 5px var(--sombra),inset -2px -2px 5px var(--brillo)}.sec .boton:not(.hueco){box-shadow:4px 4px 10px var(--sombra),-4px -4px 10px var(--brillo)}.sec .boton:not(.hueco):active{box-shadow:inset 3px 3px 7px rgb(0 0 0/.28)}@media(forced-colors:active){.sec .tarjetas>li,.planes>li,body .g-tarjetas li{border-color:CanvasText}}",
  },
};

/** Lo que nombra un negocio y el estilo que le va: pesa más que el tipo de negocio. Sin tildes y desde el comienzo de la palabra. */
const PISTAS: Partial<Record<IdTema, RegExp>> = {
  huerta: /(?<![a-z])(?:pan\b|panader|masa madre|cafe|miel|organic|finca|huerta|vivero|planta|semilla|artesanal|naturales|soda|desayuno|jabon)/g,
  velada: /(?<![a-z])(?:bar(?:es)?\b|cocteler|vino|cerveza|parrilla|cenas?\b|noche|sushi|pizz|tatuaj|barberia|musica en vivo|jazz)/g,
  bosque: /(?<![a-z])(?:jardin|bosque|montana|sendero|cabana|hotel|turismo|tour|reserva natural|destiler|paisaj)/g,
  galeria: /(?<![a-z])(?:arquitect|disen|foto|artes?\b|galeria|portafolio|ilustra|interior|agencia|marca)/g,
  agua: /(?<![a-z])(?:spa\b|piel|facial|manicur|masaj|estetic|piscina|natacion|dental|dentist|optica|yoga|limpieza)/g,
  vitrina: /(?<![a-z])(?:muebl|ceramic|zapat|ropa|bolso|joyer|decora|material|ferreter|piso|madera|repuesto)/g,
  cancha: /(?<![a-z])(?:gimnas|gym|crossfit|deport|futbol|padel|tenis|bici|cicl|carrera|entren|artes marciales|baile|torneo)/g,
  fruta: /(?<![a-z])(?:fruta|jugo|batido|helad|nino|infantil|juguet|fiesta|dulce|reposter|mascota|guarderia|verdura)/g,
  consulta: /(?<![a-z])(?:clinic|salud|medic|farmacia|psicolog|terapia|nutricion|contab|abogad|legal|seguro|cuidado|veterinar|asesor)/g,
  nocturno: /(?<![a-z])(?:software|sistema|aplicacion|app\b|servidor|ciberseg|videojueg|robot|datos)/g,
  cristal: /(?<![a-z])(?:startup|lanzamiento|inteligencia artificial|\bia\b|musica|dj\b|festival|concierto|streaming|cripto|agencia digital)/g,
  relieve: /(?<![a-z])(?:domotica|casa inteligente|hogar inteligente|audio|parlante|audifono|electrodomestic|meditacion|bienestar|gadget)/g,
};
const POR_NEGOCIO: Record<IdPreset, IdTema[]> = {
  restaurante: ["huerta", "velada", "bosque"],
  belleza: ["agua", "galeria", "huerta"],
  tienda: ["vitrina", "fruta", "galeria"],
  servicios: ["consulta", "limpio", "vitrina"],
  tecnologia: ["nocturno", "limpio", "cristal"],
  creador: ["galeria", "nocturno", "velada"],
  eventos: ["cancha", "velada", "cristal"],
  organizacion: ["huerta", "consulta", "fruta"],
  personal: ["galeria", "velada", "huerta"],
  generico: ["consulta", "galeria", "huerta"],
};

/** Reparte sin azar: el mismo negocio ve siempre lo mismo, y dos del mismo rubro no salen iguales. */
export const sorteo = (t: string) => [...t].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

/** Todos los estilos, del que mejor le va a este negocio al que menos. */
export function temasPara({ preset, nombre, descripcion }: Pick<NegocioWeb, "preset" | "nombre" | "descripcion">): IdTema[] {
  const dicho = `${nombre} ${descripcion ?? ""}`.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const puntos = (t: IdTema) => 2 * new Set(dicho.match(PISTAS[t] ?? /$^/g)).size + (POR_NEGOCIO[preset].includes(t) ? 1 : 0);
  return TEMAS.map((t) => ({ t, p: puntos(t), s: sorteo(nombre + t) })).sort((a, b) => b.p - a.p || a.s - b.s).map((x) => x.t);
}

/** El estilo con el que se pinta: el de la marca, si la web lo usa. */
export const temaDe = ({ estilo: e }: Pick<Web, "estilo">): Tema => (e.conMarca && e.marca ? temaDeAspecto(e.marca) : ESTILOS[e.tema]);
