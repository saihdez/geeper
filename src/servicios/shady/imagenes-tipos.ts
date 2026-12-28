/** Lo que comparten el servidor y la pantalla de ShadyAI → Imágenes (sin Node ni base de datos). */
export const MAX_PEDIDO = 600;
export const FORMATOS = ["cuadrada", "horizontal", "vertical"] as const;
export const CANTIDADES = [1, 2, 4] as const;

export interface TrabajoImagen {
  id: string;
  estado: string;
  etapa: string;
  progreso: number;
  /** Primer renglón del error, sin rutas (la pantalla lo explica en palabras simples). */
  error: string | null;
  pedido: string;
  cantidad: number;
  medios: string[];
  /** Comparar: el modelo que hizo cada imagen, en el mismo orden. */
  modelos?: string[];
  /** Hecha con una acción lista (acciones-foto.ts): cuál, y la foto de la que partió. */
  accion?: string;
  origen?: string;
  negocioId?: string | null;
  creado: string;
  iniciado: string | null;
  terminado: string | null;
}

export interface ImagenGuardada {
  token: string;
  pedido: string;
  ancho: number | null;
  alto: number | null;
  negocioId?: string | null;
  creado: string;
  trabajo: string;
  modelo?: string;
  accion?: string;
  origen?: string;
}

export interface ListaImagenes {
  /** Wan2GP instalado: sin él no se puede dibujar (con él, el modelo se baja solo la primera vez). */
  listo: boolean;
  /** Los que están en esta PC, para «Comparar dos modelos». */
  modelos?: { id: string; nombre: string }[];
  /** Los que esperan o se están haciendo, y los que fallaron hace poco. */
  trabajos: TrabajoImagen[];
  imagenes: ImagenGuardada[];
}
