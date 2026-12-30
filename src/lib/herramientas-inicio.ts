/**
 * Las tarjetas de la portada («¿Qué vas a crear hoy?»): las mismas entradas, en el mismo orden y con el mismo
 * nombre que Crear, Editar y Publicar en el menú (lib/destinos.ts). Aquí va sólo lo que la tarjeta suma: color,
 * icono e insignia; su frase está en los mensajes («herramientas.<id>»).
 * Los iconos son trazos propios de 24×24 (no se copian los de ArtCraft, que son marca).
 */
import type es from "../../mensajes/es.json";
import { DESTINOS, destinosDe, GRUPOS, type Destino, type IdDestino } from "./destinos";

/** Los destinos del menú que llevan tarjeta: los que tienen su frase en los mensajes. */
export type IdHerramienta = keyof typeof es.herramientas & IdDestino;

interface Tarjeta {
  /** Color del cuadro del icono. */
  color: string;
  /** Trazos SVG (atributo `d`) en una caja de 24×24. */
  icono: string;
  /** App de /api/media que tiene que estar instalada (para decir «se instala una vez»). */
  app?: string;
  insignia?: "nuevo" | "beta";
}
export type Herramienta = Tarjeta & Omit<Destino, "id"> & { id: IdHerramienta };

/** Los grupos con tarjetas; su nombre es el del menú («grupos.<id>»). */
export const GRUPOS_HERRAMIENTAS = GRUPOS.filter((g) => g !== "inicio");

const I = {
  video: "M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4",
  imagen: "M4 4h16v16H4zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M20 15l-5-5L5 20",
  musica: "M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  grabar: "M3 4h18v12H3zM8 20h8M12 16v4M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  tijera: "M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12",
  persona: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0",
  pasarela: "M12 6.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4M9.5 9h5l-1 4 2.5 5h-8l2.5-5zM10.5 18v3.5M13.5 18v3.5M3 4v16M21 4v16",
  cuadro: "M8 2.5h8a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2M10.5 9v6l4.5-3z",
  escena: "M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10",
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
  lupa: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M20 20l-4-4M8 11h1.5l1.5-2.5 1.5 4 1-1.5H15",
  grafica: "M3 3v18h18M7 15l4-4 3 3 5-6",
  televisor: "M3 6h18v11H3zM9 20h6M12 17v3",
  pasos: "M6 8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M18 8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M12 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M8.5 6h7M7.3 8.2l3.4 7.6M16.7 8.2l-3.4 7.6",
};

const TARJETAS: Record<IdHerramienta, Tarjeta> = {
  nuevo: { color: "#60a5fa", icono: I.video },
  crearImagen: { color: "#a78bfa", icono: I.imagen },
  audio: { color: "#f472b6", icono: I.musica, insignia: "nuevo" },
  clips: { color: "#fb923c", icono: I.tijera },
  grabar: { color: "#f87171", icono: I.grabar, insignia: "nuevo" },
  videoModelo: { color: "#f472b6", icono: I.pasarela, insignia: "nuevo" },
  fotoVideo: { color: "#f472b6", icono: I.cuadro, insignia: "nuevo" },
  oneShot: { color: "#fb923c", icono: I.cuadro, insignia: "nuevo" },
  avatares: { color: "#34d399", icono: I.persona },
  escenas3d: { color: "#facc15", icono: I.escena },
  editarFoto: { color: "#38bdf8", icono: I.lapiz, app: "photocraft" },
  editarVideo: { color: "#f87171", icono: I.peliculas, app: "filmcraft" },
  quitarFondo: { color: "#a78bfa", icono: I.varita, insignia: "nuevo" },
  modelos3d: { color: "#22d3ee", icono: I.giro, insignia: "nuevo" },
  angulos: { color: "#a3e635", icono: I.angulos, insignia: "nuevo" },
  elementos: { color: "#22d3ee", icono: I.cuadros, insignia: "nuevo" },
  variasFotos: { color: "#34d399", icono: I.cuadros, insignia: "nuevo" },
  fotosDeVideo: { color: "#fb923c", icono: I.cuadros },
  portada: { color: "#60a5fa", icono: I.pluma, app: "avnac" },
  animarTextos: { color: "#f472b6", icono: I.destello, app: "effectcraft" },
  tablero: { color: "#818cf8", icono: I.tablero, insignia: "beta" },
  imagenes: { color: "#94a3b8", icono: I.pasos },
  invitaciones: { color: "#fda4af", icono: I.sobre },
  webs: { color: "#2dd4bf", icono: I.web },
  juegos: { color: "#c084fc", icono: I.juego },
  tv: { color: "#38bdf8", icono: I.televisor },
  anuncios: { color: "#fbbf24", icono: I.megafono },
  diagnostico: { color: "#f87171", icono: I.lupa, insignia: "nuevo" },
  cuentas: { color: "#34d399", icono: I.enlace },
  resultados: { color: "#60a5fa", icono: I.grafica },
  queFunciona: { color: "#facc15", icono: I.destello, insignia: "nuevo" },
};

const conTarjeta = (d: Destino): Herramienta[] => (d.id in TARJETAS ? [{ ...d, id: d.id as IdHerramienta, ...TARJETAS[d.id as IdHerramienta] }] : []);
export const HERRAMIENTAS: Herramienta[] = DESTINOS.flatMap(conTarjeta);
export const herramientasDe = (g: (typeof GRUPOS_HERRAMIENTAS)[number]): Herramienta[] => destinosDe(g).flatMap(conTarjeta);
