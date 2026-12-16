/**
 * Las secciones de Geeper, en un solo sitio: la barra de arriba y el «Ir a» del buscador Ctrl+K
 * salen de esta lista, así no se separan (antes el buscador no conocía Clips, Avatares ni Workflows).
 */
/** «pie» va al final del menú, sin título, junto a «Cuéntanos» (no está en GRUPOS). */
export type GrupoDestino = "inicio" | "crear" | "editar" | "extras" | "publicar" | "negocio" | "avanzado" | "pie";

export const GRUPOS: { id: GrupoDestino; titulo: string }[] = [
  { id: "inicio", titulo: "Inicio" },
  { id: "crear", titulo: "Crear" },
  { id: "editar", titulo: "Editar" },
  { id: "extras", titulo: "Extras" },
  { id: "publicar", titulo: "Publicar" },
  { id: "negocio", titulo: "Mi negocio" },
  { id: "avanzado", titulo: "Avanzado" },
];

export interface Destino {
  titulo: string;
  ruta: string;
  /** Otras palabras con las que alguien podría buscarla en Ctrl+K (incluye los nombres de antes). */
  palabras: string;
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
  { titulo: "Inicio", ruta: "/", grupo: "inicio", palabras: "portada crear herramientas que vas a crear hoy hub empezar" },
  { titulo: "Biblioteca", ruta: "/biblioteca", grupo: "inicio", palabras: "biblioteca todo lo que hice mis cosas archivos creaciones galeria imagenes audios avatares escenas 3d tableros invitaciones webs juegos clips historial" },
  { titulo: "Mis videos", ruta: "/videos", grupo: "inicio", oculto: true, palabras: "mis videos proyectos lista hoy semana campaña eliminar abrir" },
  { titulo: "Apps", ruta: "/media", grupo: "inicio", palabras: "mis archivos aplicaciones programas fuentes letras tipografias google fonts media apps craft photocraft filmcraft vectorcraft effectcraft lightcraft designcraft pdfcraft soundcraft photoshop premiere illustrator after effects editar foto" },
  { titulo: "ShadyAI", ruta: "/shady", grupo: "inicio", palabras: "chat ia asistente programar mejorar geeper farol codigo agente claude nemotron modelo" },
  { titulo: "Nuevo video", ruta: "/nuevo", grupo: "crear", palabras: "crear generar tema lote proyecto pagina web" },
  { titulo: "Imágenes con IA", ruta: "/workflows", grupo: "crear", palabras: "workflows recetas comfyui imagen ia quitar fondo" },
  { titulo: "Música y voz", ruta: "/audio", grupo: "crear", palabras: "audio musica cancion voz locucion narrar leer texto en voz alta letra cantar sonido kokoro ace step" },
  { titulo: "Clips", ruta: "/clips", grupo: "crear", palabras: "recortes momentos directo vod stream largo cortar" },
  { titulo: "Avatares", ruta: "/avatares", grupo: "crear", palabras: "presentador personaje cara voz propia" },
  { titulo: "Escenas 3D", ruta: "/escenas-3d", grupo: "crear", palabras: "blender 3d logo producto titulo animacion personaje graficos" },
  { titulo: "Editar una foto", ruta: "/media/photocraft", grupo: "editar", palabras: "editar foto retocar recortar arreglar capas photoshop photocraft" },
  { titulo: "Editar un video a mano", ruta: "/media/filmcraft", grupo: "editar", palabras: "editar video cortar unir linea de tiempo premiere filmcraft montaje" },
  { titulo: "Quitar el fondo", ruta: "/fondo", grupo: "editar", palabras: "quitar fondo recortar sin fondo transparente png remove background" },
  { titulo: "Ángulos", ruta: "/angulos", grupo: "editar", palabras: "angulo camara girar perfil desde atras desde arriba otra vista foto producto toma" },
  { titulo: "Fotos de un video", ruta: "/fotos-de-video", grupo: "editar", palabras: "fotos de un video sacar cuadros fotogramas captura frame extractor" },
  { titulo: "Animar textos", ruta: "/media/effectcraft", grupo: "editar", palabras: "animar textos graficos movimiento after effects effectcraft titulos" },
  { titulo: "Tablero de ideas", ruta: "/tablero", grupo: "extras", palabras: "moodboard tablero referencias inspiracion ideas collage notas crear imagen" },
  { titulo: "Invitaciones", ruta: "/invitaciones/nueva", seccion: "/invitaciones", grupo: "extras", palabras: "boda cumpleaños evento fiesta invitacion whatsapp confirmar" },
  { titulo: "Webs", ruta: "/webs/nueva", seccion: "/webs", grupo: "extras", palabras: "pagina web sitio landing crear publicar negocio link en la bio" },
  { titulo: "Juegos", ruta: "/juegos", grupo: "extras", palabras: "juego videojuego crear jugar partida grabar gameplay phaser opengame itch arcade plataformas consola playstation ps2 disco iso texturas sonidos mod" },
  { titulo: "Anuncios", ruta: "/anuncios", grupo: "publicar", palabras: "campañas ads publicidad calendario" },
  { titulo: "Cuentas", ruta: "/cuentas", grupo: "publicar", palabras: "redes youtube tiktok instagram facebook conectar vpn publicar" },
  { titulo: "Resultados", ruta: "/resultados", grupo: "publicar", palabras: "como les fue estadisticas numeros vistas me gusta comentarios compartidos rendimiento redes mejores videos" },
  { titulo: "Mi negocio", ruta: "/negocios", grupo: "negocio", palabras: "negocio empresa marca cliente perfil cambiar agregar tu negocio" },
  { titulo: "Tu estilo", ruta: "/plantillas", grupo: "negocio", palabras: "estilos del canal plantillas diseño marca colores logo" },
  { titulo: "En marcha", ruta: "/trabajos", grupo: "avanzado", palabras: "trabajos cola avance log progreso" },
  { titulo: "Conectar otros programas", ruta: "/programas", grupo: "avanzado", palabras: "programas cli anything blender comfyui kdenlive gimp inkscape audacity obs libreoffice drawio n8n controlar manejar apps conexiones" },
  { titulo: "Configuración", ruta: "/configuracion", grupo: "pie", palabras: "configuracion ajustes preferencias opciones engranaje actualizaciones apariencia almacenamiento espacio disco fuentes letras modo avanzado restablecer" },
  { titulo: "Sistema", ruta: "/sistema", grupo: "avanzado", palabras: "diagnostico doctor problemas estado revisar" },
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
