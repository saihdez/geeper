/** Animación que el script GSAP aplica a un elemento (todo en tiempo de la línea final). */
export interface Anim {
  id: string;
  t: number;
  dur: number;
  desde: Record<string, number>;
  hasta: Record<string, number>;
  ease?: string;
}
