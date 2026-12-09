/**
 * Las secciones de Geeper donde se hace una pieza de una campaña. Sin dependencias: lo importan el esquema
 * de las campañas, las plantillas y la pantalla.
 */
export const SECCIONES_PIEZA = {
  "nuevo-video": { nombre: "Nuevo video", ruta: "/nuevo", que: "Un video con voz, subtítulos y música a partir del guion." },
  avatares: { nombre: "Avatares", ruta: "/avatares", que: "Una persona (con tu cara y tu voz) que lo dice a cámara." },
  clips: { nombre: "Clips", ruta: "/clips", que: "Recortes de una grabación larga: una demostración, un directo, una reunión." },
  "escenas-3d": { nombre: "Escenas 3D", ruta: "/escenas-3d", que: "Un logo o un título animado en 3D." },
  workflows: { nombre: "Workflows", ruta: "/workflows", que: "Una imagen hecha con IA: fondo, portada o arte del producto." },
  invitaciones: { nombre: "Invitaciones", ruta: "/invitaciones", que: "Una invitación interactiva a un evento o una demostración." },
  juegos: { nombre: "Juegos", ruta: "/juegos", que: "Un minijuego corto para que la gente interactúe con la marca." },
  resultados: { nombre: "Cómo les fue", ruta: "/resultados", que: "Mirar las cifras de lo ya publicado y decidir qué repetir." },
} as const;

export type IdSeccion = keyof typeof SECCIONES_PIEZA;
export const IDS_SECCION = Object.keys(SECCIONES_PIEZA) as [IdSeccion, ...IdSeccion[]];
