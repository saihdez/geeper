/**
 * «De foto a 3D» y «Un lugar en 3D»: qué se puede sacar de una foto (sin `node:`: lo usa también el navegador).
 * - objeto: una cosa, una persona o un animal, con sus colores (Pixal3D).
 * - forma: sólo la figura, sin colores, para imprimir o retocar (Hunyuan3D 2.1).
 * - lugar: lo que se ve en la foto, con profundidad (MoGe).
 * - lugar360: una foto panorámica 360°, para mirar alrededor (MoGe).
 */
import { z } from "zod";

export const MODOS_FOTO3D = ["objeto", "forma", "lugar", "lugar360"] as const;
export type ModoFoto3d = (typeof MODOS_FOTO3D)[number];
/** Los modos de cada página: /foto-a-3d y /lugar-3d. */
export const MODOS_DE_PAGINA = { objeto: ["objeto", "forma"], lugar: ["lugar", "lugar360"] } as const satisfies Record<string, readonly ModoFoto3d[]>;
export type PaginaFoto3d = keyof typeof MODOS_DE_PAGINA;

export const DETALLES_FOTO3D = ["normal", "alto"] as const;
export type DetalleFoto3d = (typeof DETALLES_FOTO3D)[number];

export const PedidoFoto3d = z.object({
  modo: z.enum(MODOS_FOTO3D),
  imagen: z.string().regex(/^m_[a-f0-9]{32}$/, "Esa imagen ya no está."),
  /** Sólo cambia algo en «objeto»: más detalle pide más memoria y más tiempo. */
  detalle: z.enum(DETALLES_FOTO3D).default("normal"),
});
export type PedidoFoto3d = z.infer<typeof PedidoFoto3d>;

/** Una panorámica 360° mide el doble de ancho que de alto; con otra forma el resultado sale deformado. */
export const pareceFoto360 = (ancho: number | null | undefined, alto: number | null | undefined): boolean =>
  !!ancho && !!alto && Math.abs(ancho / alto - 2) < 0.12;
