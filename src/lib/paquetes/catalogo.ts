/**
 * Plantillas de campaña: qué dice cada producto de la persona y cómo se adapta a cada plataforma.
 *
 * Los productos son sus repos (src/lib/productos.ts): lo que dicen de sí mismos (README, package.json o su
 * `geeper-producto.json`). Las afirmaciones nacen SIN aprobar: la persona confirma que el producto lo hace
 * hoy. Aquí no hay cifras, premios ni resultados inventados.
 */
import type { FichaRepo, IdProducto } from "../productos";
import type { IdSeccion } from "./secciones";
import { clientesDeProducto, type PlantillaCliente } from "./clientes";

export type Parte = "gancho" | "dolor" | "promesa" | "prueba" | "cta";

export interface Tema {
  id: string;
  nombre: string;
  marco: "pas" | "aida" | "bab" | "fab" | "4p" | "historia";
  gancho: string;
  dolor: string;
  promesa: string;
  prueba: string;
  cta: string;
  hipotesis: string;
  afirmaciones: { id: string; texto: string }[];
}

export interface InfoProducto {
  id: IdProducto;
  nombre: string;
  /** Una línea, en palabras simples. */
  que: string;
  audiencia: string;
  botonCta: PlantillaCliente["botonCta"];
  categoria: "ninguna";
  etiquetas: string[];
  temas: Tema[];
  /** Dónde llevar a la gente. Vacío = lo decide la persona (es lo primero que se le pide). */
  destino: string;
  /** De dónde sale la prueba de las afirmaciones, para que quien aprueba sepa qué confirmar. */
  fuente: string;
  /** Lo que mejor encaja con su audiencia: plataformas y calendario ya elegidos. */
  recomendadas: string[];
  calendario: string;
  /** Plantillas para los negocios que usan el producto (campañas «para un cliente»). */
  clientes: PlantillaCliente[];
}

/** Cómo se cuenta una función con cada marco: el texto que no depende de la función. */
const MARCOS_GENERICOS: { marco: Tema["marco"]; gancho: (n: string, f: string) => string; dolor: string; promesa: (n: string, f: string) => string; cta: (n: string) => string; hipotesis: string }[] = [
  {
    marco: "pas",
    gancho: () => "¿Esto todavía te quita tiempo cada semana?",
    dolor: "Hacerlo a mano o con varias herramientas sueltas se come horas que podrías dedicarle a lo importante.",
    promesa: (n, f) => `Con ${n}: ${minuscula(f, n)}.`,
    cta: (n) => `Conoce ${n}`,
    hipotesis: "Nombrar primero el problema atrae más a quien todavía no usa nada.",
  },
  {
    marco: "bab",
    gancho: () => "Antes, cada cosa en un lugar distinto. Ahora, todo en uno.",
    dolor: "Cuando todo vive en lugares distintos, algo siempre se pierde.",
    promesa: (n, f) => `${n} lo resuelve: ${minuscula(f, n)}.`,
    cta: () => "Mira cómo funciona",
    hipotesis: "Mostrar el antes y el después se entiende sin explicar funciones.",
  },
  {
    marco: "aida",
    gancho: (n) => `Esto es lo que hace ${n}.`,
    dolor: "Cuesta elegir una herramienta cuando no sabes qué hace de verdad.",
    promesa: (_n, f) => `${mayuscula(f)}.`,
    cta: () => "Pide una demostración",
    hipotesis: "Mostrar una función concreta engancha más que una promesa general.",
  },
  {
    marco: "fab",
    gancho: (n, f) => `${n}: ${minuscula(f, n)}.`,
    dolor: "Una función sola no dice nada si no sabes para qué te sirve.",
    promesa: (n) => `${n} lo hace por ti, para que te ocupes de lo tuyo.`,
    cta: (n) => `Descubre ${n}`,
    hipotesis: "Decir para qué sirve la función convence más que nombrarla.",
  },
];

/** Para seguir una frase. Si empieza con el nombre del producto, se queda con su mayúscula. */
const minuscula = (s: string, nombre: string) => (/^\p{Lu}\p{Ll}/u.test(s) && !s.startsWith(nombre) ? s[0]!.toLowerCase() + s.slice(1) : s).replace(/[.!]+$/, "");
const mayuscula = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s).replace(/[.!]+$/, "");

/** Los temas de un producto: los que trae escritos su repo o uno por función (hasta cuatro), sin aprobar. */
function temasDe(f: FichaRepo): Tema[] {
  if (f.escrito?.temas?.length) return f.escrito.temas;
  const funciones = f.funciones.length ? f.funciones.slice(0, 4) : [f.que || `Lo que ofrece ${f.nombre}`];
  return funciones.map((fn, i) => {
    const m = MARCOS_GENERICOS[i % MARCOS_GENERICOS.length]!;
    const id = `f${i + 1}`;
    return {
      id, nombre: fn.length > 50 ? `${fn.slice(0, 49).replace(/\s+\S*$/, "")}…` : mayuscula(fn), marco: m.marco,
      gancho: m.gancho(f.nombre, fn), dolor: m.dolor, promesa: m.promesa(f.nombre, fn),
      prueba: `${f.nombre} lo incluye hoy.`, cta: m.cta(f.nombre), hipotesis: m.hipotesis,
      afirmaciones: [{ id: `af-${id}`, texto: `${f.nombre}: ${minuscula(fn, f.nombre)}` }],
    };
  });
}

/** Todo lo que una campaña necesita de un producto, armado con lo que dice su repo. */
export function infoProducto(f: FichaRepo): InfoProducto {
  const e = f.escrito;
  return {
    id: f.id,
    nombre: f.nombre,
    que: f.que,
    audiencia: e?.audiencia || (f.que ? `Quien necesita lo que hace ${f.nombre}: ${minuscula(f.que, f.nombre)}.` : `Quien puede usar ${f.nombre}.`),
    botonCta: e?.botonCta ?? "Más información",
    categoria: "ninguna",
    etiquetas: f.etiquetas,
    temas: temasDe(f),
    destino: f.web,
    fuente: e?.temas?.length
      ? `Lo que el repo de ${f.nombre} dice de sí mismo y lo que confirmas que hoy hace el producto`
      : `Las funciones que lista el README del repo de ${f.nombre}; confirma que el producto las hace hoy`,
    recomendadas: e?.recomendadas ?? ["instagram-reels", "tiktok-infeed", "facebook-reels"],
    calendario: e?.calendario ?? "lanzamiento-4",
    clientes: clientesDeProducto(f),
  };
}

/** Cómo se adapta un mismo mensaje a cada plataforma: qué partes dice, en qué orden y qué cuidar. */
export interface PerfilPlataforma {
  /** Id de ubicación de Anuncios (lib/anuncios/catalogo.ts). */
  ubicacion: string;
  partes: Parte[];
  /** Hora de partida, para ajustarla luego con «Cómo les fue». */
  hora: string;
  /** Cuántas etiquetas llevar. */
  etiquetas: number;
  /** Veces por semana con las que arranca el plan en esta plataforma. */
  porSemana: number;
  consejos: string[];
}

export const PERFILES: PerfilPlataforma[] = [
  { ubicacion: "tiktok-infeed", partes: ["gancho", "dolor", "promesa", "cta"], hora: "19:00", etiquetas: 4, porSemana: 3,
    consejos: ["El gancho en la primera frase: si no engancha en dos segundos, se pasan.", "Subtítulos grandes y un solo mensaje por video.", "Tono cercano, como hablar con un conocido."] },
  { ubicacion: "instagram-reels", partes: ["gancho", "promesa", "prueba", "cta"], hora: "12:30", etiquetas: 5, porSemana: 3,
    consejos: ["Imagen cuidada y texto corto en pantalla.", "Cuida que el texto no quede detrás de los botones de la app.", "Las etiquetas van al final de la descripción."] },
  { ubicacion: "youtube-shorts", partes: ["gancho", "dolor", "promesa", "prueba", "cta"], hora: "18:00", etiquetas: 3, porSemana: 2,
    consejos: ["Un título claro: YouTube lo usa para buscar.", "Puede explicar un poco más que TikTok.", "Cierra con una pregunta para que comenten."] },
  { ubicacion: "instagram-stories", partes: ["gancho", "promesa", "cta"], hora: "09:00", etiquetas: 0, porSemana: 4,
    consejos: ["Muy corto: una sola idea.", "Cierra con un llamado claro (un enlace o una pregunta).", "Desaparece en 24 horas: sirve para recordar y avisar."] },
  { ubicacion: "instagram-feed", partes: ["gancho", "dolor", "promesa", "prueba", "cta"], hora: "12:00", etiquetas: 5, porSemana: 2,
    consejos: ["Formato cuadrado: el mensaje se entiende aun sin sonido.", "Una descripción que se lea sola.", "Ideal para lo que quieres que se quede en tu perfil."] },
  { ubicacion: "facebook-reels", partes: ["gancho", "dolor", "promesa", "cta"], hora: "20:00", etiquetas: 2, porSemana: 2,
    consejos: ["Funciona bien con quien ya sigue tu página.", "Pocas etiquetas, mejor una pregunta al final.", "Mensaje práctico y fácil de compartir."] },
  { ubicacion: "facebook-feed", partes: ["gancho", "dolor", "promesa", "prueba", "cta"], hora: "11:00", etiquetas: 2, porSemana: 2,
    consejos: ["Cuadrado y con subtítulos: muchos lo ven sin sonido.", "Un texto de acompañamiento breve y con el enlace.", "Útil para negocios locales."] },
  { ubicacion: "linkedin-video", partes: ["gancho", "dolor", "promesa", "prueba", "cta"], hora: "08:30", etiquetas: 3, porSemana: 2,
    consejos: ["Tono más serio y de negocio.", "Habla del resultado para el negocio, no de la función.", "Mejor entre semana, por la mañana."] },
  { ubicacion: "youtube-instream", partes: ["gancho", "dolor", "promesa", "prueba", "cta"], hora: "18:00", etiquetas: 3, porSemana: 1,
    consejos: ["Formato horizontal: más espacio para explicar.", "Lo importante en los primeros segundos: se puede saltar.", "Sólo si lo vas a pautar como anuncio."] },
];

export function perfil(ubicacion: string): PerfilPlataforma | undefined {
  return PERFILES.find((p) => p.ubicacion === ubicacion);
}

/** Piezas que no son un video con guion: se hacen en otra sección. */
export interface PiezaSeccion {
  seccion: Exclude<IdSeccion, "nuevo-video" | "resultados">;
  nombre: (p: string, t: Tema) => string;
  nota: (p: string, t: Tema) => string;
}

export const PIEZAS_SECCION: PiezaSeccion[] = [
  { seccion: "avatares", nombre: (p, t) => `Presentador: ${t.nombre}`, nota: (p, t) => `Una persona dice a cámara el guion de «${t.nombre}». Crea o elige tu avatar en Avatares.` },
  { seccion: "clips", nombre: (p) => `Clips de una demostración de ${p}`, nota: (p) => `Graba entre 3 y 5 minutos de ${p} en pantalla, explicando un caso real, y saca los mejores momentos en Clips.` },
  { seccion: "escenas-3d", nombre: (p) => `Título animado de ${p}`, nota: (p, t) => `Título en 3D, listo para pegar. Texto principal: «${p}». Línea de abajo: «${t.promesa}». Úsalo para abrir o cerrar los videos; Escenas 3D tiene plantillas.` },
  { seccion: "workflows", nombre: (p) => `Imagen de portada de ${p}`, nota: (p, t) => `Descripción lista para la IA: «fondo limpio y moderno para ${p}, pensado para un negocio pequeño; tema: ${t.nombre.toLowerCase()}; sin texto, sin logos ajenos y sin personas reales». Revisa el resultado antes de usarlo.` },
  { seccion: "invitaciones", nombre: (p) => `Invitación a una demostración de ${p}`, nota: (p, t) => `Invitación lista para llenar. Título: «Demostración en vivo de ${p}». Texto: «${t.promesa} Confirma tu lugar.» Sólo falta la fecha y la hora de la demostración.` },
  { seccion: "juegos", nombre: (p) => `Minijuego de ${p}`, nota: (p) => `Un juego corto con la marca ${p} para que la gente interactúe. Opcional: empieza por los videos.` },
];
