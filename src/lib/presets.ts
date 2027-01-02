/**
 * Presets por tipo de negocio: los valores que cada pantalla trae ya puestos. `valoresPara` es una función
 * pura (perfil + sección → valores iniciales); el perfil sólo precarga, nunca obliga. Los textos no inventan
 * cifras ni resultados. Una prueba exige que cada valor exista en el catálogo de su pantalla.
 */
import type { Formato } from "./esquema";
import type { EstiloGeneracion } from "./estilos-generacion";
import type { Tipo as TipoInvitacion } from "./invitaciones/esquema";
import type { DatosPlantilla } from "./plantillas-esquema";
import { esNombreDeRelleno, IDS_PRESET, usoDe, type IdPreset, type PerfilNegocio, type Uso } from "./perfil";

export type Tono = "cercano" | "cuidado" | "practico" | "serio" | "directo" | "personal" | "emotivo" | "neutro";

export interface Preset {
  id: IdPreset;
  nombre: string;
  que: string;
  /** Ubicaciones de Anuncios (lib/anuncios/catalogo.ts), de la más importante a la menos. */
  plataformas: string[];
  /** Id de calendario (lib/paquetes/calendarios.ts). */
  calendario: string;
  forma: Formato;
  tono: Tono;
  /** Ánimo de la música libre (lib/animos-musica.ts). */
  animoMusica: string;
  /** Cuánto se trabaja cada escena (lib/estilos-generacion.ts). */
  estiloGeneracion: EstiloGeneracion;
  /** Voz de Kokoro en español. */
  voz: string;
  etiquetas: string[];
  /** Temas listos para un video: una línea cada uno, sin cifras. */
  temas: string[];
  /** Tipo de invitación que se ofrece primero (lib/invitaciones). */
  invitacion: TipoInvitacion;
  /** Color principal de partida si la persona no trae el suyo. */
  color: string;
  /** Tres presentadores para empezar sin foto (descripciones listas). */
  avatares: [string, string, string];
}

export const PRESETS: Record<IdPreset, Preset> = {
  restaurante: {
    id: "restaurante", nombre: "Restaurante o cafetería", que: "Platos, bebidas, horario y reservas.",
    plataformas: ["instagram-reels", "tiktok-infeed", "facebook-reels"], calendario: "constancia-8", forma: "9:16", tono: "cercano",
    animoMusica: "upbeat", estiloGeneracion: "rapido", voz: "ef_dora", etiquetas: ["#Comida", "#Restaurante"], color: "#c2410c",
    temas: ["El plato del día", "Cómo se prepara nuestra especialidad", "Horario y cómo reservar", "Lo que más piden nuestros clientes", "Un día en nuestra cocina", "Cómo llegar a nuestro local"],
    invitacion: "otro",
    avatares: ["Chef de unos 35 años con delantal oscuro, sonrisa amable", "Mesera joven con blusa blanca y pelo recogido, muy cordial", "Dueño de cafetería de unos 50 años, camisa de cuadros, tono cercano"],
  },
  belleza: {
    id: "belleza", nombre: "Salón, barbería, spa o estética", que: "Servicios, equipo y reservas de cita.",
    plataformas: ["instagram-reels", "tiktok-infeed", "facebook-reels"], calendario: "constancia-8", forma: "9:16", tono: "cuidado",
    animoMusica: "calm", estiloGeneracion: "rapido", voz: "ef_dora", etiquetas: ["#Belleza", "#Reservas"], color: "#be185d",
    temas: ["Antes y después de un servicio", "Reserva tu cita sin llamar", "Conoce al equipo", "Los servicios que ofrecemos", "Cómo cuidar tu look en casa", "Qué esperar en tu primera visita"],
    invitacion: "otro",
    avatares: ["Estilista de unos 30 años, pelo ondulado, ropa negra, sonrisa amable", "Barbero con barba cuidada y delantal de cuero", "Esteticista joven con uniforme claro, tono tranquilo"],
  },
  tienda: {
    id: "tienda", nombre: "Tienda o comercio", que: "Productos nuevos, cómo comprar y envíos.",
    plataformas: ["facebook-feed", "instagram-reels", "tiktok-infeed"], calendario: "constancia-8", forma: "9:16", tono: "practico",
    animoMusica: "upbeat", estiloGeneracion: "rapido", voz: "ef_dora", etiquetas: ["#Tienda", "#Compras"], color: "#0369a1",
    temas: ["Lo nuevo de la semana", "Cómo comprar y pagar", "Envíos: cómo te llega tu pedido", "Un producto, en 30 segundos", "Preguntas que nos hacen siempre", "Horario y cómo encontrarnos"],
    invitacion: "otro",
    avatares: ["Vendedora de unos 28 años con camiseta de la tienda, muy expresiva", "Dueño de comercio de unos 45 años, camisa celeste, cercano", "Chico joven con gorra y chaqueta, enérgico"],
  },
  servicios: {
    id: "servicios", nombre: "Servicios profesionales o pyme", que: "Qué haces, un caso real y cómo pedir una cotización.",
    plataformas: ["linkedin-video", "facebook-feed", "instagram-reels"], calendario: "lanzamiento-4", forma: "16:9", tono: "serio",
    animoMusica: "corporate", estiloGeneracion: "equilibrado", voz: "ef_dora", etiquetas: ["#Servicios", "#Negocios"], color: "#1e3a8a",
    temas: ["Qué hacemos y para quién", "Un caso real de un cliente", "Cómo pedir una cotización", "Cómo trabajamos, paso a paso", "Preguntas frecuentes", "Por qué elegirnos"],
    invitacion: "otro",
    avatares: ["Asesora de unos 40 años con saco azul, tono serio y claro", "Consultor con lentes y camisa blanca, seguro y amable", "Profesional joven con blazer gris, directo"],
  },
  tecnologia: {
    id: "tecnologia", nombre: "Software o tecnología", que: "Un producto digital: qué resuelve y cómo probarlo.",
    plataformas: ["linkedin-video", "instagram-reels", "facebook-feed"], calendario: "lanzamiento-4", forma: "9:16", tono: "directo",
    animoMusica: "corporate", estiloGeneracion: "rapido", voz: "ef_dora", etiquetas: ["#Tecnología", "#Software", "#Pymes"], color: "#4338ca",
    temas: ["El problema que resolvemos", "Una demostración en un minuto", "Cómo empezar", "Para quién es", "Lo que cambia en tu día a día", "Cómo pedir una prueba"],
    invitacion: "otro",
    avatares: ["Desarrolladora de unos 30 años, suéter oscuro, clara al explicar", "Fundador joven con camiseta lisa, entusiasta", "Robot simpático de metal azul con ojos grandes y luminosos"],
  },
  creador: {
    id: "creador", nombre: "Creador de contenido", que: "Videos cortos con tu voz y tu estilo.",
    plataformas: ["youtube-shorts", "tiktok-infeed", "instagram-reels"], calendario: "constancia-8", forma: "9:16", tono: "personal",
    animoMusica: "playful", estiloGeneracion: "rapido", voz: "ef_dora", etiquetas: ["#Shorts", "#Creador"], color: "#7c3aed",
    temas: ["Mi opinión sobre algo que está de moda", "Lo aprendí así", "Mis 3 consejos", "Lo que nadie te cuenta", "Una pregunta para ustedes", "Detrás de cámaras"],
    invitacion: "otro",
    avatares: ["Chica joven de pelo corto rosa, chaqueta de mezclilla, muy expresiva", "Chico con audífonos y sudadera, relajado", "Personaje de caricatura con gorra, divertido"],
  },
  eventos: {
    id: "eventos", nombre: "Eventos (bodas, XV, fiestas)", que: "Invitaciones y avisos para que todos lleguen.",
    plataformas: ["instagram-stories", "instagram-reels", "facebook-reels"], calendario: "prueba-2", forma: "9:16", tono: "emotivo",
    animoMusica: "romantic", estiloGeneracion: "rapido", voz: "ef_dora", etiquetas: ["#Evento", "#Celebración"], color: "#9d174d",
    temas: ["Estás invitado", "Cuenta regresiva para el gran día", "Cómo llegar y dónde estacionar", "Lo que necesitas saber antes de venir", "Un recuerdo del evento", "Gracias por acompañarnos"],
    invitacion: "boda",
    avatares: ["Organizadora de unos 35 años, vestido elegante, cálida", "Maestro de ceremonias con traje oscuro y corbata", "Chica joven con vestido de fiesta, alegre"],
  },
  organizacion: {
    id: "organizacion", nombre: "Grupo, causa o proyecto", que: "Una escuela, una iglesia, una asociación o un proyecto: qué hacen y cómo participar.",
    plataformas: ["facebook-reels", "instagram-reels", "facebook-feed"], calendario: "constancia-8", forma: "9:16", tono: "cercano",
    animoMusica: "upbeat", estiloGeneracion: "rapido", voz: "ef_dora", etiquetas: ["#Comunidad"], color: "#15803d",
    temas: ["Quiénes somos y qué hacemos", "Cómo participar", "Nuestra próxima actividad", "Una historia de nuestra comunidad", "Lo que logramos juntos", "Gracias a quienes ayudan"],
    invitacion: "otro",
    avatares: ["Voluntaria de unos 30 años con camiseta verde, sonrisa amable", "Maestro de unos 45 años con suéter, tono tranquilo", "Señora mayor de pelo blanco, blusa de flores, muy cálida"],
  },
  personal: {
    id: "personal", nombre: "Sólo para mí", que: "Recuerdos, familia, estudio o lo que quieras, sin vender nada.",
    plataformas: ["instagram-reels", "tiktok-infeed"], calendario: "constancia-8", forma: "9:16", tono: "personal",
    animoMusica: "upbeat", estiloGeneracion: "rapido", voz: "ef_dora", etiquetas: [], color: "#0e7490",
    temas: ["Un recuerdo que quiero guardar", "Un saludo para alguien especial", "Mi viaje", "Algo que aprendí", "Explico un tema para la clase", "Mi receta favorita"],
    invitacion: "cumpleanos",
    avatares: ["Mujer de unos 30 años, pelo castaño recogido, blusa blanca, sonrisa amable", "Hombre mayor con barba canosa y lentes redondos, suéter de lana", "Robot simpático de metal azul con ojos grandes y luminosos"],
  },
  generico: {
    id: "generico", nombre: "Otro tipo de negocio", que: "Lo básico para cualquier negocio.",
    plataformas: ["instagram-reels", "tiktok-infeed"], calendario: "constancia-8", forma: "9:16", tono: "neutro",
    animoMusica: "upbeat", estiloGeneracion: "rapido", voz: "ef_dora", etiquetas: [], color: "#0e7490",
    temas: ["Quiénes somos", "Lo que ofrecemos", "Cómo contactarnos", "Una pregunta frecuente", "Lo nuevo", "Gracias por elegirnos"],
    invitacion: "otro",
    avatares: ["Mujer de unos 30 años, pelo castaño recogido, blusa blanca, sonrisa amable", "Hombre mayor con barba canosa y lentes redondos, suéter de lana", "Robot simpático de metal azul con ojos grandes y luminosos"],
  },
};

const SOBRE: Record<Uso, { de: string; preguntas: string; cartas: string; premios: string }> = {
  negocio: { de: "mi negocio", preguntas: "el negocio", cartas: "los productos o servicios", premios: "premios y descuentos de ejemplo" },
  persona: { de: "mi tema favorito", preguntas: "el tema", cartas: "dibujos del tema", premios: "retos divertidos" },
  grupo: { de: "nuestro grupo", preguntas: "el grupo y lo que hace", cartas: "sus actividades", premios: "retos y actividades" },
};

/** Los tres minijuegos de partida: descripciones completas, listas para «Crear un juego». */
export function minijuegos(nombre: string, uso: Uso = "negocio"): string[] {
  const s = SOBRE[uso];
  const n = esNombreDeRelleno(nombre) ? s.de : nombre.trim();
  return [
    `Trivia de ${n}: preguntas sobre ${s.preguntas} con tres respuestas cada una; cada acierto suma un punto y al final se ve cuántos se lograron.`,
    `Memoria de ${n}: cartas boca abajo con ${s.cartas}; se voltean de dos en dos hasta encontrar todas las parejas.`,
    `Ruleta de ${n}: una rueda con ${s.premios} que gira al tocar un botón y muestra qué salió.`,
  ];
}

export const LISTA_PRESETS: Preset[] = IDS_PRESET.map((id) => PRESETS[id]);

export const SECCIONES_PRESET = ["nuevo-video", "clips", "avatares", "escenas-3d", "imagenes", "invitaciones", "juegos", "anuncios", "estilo"] as const;
export type SeccionPreset = (typeof SECCIONES_PRESET)[number];

/** Estilo de canal con el que partir: neutro, sin marca. El id es de cuando era el de Dimerso y está guardado en los videos. */
export const ESTILO_INICIAL = "dimerso";
/** El estilo propio, hecho con «Tu negocio» (estilo-negocio.ts). */
export const ESTILO_NEGOCIO = "mi-negocio";

/**
 * Cada negocio tiene su estilo, para que rehacer un video no le ponga la marca de otro. El que ya usaba
 * `mi-negocio` (el «dueño») se queda con ese nombre; los demás llevan su id.
 */
export const slugEstilo = (idNegocio: string, dueno: string | null) => (!dueno || idNegocio === dueno ? ESTILO_NEGOCIO : `${ESTILO_NEGOCIO}-${idNegocio}`);
export const esEstiloDeNegocio = (slug: string) => slug === ESTILO_NEGOCIO || slug.startsWith(`${ESTILO_NEGOCIO}-`);

/** El perfil del negocio en uso, con el nombre de su estilo (lo pone el servidor; en la web no hay). */
export type PerfilEnUso = PerfilNegocio & { slugEstilo?: string };
/** Falso sin nombre o con «Saltar por ahora»: no hay nombre que poner en un video. */
export const tieneNombrePropio = (p: Pick<PerfilNegocio, "nombre">) => !esNombreDeRelleno(p.nombre);
/** Hay algo suyo que poner en un video: su nombre, sus colores o su logo. */
export const tieneEstiloPropio = (p: PerfilNegocio) => tieneNombrePropio(p) || !!p.colores || !!p.logo;
const CTA: Record<Uso, string> = { negocio: "Conócenos", persona: "Sígueme para más", grupo: "Súmate" };

export interface ValoresPorSeccion {
  "nuevo-video": { forma: Formato; estilo: string; voz: string; animoMusica: string; estiloGeneracion: EstiloGeneracion; temas: string[] };
  clips: { idioma: string; largoMin: number; largoMax: number; estilo: string };
  avatares: { voz: string; nombre: string; ejemplos: string[] };
  "escenas-3d": { color: string; texto: string };
  imagenes: { forma: Formato };
  invitaciones: { tipo: Preset["invitacion"]; whatsapp: string };
  juegos: { plantillas: string[] };
  anuncios: { marca: string; destino: string; plataformas: string[]; calendario: string; etiquetas: string[]; temas: string[]; tono: Tono };
  estilo: { nombre: string; color: string; cta: string };
}

/** El enlace guardado como «-» es el de «Saltar por ahora»: no se precarga. */
const enlaceReal = (p: PerfilNegocio) => (p.enlace.trim() === "-" ? "" : p.enlace.trim());

export function valoresPara<S extends SeccionPreset>(perfil: PerfilEnUso, seccion: S): ValoresPorSeccion[S];
export function valoresPara(perfil: PerfilEnUso, seccion: SeccionPreset): ValoresPorSeccion[SeccionPreset] {
  const pr = PRESETS[perfil.preset];
  const voz = perfil.voz ?? pr.voz;
  const color = perfil.colores?.principal ?? pr.color;
  const plataformas = perfil.redes.length ? perfil.redes : pr.plataformas;
  const nombre = tieneNombrePropio(perfil) ? perfil.nombre.trim() : "";
  const uso = usoDe(perfil.preset);
  const propio = tieneEstiloPropio(perfil) ? (perfil.slugEstilo ?? ESTILO_NEGOCIO) : ESTILO_INICIAL;
  switch (seccion) {
    case "nuevo-video":
      return { forma: pr.forma, estilo: propio, voz, animoMusica: pr.animoMusica, estiloGeneracion: pr.estiloGeneracion, temas: pr.temas };
    case "clips":
      return { idioma: perfil.idioma, largoMin: 15, largoMax: 60, estilo: propio };
    case "avatares":
      return { voz, nombre, ejemplos: pr.avatares };
    case "escenas-3d":
      return { color, texto: nombre };
    case "imagenes":
      return { forma: pr.forma };
    case "invitaciones":
      return { tipo: pr.invitacion, whatsapp: enlaceReal(perfil) };
    case "juegos":
      return { plantillas: minijuegos(nombre, uso) };
    case "anuncios":
      return { marca: nombre, destino: enlaceReal(perfil), plataformas, calendario: pr.calendario, etiquetas: pr.etiquetas, temas: pr.temas, tono: pr.tono };
    case "estilo":
      return { nombre, color, cta: !nombre ? "" : uso === "negocio" && enlaceReal(perfil) ? "Escríbenos" : CTA[uso] };
  }
}

/** La tarjeta final con ese nombre. Sin nombre no hay tarjeta; el estilo neutro no la trae y al ponerle uno aparece. */
export const cierreCon = (titulo: string, antes?: DatosPlantilla["tarjetaFinal"]): DatosPlantilla["tarjetaFinal"] =>
  titulo.trim() ? { ...antes, titulo, duracion: antes?.duracion || 2.8 } : { titulo: "", duracion: 0 };
