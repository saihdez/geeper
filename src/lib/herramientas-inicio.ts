/**
 * Las herramientas de la portada («¿Qué vas a crear hoy?»), en el orden en que se ven. Cada una lleva a algo
 * que ya funciona en Geeper:
 * - `ruta`: una página de Geeper (las apps Craft se abren en /media/<app> y, si faltan, ahí se instalan).
 * - `escritorio`: un programa aparte que Geeper abre (ArtCraft, Avnac); `donde` dice qué elegir dentro.
 * Los iconos son trazos propios de 24×24 (no se copian los de ArtCraft, que son marca).
 */
export type GrupoHerramienta = "crear" | "editar" | "publicar";

export interface Herramienta {
  id: string;
  grupo: GrupoHerramienta;
  titulo: string;
  texto: string;
  /** Color del cuadro del icono. */
  color: string;
  /** Trazos SVG (atributo `d`) en una caja de 24×24. */
  icono: string;
  ruta?: string;
  /** Programa de escritorio que se abre en vez de una página. */
  escritorio?: { app: "artcraft" | "avnac"; donde?: string };
  /** App de /api/media que tiene que estar instalada (para decir «se instala una vez»). */
  app?: string;
  insignia?: "nuevo" | "beta";
}

export const GRUPOS_HERRAMIENTAS: { id: GrupoHerramienta; titulo: string }[] = [
  { id: "crear", titulo: "Crear" },
  { id: "editar", titulo: "Editar" },
  { id: "publicar", titulo: "Publicar" },
];

const I = {
  video: "M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4",
  imagen: "M4 4h16v16H4zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M20 15l-5-5L5 20",
  musica: "M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  tijera: "M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12",
  persona: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0",
  escena: "M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10",
  cubo: "M21 16V8l-9-5-9 5v8l9 5zM3.3 7 12 12l8.7-5M12 22V12",
  angulos: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10M12 1v4M12 19v4M1 12h4M19 12h4",
  tablero: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z",
  sobre: "M3 6h18v12H3zM3 6l9 7 9-7",
  web: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
  juego: "M6 11h4M8 9v4M15 12h.01M18 10h.01M17.3 5H6.7a4 4 0 0 0-4 3.6L2 15a3 3 0 0 0 5.2 2l1.6-2h6.4l1.6 2a3 3 0 0 0 5.2-2l-.7-6.4A4 4 0 0 0 17.3 5",
  lapiz: "M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z",
  cuadros: "M7 3h14v14H7zM3 7v14h14M11 13l3-3 3 3",
  varita: "m15 4 5 5M4 20 16 8M17 3v2M21 7h-2M7 3v2M3 7h2",
  peliculas: "M3 4h18v16H3zM3 9h18M3 15h18M8 4v5M16 4v5M8 15v5M16 15v5",
  pluma: "M12 19l7-7 3 3-7 7zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18zM2 2l7.6 7.6M11 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4",
  destello: "M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z",
  megafono: "M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1M16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14",
  enlace: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  grafica: "M3 3v18h18M7 15l4-4 3 3 5-6",
};

export const HERRAMIENTAS: Herramienta[] = [
  { id: "video", grupo: "crear", titulo: "Crear un video", texto: "De una idea a un video con voz, música y subtítulos.", color: "#60a5fa", icono: I.video, ruta: "/nuevo" },
  { id: "imagen", grupo: "crear", titulo: "Crear una imagen", texto: "Escribe lo que quieres ver y sale la imagen.", color: "#a78bfa", icono: I.imagen, ruta: "/workflows" },
  { id: "audio", grupo: "crear", titulo: "Música y voz", texto: "Una canción o una voz que lee tu texto.", color: "#f472b6", icono: I.musica, escritorio: { app: "artcraft", donde: "Audio" } },
  { id: "clips", grupo: "crear", titulo: "Clips de un video largo", texto: "Saca los mejores momentos de un directo o una grabación.", color: "#fb923c", icono: I.tijera, ruta: "/clips" },
  { id: "avatar", grupo: "crear", titulo: "Un presentador", texto: "Una cara que habla con tu voz o con una voz de Geeper.", color: "#34d399", icono: I.persona, ruta: "/avatares" },
  { id: "escena3d", grupo: "crear", titulo: "Escena en 3D", texto: "Títulos, logos, gráficos y productos en 3D para tus videos.", color: "#facc15", icono: I.escena, ruta: "/escenas-3d" },
  { id: "objeto3d", grupo: "crear", titulo: "Un objeto en 3D", texto: "Una taza, un trofeo o un letrero con tus colores y tu texto.", color: "#22d3ee", icono: I.cubo, ruta: "/escenas-3d?forma=objeto" },
  { id: "angulos", grupo: "crear", titulo: "Ángulos", texto: "La misma foto vista desde otro lado.", color: "#a3e635", icono: I.angulos, escritorio: { app: "artcraft", donde: "Angles" }, insignia: "nuevo" },
  { id: "moodboard", grupo: "crear", titulo: "Tablero de ideas", texto: "Junta imágenes de referencia y crea a partir de ellas.", color: "#818cf8", icono: I.tablero, escritorio: { app: "artcraft", donde: "Moodboard" }, insignia: "beta" },
  { id: "invitacion", grupo: "crear", titulo: "Una invitación", texto: "Para una boda, un cumpleaños o tu evento, lista para mandar.", color: "#fda4af", icono: I.sobre, ruta: "/invitaciones" },
  { id: "web", grupo: "crear", titulo: "Una página web", texto: "La página de tu negocio, lista para compartir.", color: "#2dd4bf", icono: I.web, ruta: "/webs" },
  { id: "juego", grupo: "crear", titulo: "Un juego", texto: "Un juego sencillo que puedes jugar y grabar.", color: "#c084fc", icono: I.juego, ruta: "/juegos" },

  { id: "editar-foto", grupo: "editar", titulo: "Editar una foto", texto: "Recorta, retoca y arregla tus fotos.", color: "#38bdf8", icono: I.lapiz, ruta: "/media/photocraft", app: "photocraft" },
  { id: "editar-video", grupo: "editar", titulo: "Editar un video a mano", texto: "Corta y une tus videos en una línea de tiempo.", color: "#f87171", icono: I.peliculas, ruta: "/media/filmcraft", app: "filmcraft" },
  { id: "quitar-fondo", grupo: "editar", titulo: "Quitar el fondo", texto: "Deja sólo a la persona o el objeto de una foto.", color: "#a78bfa", icono: I.varita, escritorio: { app: "artcraft", donde: "Remove Background" }, insignia: "nuevo" },
  { id: "cuadros", grupo: "editar", titulo: "Fotos de un video", texto: "Saca imágenes de los mejores momentos de un video.", color: "#fb923c", icono: I.cuadros, escritorio: { app: "artcraft", donde: "Video Frame Extractor" } },
  { id: "portada", grupo: "editar", titulo: "Diseñar una portada", texto: "Portadas, pósters y piezas para redes, a mano.", color: "#60a5fa", icono: I.pluma, escritorio: { app: "avnac" } },
  { id: "animar", grupo: "editar", titulo: "Animar textos", texto: "Textos y gráficos que se mueven, para poner encima.", color: "#f472b6", icono: I.destello, ruta: "/media/effectcraft", app: "effectcraft" },

  { id: "anuncios", grupo: "publicar", titulo: "Anuncios", texto: "Campañas y su calendario, con ideas para empezar.", color: "#fbbf24", icono: I.megafono, ruta: "/anuncios" },
  { id: "cuentas", grupo: "publicar", titulo: "Conectar tus redes", texto: "YouTube, TikTok, Instagram y Facebook.", color: "#34d399", icono: I.enlace, ruta: "/cuentas" },
  { id: "resultados", grupo: "publicar", titulo: "Cómo te fue", texto: "Vistas, me gusta y tus mejores videos.", color: "#60a5fa", icono: I.grafica, ruta: "/resultados" },
];

export const herramientasDe = (g: GrupoHerramienta): Herramienta[] => HERRAMIENTAS.filter((h) => h.grupo === g);
