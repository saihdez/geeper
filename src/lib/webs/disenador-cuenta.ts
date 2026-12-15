/**
 * La cuenta regresiva dentro del editor visual: una pieza con su fecha («Cuándo termina») y el texto
 * que sale al terminar. En el lienzo muestra lo que falta; en el sitio lo actualiza web.js cada segundo.
 */
import type { Component, Editor } from "grapesjs";

export interface Falta {
  d: number;
  h: number;
  m: number;
  s: number;
}

/** Lo que falta hasta `fecha` (hora local, «2027-01-15T19:00»); null si la fecha no sirve. */
export function falta(fecha: string | undefined, ahora = Date.now()): Falta | null {
  const fin = fecha ? new Date(fecha).getTime() : NaN;
  if (Number.isNaN(fin)) return null;
  const s = Math.floor(Math.max(0, fin - ahora) / 1000);
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

const dos = (n: number) => String(n).padStart(2, "0");

/** Pone los números en el modelo: así el HTML guardado no queda en ceros si no hay JavaScript. */
function ponerNumeros(c: Component) {
  const f = falta(c.getAttributes()["data-cuenta"]);
  if (!f) return;
  for (const k of ["d", "h", "m", "s"] as const) c.find(`[data-u="${k}"]`)[0]?.components(dos(f[k]));
}

export function cuentaRegresiva(ed: Editor) {
  ed.Traits.addType("fecha", {
    createInput({ trait }) {
      const el = document.createElement("input");
      el.type = "datetime-local";
      el.setAttribute("aria-label", String(trait.get("label") ?? "Fecha"));
      return el;
    },
    onEvent({ elInput, component, trait }) {
      component.addAttributes({ [trait.getName()]: (elInput as HTMLInputElement).value });
    },
    onUpdate({ elInput, component, trait }) {
      (elInput as HTMLInputElement).value = String(component.getAttributes()[trait.getName()] ?? "");
    },
  });

  ed.Components.addType("cuenta-regresiva", {
    isComponent: (el) => el.nodeType === 1 && (el as HTMLElement).hasAttribute("data-cuenta"),
    model: {
      defaults: {
        name: "Cuenta regresiva",
        droppable: false,
        traits: [
          { type: "fecha", name: "data-cuenta", label: "Cuándo termina", changeProp: false },
          { type: "text", name: "data-fin", label: "Texto al terminar" },
        ],
      },
      init(this: Component) {
        this.on("change:attributes:data-cuenta", () => ponerNumeros(this));
      },
    },
    view: {
      // En el lienzo se ve lo que falta de verdad, sin tocar lo guardado.
      onRender({ el, model }) {
        const f = falta(model.getAttributes()["data-cuenta"]);
        if (!f) return;
        for (const k of ["d", "h", "m", "s"] as const) {
          const b = el.querySelector(`[data-u="${k}"]`);
          if (b) b.textContent = dos(f[k]);
        }
      },
    },
  });
}
