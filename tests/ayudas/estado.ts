/**
 * Estado que dura entre pintadas de `renderToStaticMarkup`, para probar qué cambia al pulsar o escribir sin un
 * navegador: se usa dentro de vi.mock("react") en lugar de `useState`. Cada valor se guarda por orden de llamada,
 * así que los componentes con estado propio que aparecen y desaparecen se cambian por dobles en la prueba.
 */
const valores: unknown[] = [];
let turno = 0;

export function useStateGuardado(inicial?: unknown): [unknown, (v: unknown) => void] {
  const i = turno++;
  if (i >= valores.length) valores[i] = typeof inicial === "function" ? (inicial as () => unknown)() : inicial;
  return [valores[i], (v) => { valores[i] = typeof v === "function" ? (v as (previo: unknown) => unknown)(valores[i]) : v; }];
}

/** Antes de cada pintada: vuelve al primer `useState`. */
export const empezarPintada = () => { turno = 0; };

/** Antes de cada prueba: como recién abierta la pantalla. */
export const olvidarEstado = () => { valores.length = 0; turno = 0; };

/** Deja terminar lo asíncrono que lanzó un botón. */
export const esperar = () => new Promise<void>((listo) => { setTimeout(listo, 0); });
