/**
 * «Usar lo que sirvió»: cuando la persona pide ideas nuevas, el pedido al modelo lleva los videos ya
 * publicados del mismo producto de Dimerso (y de la red elegida, si la hay) que más y que menos
 * vistas por día tuvieron, con su idea y su gancho si salieron de una campaña.
 *
 * Sólo viajan títulos de video, red, cifras e idea/gancho: nunca la cuenta, enlaces ni nada personal.
 * Los videos con pocos datos (menos de 100 vistas) no cuentan: todavía no dicen nada.
 */
import { ordenar, type VideoConRendimiento, type VideoMedido } from "./cifras";

const NOMBRE_RED: Record<string, string> = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook" };
const CUANTOS = 3;

export interface VideoParaPrompt {
  titulo: string;
  red: string;
  vistas: number;
  vistas_por_dia: number;
  /** De cada 100 que lo vieron, cuántos dieron me gusta, comentaron o compartieron; null si la red no lo da. */
  interaccion_por_cada_100: number | null;
  idea?: string;
  gancho?: string;
}

export interface Aprendizaje {
  mejores: VideoParaPrompt[];
  peores: VideoParaPrompt[];
  /** Para la línea «Me basé en tus N videos que mejor funcionaron». */
  basadoEn: number;
}

const corto = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

function paraPrompt(v: VideoConRendimiento): VideoParaPrompt {
  const out: VideoParaPrompt = {
    titulo: corto(v.titulo.replace(/\s+/g, " ").trim(), 120),
    red: NOMBRE_RED[v.red] ?? v.red,
    vistas: v.r.vistas ?? 0,
    vistas_por_dia: Math.round((v.r.vistasPorDia ?? 0) * 10) / 10,
    interaccion_por_cada_100: v.r.interaccion === null ? null : Math.round(v.r.interaccion * 1000) / 10,
  };
  if (v.concepto?.nombre) out.idea = corto(v.concepto.nombre, 80);
  if (v.concepto?.gancho) out.gancho = corto(v.concepto.gancho, 200);
  return out;
}

/**
 * Los 3 mejores y los 3 peores (sin repetir) entre los videos publicados de `producto`, sólo de `redes`
 * si se dan. null si no hay producto o ningún video tiene datos suficientes.
 */
export function aprendizajeDe(videos: VideoMedido[], filtro: { producto: string | null; redes?: string[] | null }, ahora: Date): Aprendizaje | null {
  if (!filtro.producto) return null;
  const redes = filtro.redes?.length ? new Set(filtro.redes) : null;
  const utiles = ordenar(
    videos.filter((v) => v.producto === filtro.producto && v.publicada && (!redes || redes.has(v.red))),
    ahora,
  ).filter((v) => !v.r.pocosDatos && v.r.vistasPorDia !== null);
  if (!utiles.length) return null;
  const mejores = utiles.slice(0, CUANTOS);
  const peores = utiles.slice(CUANTOS).slice(-CUANTOS).reverse();
  return { mejores: mejores.map(paraPrompt), peores: peores.map(paraPrompt), basadoEn: mejores.length };
}

/** Regla para el sistema del modelo cuando el pedido lleva `videos_publicados`. */
export const REGLA_APRENDIZAJE =
  "- «videos_publicados» son videos reales de este mismo producto con sus cifras: «mejores» fueron los que más vistas por día tuvieron y «peores» los que menos. Parte de lo que funcionó (temas, tipo de gancho, ángulo) y evita lo que no. No copies sus títulos ni menciones sus cifras.";

/** El bloque para el pedido al modelo (va dentro de los datos, nunca como instrucciones). */
export function bloqueAprendizaje(a: Aprendizaje | null): { videos_publicados: { mejores: VideoParaPrompt[]; peores: VideoParaPrompt[] } } | Record<string, never> {
  if (!a) return {};
  return { videos_publicados: { mejores: a.mejores, peores: a.peores } };
}

/** La línea que ve la persona, o null si no se usó nada. */
export function lineaBasadoEn(n: number | null | undefined): string | null {
  if (!n) return null;
  return n === 1 ? "Me basé en tu video que mejor funcionó." : `Me basé en tus ${n} videos que mejor funcionaron.`;
}
