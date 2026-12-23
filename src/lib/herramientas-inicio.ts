/**
 * Las herramientas de la portada («¿Qué vas a crear hoy?»), en el orden en que se ven. Cada una lleva a algo
 * que ya funciona en Geeper:
 * - `ruta`: una página de Geeper (las apps Craft se abren en /media/<app> y, si faltan, ahí se instalan).
 * - `escritorio`: un programa aparte que Geeper abre (ArtCraft, Avnac); `donde` dice qué elegir dentro.
 * Los iconos son trazos propios de 24×24 (no se copian los de ArtCraft, que son marca).
 */
import type es from "../../mensajes/es.json";

export type GrupoHerramienta = "crear" | "editar" | "extras" | "publicar";
/** Su nombre y su descripción están en mensajes/<idioma>.json («herramientas.<id>»). */
export type IdHerramienta = keyof typeof es.herramientas;

export interface Herramienta {
  id: IdHerramienta;
  grupo: GrupoHerramienta;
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

/** En orden; su nombre es el del grupo del menú («grupos.<id>»). */
export const GRUPOS_HERRAMIENTAS: GrupoHerramienta[] = ["crear", "editar", "extras", "publicar"];

const I = {
  video: "M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4",
  imagen: "M4 4h16v16H4zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M20 15l-5-5L5 20",
  musica: "M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  tijera: "M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12",
  persona: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0",
  escena: "M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10",
  cubo: "M21 16V8l-9-5-9 5v8l9 5zM3.3 7 12 12l8.7-5M12 22V12",
  foto3d: "M3 5h10v10H3zM3 12l3-3 4 4M15 11l3-1.7 3 1.7v4l-3 1.7-3-1.7zM15 11l3 1.7 3-1.7M18 12.7v4M8 18v2h4",
  lugar: "M2 19h20M4 19l5-9 4 6 3-4 5 7M17 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4",
  giro: "M12 7l5 2.8v5L12 17.5l-5-2.7v-5zM7 9.8l5 2.7 5-2.7M12 12.5v5M20 7a9.5 9.5 0 0 0-16 0M4 3v4h4",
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
  { id: "video", grupo: "crear", color: "#60a5fa", icono: I.video, ruta: "/nuevo" },
  { id: "imagen", grupo: "crear", color: "#a78bfa", icono: I.imagen, ruta: "/workflows" },
  { id: "audio", grupo: "crear", color: "#f472b6", icono: I.musica, ruta: "/audio", insignia: "nuevo" },
  { id: "clips", grupo: "crear", color: "#fb923c", icono: I.tijera, ruta: "/clips" },
  { id: "avatar", grupo: "crear", color: "#34d399", icono: I.persona, ruta: "/avatares" },
  { id: "escena3d", grupo: "crear", color: "#facc15", icono: I.escena, ruta: "/escenas-3d" },
  { id: "foto3d", grupo: "crear", color: "#38bdf8", icono: I.foto3d, ruta: "/foto-a-3d", insignia: "nuevo" },
  { id: "lugar3d", grupo: "crear", color: "#4ade80", icono: I.lugar, ruta: "/lugar-3d", insignia: "nuevo" },
  { id: "objeto3d", grupo: "crear", color: "#22d3ee", icono: I.cubo, ruta: "/escenas-3d?forma=objeto" },
  { id: "editar-foto", grupo: "editar", color: "#38bdf8", icono: I.lapiz, ruta: "/media/photocraft", app: "photocraft" },
  { id: "editar-video", grupo: "editar", color: "#f87171", icono: I.peliculas, ruta: "/media/filmcraft", app: "filmcraft" },
  { id: "quitar-fondo", grupo: "editar", color: "#a78bfa", icono: I.varita, ruta: "/fondo", insignia: "nuevo" },
  { id: "modelos3d", grupo: "editar", color: "#22d3ee", icono: I.giro, ruta: "/modelos-3d", insignia: "nuevo" },
  { id: "angulos", grupo: "editar", color: "#a3e635", icono: I.angulos, ruta: "/angulos", insignia: "nuevo" },
  { id: "cuadros", grupo: "editar", color: "#fb923c", icono: I.cuadros, ruta: "/fotos-de-video" },
  { id: "portada", grupo: "editar", color: "#60a5fa", icono: I.pluma, escritorio: { app: "avnac" } },
  { id: "animar", grupo: "editar", color: "#f472b6", icono: I.destello, ruta: "/media/effectcraft", app: "effectcraft" },
  { id: "moodboard", grupo: "extras", color: "#818cf8", icono: I.tablero, ruta: "/tablero", insignia: "beta" },
  { id: "invitacion", grupo: "extras", color: "#fda4af", icono: I.sobre, ruta: "/invitaciones" },
  { id: "web", grupo: "extras", color: "#2dd4bf", icono: I.web, ruta: "/webs" },
  { id: "juego", grupo: "extras", color: "#c084fc", icono: I.juego, ruta: "/juegos" },
  { id: "anuncios", grupo: "publicar", color: "#fbbf24", icono: I.megafono, ruta: "/anuncios" },
  { id: "cuentas", grupo: "publicar", color: "#34d399", icono: I.enlace, ruta: "/cuentas" },
  { id: "resultados", grupo: "publicar", color: "#60a5fa", icono: I.grafica, ruta: "/resultados" },
];

export const herramientasDe = (g: GrupoHerramienta): Herramienta[] => HERRAMIENTAS.filter((h) => h.grupo === g);
