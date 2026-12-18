/** Lo mínimo de `document` que hace falta (en pruebas se pasa uno falso). */
export interface Visibilidad {
  readonly hidden: boolean;
  addEventListener(tipo: "visibilitychange", f: () => void): void;
  removeEventListener(tipo: "visibilitychange", f: () => void): void;
}
