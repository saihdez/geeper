/** Los movimientos que trae un avatar en 3D (py/blender/avatar_vivo.py). Sin `node:`: lo usa también el navegador. */
export const MOVIMIENTOS_AVATAR = ["quieto", "saludar", "hablar", "caminar", "bailar", "celebrar"] as const;
export type MovimientoAvatar = (typeof MOVIMIENTOS_AVATAR)[number];
