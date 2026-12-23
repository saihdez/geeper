/**
 * Las secciones de Geeper, en un solo sitio: la barra de arriba y el «Ir a» del buscador Ctrl+K
 * salen de esta lista, así no se separan. El nombre de cada una y las palabras con las que se busca
 * están en mensajes/<idioma>.json («destinos.<id>»; los grupos en «grupos.<id>»).
 */
import type es from "../../mensajes/es.json";

export type IdDestino = keyof typeof es.destinos;
/** «pie» va al final del menú, sin título, junto a «Cuéntanos» (no está en GRUPOS). */
export type GrupoDestino = "inicio" | "crear" | "editar" | "extras" | "publicar" | "negocio" | "avanzado" | "pie";

/** Los grupos del menú, en orden (su nombre: «grupos.<id>» en los mensajes). */
export const GRUPOS: Exclude<GrupoDestino, "pie">[] = ["inicio", "crear", "editar", "extras", "publicar", "negocio", "avanzado"];

export interface Destino {
  /** Clave de su nombre y sus palabras de búsqueda en los mensajes («destinos.<id>»). */
  id: IdDestino;
  ruta: string;
  /** En qué grupo del menú vive. «avanzado» sólo se ve con el «Modo avanzado» (el buscador lo encuentra siempre). */
  grupo: GrupoDestino;
  /**
   * Si `ruta` va directo a crear («/webs/nueva»), la sección entera: así el menú la marca también en las
   * demás páginas de esa sección («/webs/abc»).
   */
  seccion?: string;
  /** No sale en el menú (sólo en el buscador): «Mis videos», que se ve desde la Biblioteca. */
  oculto?: boolean;
}

export const DESTINOS: Destino[] = [
  { id: "inicio", ruta: "/", grupo: "inicio" },
  { id: "biblioteca", ruta: "/biblioteca", grupo: "inicio" },
  { id: "videos", ruta: "/videos", grupo: "inicio", oculto: true },
  { id: "apps", ruta: "/media", grupo: "inicio" },
  { id: "shady", ruta: "/shady", grupo: "inicio" },
  { id: "nuevo", ruta: "/nuevo", grupo: "crear" },
  { id: "crearImagen", ruta: "/imagen", grupo: "crear" },
  { id: "imagenes", ruta: "/workflows", grupo: "crear" },
  { id: "audio", ruta: "/audio", grupo: "crear" },
  { id: "clips", ruta: "/clips", grupo: "crear" },
  { id: "avatares", ruta: "/avatares", grupo: "crear" },
  { id: "escenas3d", ruta: "/escenas-3d", grupo: "crear" },
  { id: "fotoA3d", ruta: "/foto-a-3d", grupo: "crear" },
  { id: "lugar3d", ruta: "/lugar-3d", grupo: "crear" },
  { id: "editarFoto", ruta: "/media/photocraft", grupo: "editar" },
  { id: "editarVideo", ruta: "/media/filmcraft", grupo: "editar" },
  { id: "quitarFondo", ruta: "/fondo", grupo: "editar" },
  { id: "modelos3d", ruta: "/modelos-3d", grupo: "editar" },
  { id: "angulos", ruta: "/angulos", grupo: "editar" },
  { id: "fotosDeVideo", ruta: "/fotos-de-video", grupo: "editar" },
  { id: "animarTextos", ruta: "/media/effectcraft", grupo: "editar" },
  { id: "tablero", ruta: "/tablero", grupo: "extras" },
  { id: "invitaciones", ruta: "/invitaciones/nueva", seccion: "/invitaciones", grupo: "extras" },
  { id: "webs", ruta: "/webs/nueva", seccion: "/webs", grupo: "extras" },
  { id: "juegos", ruta: "/juegos", grupo: "extras" },
  { id: "anuncios", ruta: "/anuncios", grupo: "publicar" },
  { id: "cuentas", ruta: "/cuentas", grupo: "publicar" },
  { id: "resultados", ruta: "/resultados", grupo: "publicar" },
  { id: "negocio", ruta: "/negocios", grupo: "negocio" },
  { id: "estilo", ruta: "/plantillas", grupo: "negocio" },
  { id: "trabajos", ruta: "/trabajos", grupo: "avanzado" },
  { id: "programas", ruta: "/programas", grupo: "avanzado" },
  { id: "ayuda", ruta: "/ayuda", grupo: "pie" },
  { id: "configuracion", ruta: "/configuracion", grupo: "pie" },
  { id: "sistema", ruta: "/sistema", grupo: "avanzado" },
];

/** Los destinos de un grupo, en el orden del menú. */
export const destinosDe = (g: GrupoDestino): Destino[] => DESTINOS.filter((d) => d.grupo === g && !d.oculto);

/**
 * El destino del menú en el que está la página `ruta` (el más largo que coincida; «/» sólo en la portada).
 * Los videos (la lista y cada proyecto) se ven desde la Biblioteca: ahí queda marcado.
 */
export function destinoActual(ruta: string): Destino | null {
  let mejor: Destino | null = null;
  const deVideos = ruta === "/videos" || ruta.startsWith("/videos/") || ruta.startsWith("/proyectos/");
  for (const d of DESTINOS) {
    if (d.oculto) continue;
    const base = d.seccion ?? d.ruta;
    const coincide = d.ruta === "/" ? ruta === "/" : d.ruta === "/biblioteca" && deVideos ? true : ruta === base || ruta.startsWith(`${base}/`);
    if (coincide && (!mejor || d.ruta.length > mejor.ruta.length)) mejor = d;
  }
  return mejor;
}
