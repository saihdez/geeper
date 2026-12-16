/**
 * Imágenes de contexto que se pegan (Ctrl+V) en la barra de «Cambiar un repo» de ShadyAI, y el nivel de
 * razonamiento con que trabaja el modelo. Sin red ni React: lo usan la ventana, el servicio y las pruebas.
 */
import { z } from "zod";

/** Tipos que leen Claude Code y Codex. */
export const TIPOS_IMAGEN = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export type TipoImagen = (typeof TIPOS_IMAGEN)[number];
export const EXTENSION_IMAGEN: Record<TipoImagen, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

/**
 * Topes. El pedido viaja en JSON (base64 ocupa 4/3) y el proxy de Geeper corta los cuerpos en 10 MB:
 * con 6 MB de imágenes en total queda margen para el texto.
 */
export const LIMITES_IMAGEN = { porImagen: 4 * 1024 * 1024, total: 6 * 1024 * 1024, cantidad: 4 } as const;

export const ImagenPedido = z.object({
  nombre: z.string().trim().min(1).max(120),
  tipo: z.enum(TIPOS_IMAGEN),
  /** El contenido en base64 (sin el «data:…;base64,»). */
  datos: z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/).max(Math.ceil((LIMITES_IMAGEN.porImagen * 4) / 3) + 4),
});
export type ImagenPedido = z.infer<typeof ImagenPedido>;

export const ImagenesPedido = z
  .array(ImagenPedido)
  .max(LIMITES_IMAGEN.cantidad)
  .refine((l) => l.reduce((s, i) => s + bytesBase64(i.datos), 0) <= LIMITES_IMAGEN.total, "Las imágenes juntas pesan demasiado.");

/** Cuántos bytes ocupa de verdad un texto base64. */
export function bytesBase64(b64: string): number {
  const relleno = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - relleno;
}

const mb = (n: number) => `${Math.round((n / (1024 * 1024)) * 10) / 10} MB`;

/** Lo mínimo de un archivo pegado para decidir si entra (sirve con `File` y en las pruebas). */
export interface ArchivoPegado { name: string; type: string; size: number }

/**
 * Qué archivos pegados se suman a los que ya hay. Lo que no es imagen se ignora sin avisar (al copiar
 * de una página a veces viene un .html junto a la imagen); lo que no cabe da un error para mostrar.
 */
export function elegirPegadas<T extends ArchivoPegado>(pegados: readonly T[], yaHay: readonly { tamano: number }[]): { entran: T[]; error: string | null } {
  const entran: T[] = [];
  let total = yaHay.reduce((s, i) => s + i.tamano, 0);
  let error: string | null = null;
  for (const a of pegados) {
    if (!(TIPOS_IMAGEN as readonly string[]).includes(a.type)) continue;
    if (yaHay.length + entran.length >= LIMITES_IMAGEN.cantidad) {
      error = `Puedes pegar hasta ${LIMITES_IMAGEN.cantidad} imágenes por pedido.`;
      break;
    }
    if (a.size > LIMITES_IMAGEN.porImagen) {
      error = `Esa imagen pesa ${mb(a.size)}; el tope es ${mb(LIMITES_IMAGEN.porImagen)}. Recórtala o pega una captura más chica.`;
      continue;
    }
    if (total + a.size > LIMITES_IMAGEN.total) {
      error = `Las imágenes juntas pasarían de ${mb(LIMITES_IMAGEN.total)}. Quita alguna o pega capturas más chicas.`;
      continue;
    }
    total += a.size;
    entran.push(a);
  }
  return { entran, error };
}

/** Un nombre de archivo seguro para guardar la imagen n.º `n` (nunca sale de su carpeta). */
export function nombreArchivoImagen(n: number, img: Pick<ImagenPedido, "nombre" | "tipo">): string {
  const base = img.nombre.replace(/\.[a-z0-9]{1,5}$/i, "").normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "imagen";
  return `${String(n + 1).padStart(2, "0")}-${base}.${EXTENSION_IMAGEN[img.tipo]}`;
}

/** Lo que se suma al pedido para que el modelo abra las imágenes guardadas. */
export function pedidoConImagenes(pedido: string, rutas: readonly string[]): string {
  if (!rutas.length) return pedido;
  const lista = rutas.map((r) => `- ${r}`).join("\n");
  return `${pedido}\n\nImágenes de contexto que pegó la persona (ábrelas y míralas antes de empezar; no las copies al repo):\n${lista}`;
}

/**
 * El nivel de razonamiento, como en las apps de ChatGPT y Claude. «auto» deja el de siempre del modelo.
 * Claude Code lo recibe con `--effort`; Codex con `model_reasoning_effort` (no tiene «max»: usa «xhigh»).
 */
export const NIVELES = ["auto", "low", "medium", "high", "xhigh", "max"] as const;
export type Nivel = (typeof NIVELES)[number];

export const NOMBRE_NIVEL: Record<Nivel, string> = {
  auto: "Nivel: normal",
  low: "Nivel: bajo (rápido)",
  medium: "Nivel: medio",
  high: "Nivel: alto",
  xhigh: "Nivel: muy alto",
  max: "Nivel: máximo (lento)",
};

/** Los niveles que entiende quien cambia el repo. */
export const nivelesPara = (codex: boolean): readonly Nivel[] => (codex ? NIVELES.filter((n) => n !== "max") : NIVELES);

export const argNivelClaude = (n: Nivel): string[] => (n === "auto" ? [] : ["--effort", n]);
export const argNivelCodex = (n: Nivel): string[] => (n === "auto" ? [] : ["-c", `model_reasoning_effort="${n === "max" ? "xhigh" : n}"`]);
