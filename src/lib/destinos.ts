/**
 * Las secciones de Geeper, en un solo sitio: la barra de arriba y el «Ir a» del buscador Ctrl+K
 * salen de esta lista, así no se separan. El nombre de cada una y las palabras con las que se busca
 * están en mensajes/<idioma>.json («destinos.<id>»; los grupos en «grupos.<id>»).
 */
import type es from "../../mensajes/es.json";

export type IdDestino = keyof typeof es.destinos;
/**
 * «negocio» va arriba, junto a «Trabajando con»; «pie», al final y sin título; «aparte» no tiene entrada en el
 * menú (se llega desde las pestañas de su sección, el encabezado o el buscador).
 */
export type GrupoDestino = "inicio" | "crear" | "editar" | "publicar" | "negocio" | "pie" | "aparte";

/** Los grupos del menú, en orden (su nombre: «grupos.<id>» en los mensajes). */
export const GRUPOS = ["inicio", "crear", "editar", "publicar"] as const satisfies GrupoDestino[];

export interface Destino {
  /** Clave de su nombre y sus palabras de búsqueda en los mensajes («destinos.<id>»). */
  id: IdDestino;
  ruta: string;
  /** En qué grupo de Inicio sale; en el menú, sólo si no va `dentroDe` otra. */
  grupo: GrupoDestino;
  /**
   * Si `ruta` va directo a crear («/webs/nueva»), la sección entera: así el menú la marca también en las
   * demás páginas de esa sección («/webs/abc»).
   */
  seccion?: string;
  /** La sección en la que sale como pestaña (pestanas-seccion.tsx): en el menú no se repite, se marca esa. */
  dentroDe?: IdDestino;
  /** Su nombre en el menú («barra.<clave>») cuando la entrada reúne varias páginas. */
  enMenu?: "tresD" | "video" | "imagen" | "websInvitaciones" | "redes";
}

export const DESTINOS: Destino[] = [
  { id: "inicio", ruta: "/", grupo: "inicio" },
  { id: "biblioteca", ruta: "/biblioteca", grupo: "inicio" },
  { id: "apps", ruta: "/media", grupo: "inicio" },
  { id: "musica", ruta: "/musica", grupo: "inicio" },
  { id: "shady", ruta: "/shady", grupo: "inicio" },
  { id: "nuevo", ruta: "/nuevo", grupo: "crear", enMenu: "video" },
  { id: "videoModelo", ruta: "/video-modelo", grupo: "crear", dentroDe: "nuevo" },
  { id: "fotoVideo", ruta: "/foto-a-video", grupo: "crear", dentroDe: "nuevo" },
  { id: "oneShot", ruta: "/one-shot", grupo: "crear", dentroDe: "nuevo" },
  { id: "crearImagen", ruta: "/imagen", grupo: "crear", enMenu: "imagen" },
  { id: "audio", ruta: "/audio", grupo: "crear" },
  { id: "clips", ruta: "/clips", grupo: "crear", dentroDe: "nuevo" },
  { id: "grabar", ruta: "/grabar", grupo: "crear", dentroDe: "nuevo" },
  { id: "avatares", ruta: "/avatares", grupo: "crear" },
  { id: "escenas3d", ruta: "/escenas-3d", grupo: "crear", enMenu: "tresD" },
  { id: "invitaciones", ruta: "/invitaciones/nueva", seccion: "/invitaciones", grupo: "crear", dentroDe: "webs" },
  { id: "webs", ruta: "/webs/nueva", seccion: "/webs", grupo: "crear", enMenu: "websInvitaciones" },
  { id: "juegos", ruta: "/juegos", grupo: "crear" },
  { id: "tablero", ruta: "/tablero", grupo: "crear", dentroDe: "crearImagen" },
  { id: "imagenes", ruta: "/workflows", grupo: "crear" },
  { id: "editarFoto", ruta: "/editar/foto", grupo: "editar", dentroDe: "crearImagen" },
  { id: "editarVideo", ruta: "/editar/video", grupo: "editar", dentroDe: "nuevo" },
  { id: "quitarFondo", ruta: "/fondo", grupo: "editar", dentroDe: "crearImagen" },
  { id: "modelos3d", ruta: "/modelos-3d", grupo: "editar", dentroDe: "escenas3d" },
  { id: "angulos", ruta: "/angulos", grupo: "editar", dentroDe: "crearImagen" },
  { id: "elementos", ruta: "/elementos", grupo: "crear", dentroDe: "crearImagen" },
  { id: "variasFotos", ruta: "/varias-fotos", grupo: "editar", dentroDe: "crearImagen" },
  { id: "fotosDeVideo", ruta: "/fotos-de-video", grupo: "editar", dentroDe: "crearImagen" },
  { id: "portada", ruta: "/editar/portada", grupo: "editar", dentroDe: "crearImagen" },
  { id: "animarTextos", ruta: "/editar/textos", grupo: "editar", dentroDe: "nuevo" },
  { id: "anuncios", ruta: "/anuncios", grupo: "publicar" },
  { id: "diagnostico", ruta: "/diagnostico", grupo: "publicar" },
  { id: "cuentas", ruta: "/cuentas", grupo: "publicar", enMenu: "redes" },
  { id: "resultados", ruta: "/resultados", grupo: "publicar", dentroDe: "cuentas" },
  { id: "queFunciona", ruta: "/que-funciona", grupo: "publicar", dentroDe: "cuentas" },
  { id: "negocio", ruta: "/negocios", grupo: "negocio" },
  { id: "ayuda", ruta: "/ayuda", grupo: "pie" },
  // Sin entrada propia: como pestaña de su sección, o en el encabezado (el engranaje y la campana).
  { id: "videos", ruta: "/videos", grupo: "aparte", dentroDe: "biblioteca" },
  { id: "programas", ruta: "/programas", grupo: "aparte", dentroDe: "apps" },
  { id: "fotoA3d", ruta: "/foto-a-3d", grupo: "aparte", dentroDe: "escenas3d" },
  { id: "lugar3d", ruta: "/lugar-3d", grupo: "aparte", dentroDe: "escenas3d" },
  { id: "configuracion", ruta: "/configuracion", grupo: "aparte" },
  { id: "sistema", ruta: "/sistema", grupo: "aparte", dentroDe: "configuracion" },
  { id: "trabajos", ruta: "/trabajos", grupo: "aparte" },
  // Fuera del menú a pedido del dueño: la tele tiene su botón. Las listas guardadas siguen en su página (se llega con el buscador).
  { id: "tv", ruta: "/tv", grupo: "aparte" },
];

/** Acciones directas compartidas por Ctrl+K y el asistente, sin duplicar el menú lateral. */
export const ACCESOS_DIRECTOS = {
  catalogo: "/negocios/marketing?traer=1",
  websGuardadas: "/webs",
  invitacionesGuardadas: "/invitaciones",
  agenda: "/anuncios/calendario",
  semana: "/anuncios/semana",
  plantillasAnuncio: "/anuncios/plantillas",
  campana: "/anuncios/nueva",
  marketing: "/negocios/marketing",
  reporte: "/negocios/reporte",
  gente: "/diagnostico?ver=hablan",
  opinion: "/opiniones",
  consola: "/juegos/consola",
  pc: "/juegos/pc",
  conectar: "/sistema/web",
} as const;
export type AccesoDirecto = keyof typeof ACCESOS_DIRECTOS;

/** Enlaces antiguos o contextuales que no coinciden con el prefijo de su sección. */
const SECCION_DE: Record<string, IdDestino> = {
  "/plantillas": "negocio",
  "/programa-chat": "apps",
  "/opiniones": "ayuda",
  "/videos": "biblioteca",
  "/proyectos": "biblioteca",
};

/** Los destinos de un grupo, en orden: todos (Inicio) o sólo los que tienen entrada en el menú. */
export const destinosDe = (g: GrupoDestino): Destino[] => DESTINOS.filter((d) => d.grupo === g);
export const enMenuDe = (g: GrupoDestino): Destino[] => destinosDe(g).filter((d) => !d.dentroDe);

/**
 * El destino del menú en el que está la página `ruta` (el más largo que coincida; «/» sólo en la portada).
 * Los videos (la lista y cada proyecto) se ven desde la Biblioteca: ahí queda marcado.
 */
export function destinoActual(ruta: string): Destino | null {
  let mejor: Destino | null = null;
  const principal = SECCION_DE["/" + ruta.split("/")[1]];
  if (principal) return DESTINOS.find(d => d.id === principal) ?? null;
  for (const d of DESTINOS) {
    const base = d.seccion ?? d.ruta;
    const coincide = d.ruta === "/" ? ruta === "/" : ruta === base || ruta.startsWith(`${base}/`);
    if (coincide && (!mejor || base.length > (mejor.seccion ?? mejor.ruta).length)) mejor = d;
  }
  return mejor;
}

/** La entrada del menú que se marca estando en `d` (la de su sección, si va dentro de otra). */
export const entradaDe = (d: Destino | null): Destino | null => (d?.dentroDe ? DESTINOS.find((x) => x.id === d.dentroDe)! : d);

/** Las pestañas de la página `ruta`: su sección y las que van dentro. Vacío si no se juntó con otras o es una página más adentro. */
export function pestanasDe(ruta: string): Destino[] {
  const pagina = DESTINOS.find((d) => d.ruta === ruta || d.seccion === ruta);
  const seccion = pagina?.dentroDe ? DESTINOS.find((d) => d.id === pagina.dentroDe) : pagina;
  const dentro = seccion ? DESTINOS.filter((d) => d.dentroDe === seccion.id).sort((a, b) => Number(a.grupo !== "aparte") - Number(b.grupo !== "aparte")) : [];
  return dentro.length ? [seccion!, ...dentro] : [];
}
