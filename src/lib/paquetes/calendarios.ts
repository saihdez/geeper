/**
 * Calendarios: el orden en el que sale cada pieza. Cada casilla dice en qué semana y día (1 = lunes) va,
 * qué pieza («tema:0» = el primer tema del producto, o una sección) y en qué plataforma (0 = la primera
 * que elija la persona, 1 = la segunda, y así; si hay menos, se vuelve a empezar).
 */
import type { IdSeccion } from "./secciones";

export type Pieza = `tema:${number}` | Exclude<IdSeccion, "nuevo-video">;

export interface Casilla {
  semana: number;
  dia: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  pieza: Pieza;
  plataforma: number;
  /** Para qué sirve esa publicación. */
  papel: string;
}

export interface CalendarioPlantilla {
  id: string;
  nombre: string;
  que: string;
  semanas: number;
  casillas: Casilla[];
}

const c = (semana: number, dia: Casilla["dia"], pieza: Pieza, plataforma: number, papel: string): Casilla => ({ semana, dia, pieza, plataforma, papel });

export const CALENDARIOS: CalendarioPlantilla[] = [
  {
    id: "lanzamiento-4",
    nombre: "Lanzamiento · 4 semanas",
    que: "Para presentar el producto: primero el problema, luego la solución, la prueba y la invitación a probarlo.",
    semanas: 4,
    casillas: [
      c(1, 2, "escenas-3d", 0, "Presentar la marca"), c(1, 4, "tema:0", 0, "Nombrar el problema"), c(1, 6, "tema:0", 1, "Nombrar el problema"),
      c(2, 2, "tema:1", 0, "Mostrar la solución"), c(2, 4, "avatares", 0, "Una cara que lo explica"), c(2, 6, "tema:1", 1, "Mostrar la solución"),
      c(3, 2, "clips", 0, "Demostración real"), c(3, 4, "tema:2", 0, "Dar una razón concreta"), c(3, 6, "clips", 1, "Demostración real"),
      c(4, 1, "invitaciones", 0, "Invitar a una demostración"), c(4, 3, "tema:3", 0, "Responder la duda común"), c(4, 5, "tema:0", 2, "Cerrar con el llamado"),
      c(4, 7, "resultados", 0, "Revisar qué funcionó"),
    ],
  },
  {
    id: "constancia-8",
    nombre: "Constancia · 8 semanas",
    que: "Para no desaparecer: tres publicaciones por semana, rotando los mensajes, con un repaso cada dos semanas.",
    semanas: 8,
    casillas: Array.from({ length: 8 }, (_, i) => {
      const s = i + 1;
      return [
        c(s, 2, `tema:${i % 4}`, 0, "Mensaje de la semana"),
        c(s, 4, i % 2 === 0 ? "avatares" : "clips", 1, "Variar el formato"),
        c(s, 6, `tema:${(i + 2) % 4}`, 2, "Otro ángulo del producto"),
        ...(s % 2 === 0 ? [c(s, 7, "resultados" as Pieza, 0, "Repasar cifras y ajustar")] : []),
      ];
    }).flat(),
  },
  {
    id: "prueba-2",
    nombre: "Prueba rápida · 2 semanas",
    que: "Para saber cuál mensaje funciona: los cuatro mensajes en la misma plataforma, y al final se mira qué ganó.",
    semanas: 2,
    casillas: [
      c(1, 1, "tema:0", 0, "Probar el mensaje 1"), c(1, 3, "tema:1", 0, "Probar el mensaje 2"), c(1, 5, "tema:2", 0, "Probar el mensaje 3"),
      c(2, 1, "tema:3", 0, "Probar el mensaje 4"), c(2, 3, "tema:0", 1, "Repetir en otra plataforma"), c(2, 5, "tema:1", 1, "Repetir en otra plataforma"),
      c(2, 7, "resultados", 0, "Elegir el ganador"),
    ],
  },
];

export function calendario(id: string): CalendarioPlantilla | undefined {
  return CALENDARIOS.find((x) => x.id === id);
}
