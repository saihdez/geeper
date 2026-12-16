/**
 * El lado del navegador de «Pídeselo a la IA»: arma el mapa de la página que ve la IA y aplica en el editor
 * (GrapesJS) los cambios que ya revisó el servidor (disenador-ia.ts). Cada pedido guarda una foto del
 * proyecto antes de tocar nada, para deshacerlo entero con un toque.
 */
import type { Component, Editor } from "grapesjs";
import { DISPOSITIVOS } from "./disenador-config";
import type { Cambio, Nodo, Pantalla } from "./disenador-ia";

const TOPE = 280;
const ESTILO_ACTUAL = ["font-size", "font-weight", "color", "background-color", "text-align", "padding", "border-radius", "width"];
const ES_TEXTO = new Set(["text", "link", "textnode"]);
const TAG_TEXTO = /^(h[1-6]|p|span|li|a|button|label|blockquote|figcaption|small|strong|em|b|i)$/;

const sinEtiquetas = (h: string) => h.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

function textoDe(c: Component): string {
  const el = c.getEl() as HTMLElement | undefined;
  return (el?.innerText ?? sinEtiquetas(c.getInnerHTML())).replace(/\s+/g, " ").trim();
}

function esPiezaDeTexto(c: Component): boolean {
  return ES_TEXTO.has(c.get("type") ?? "") || (TAG_TEXTO.test(c.get("tagName") ?? "") && c.components().every((h: Component) => ES_TEXTO.has(h.get("type") ?? "") || TAG_TEXTO.test(h.get("tagName") ?? "")));
}

/**
 * La página como lista de piezas. Si es muy grande, van las de arriba (secciones y lo que tienen dentro) y,
 * completas, la pieza elegida con su camino hasta la raíz.
 */
export function mapaPagina(ed: Editor, elegida: Component | null): { nodos: Nodo[]; porId: Map<string, Component> } {
  const wrapper = ed.getWrapper();
  const todas: { c: Component; nivel: number; padre: string | null }[] = [];
  const recorrer = (c: Component, nivel: number, padre: string | null) => {
    todas.push({ c, nivel, padre });
    if (nivel > 0 && esPiezaDeTexto(c)) return;
    for (const h of c.components().models) if (h.get("type") !== "textnode") recorrer(h, nivel + 1, c.cid);
  };
  if (wrapper) recorrer(wrapper, 0, null);

  let elegidas = todas;
  if (todas.length > TOPE) {
    const camino = new Set<Component>();
    for (let p: Component | undefined = elegida ?? undefined; p; p = p.parent()) camino.add(p);
    const dentroDeElegida = (c: Component) => {
      for (let p: Component | undefined = c; p; p = p.parent()) if (p === elegida) return true;
      return false;
    };
    const prioritarias = new Set(todas.filter((t) => camino.has(t.c) || (elegida && dentroDeElegida(t.c))).slice(0, 150).map((t) => t.c));
    let cupo = TOPE - prioritarias.size;
    for (const nivelMax of [1, 2, 3, 4]) {
      for (const t of todas) {
        if (cupo <= 0) break;
        if (t.nivel === nivelMax && !prioritarias.has(t.c)) {
          prioritarias.add(t.c);
          cupo--;
        }
      }
    }
    prioritarias.add(wrapper!);
    elegidas = todas.filter((t) => prioritarias.has(t.c));
  }

  const porId = new Map<string, Component>();
  const nodos: Nodo[] = elegidas.map(({ c, padre }) => {
    porId.set(c.cid, c);
    const tipo = c === wrapper ? "pagina" : (c.get("type") ?? "default");
    const tag = c === wrapper ? "body" : (c.get("tagName") ?? "div");
    const n: Nodo = { id: c.cid, padre, tipo: tipo.slice(0, 40), tag: tag.slice(0, 20) };
    const clases = c.getClasses().join(" ");
    if (clases) n.clases = clases.slice(0, 120);
    if (c !== wrapper && esPiezaDeTexto(c)) {
      const t = textoDe(c);
      if (t) n.texto = t.slice(0, 200);
    } else if (/^h[1-6]$/.test(tag) || c.get("type") === "cuenta-regresiva") {
      const t = textoDe(c);
      if (t) n.texto = t.slice(0, 200);
    }
    const src = c.get("src") as string | undefined;
    if (typeof src === "string" && src) n.src = src.startsWith("data:") ? "data:" : src.slice(0, 300);
    const href = c.getAttributes().href as string | undefined;
    if (href) n.href = String(href).slice(0, 300);
    if (c === elegida) n.actual = estiloActual(c);
    return n;
  });
  return { nodos, porId };
}

function estiloActual(c: Component): Record<string, string> | undefined {
  const el = c.getEl() as HTMLElement | undefined;
  const vista = el?.ownerDocument?.defaultView;
  if (!el || !vista) return undefined;
  const cs = vista.getComputedStyle(el);
  const r: Record<string, string> = {};
  for (const p of ESTILO_ACTUAL) {
    const v = cs.getPropertyValue(p);
    if (v) r[p] = v.slice(0, 120);
  }
  return r;
}

function mediaDe(p: Pantalla): string {
  if (p === "telefono" || p === "tableta") {
    const d = DISPOSITIVOS.find((x) => x.id === p);
    return d && "widthMedia" in d ? `(max-width: ${d.widthMedia})` : "";
  }
  // «Sólo en la computadora»: más ancho que la tableta.
  if (p === "computadora") return "(min-width: 993px)";
  return "";
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");

function lugar(dest: Component, donde: "antes" | "despues" | "dentro", moviendo?: Component): { padre: Component; at: number } | null {
  if (donde === "dentro") return { padre: dest, at: dest.components().length };
  const padre = dest.parent();
  if (!padre) return null;
  let at = dest.index() + (donde === "despues" ? 1 : 0);
  if (moviendo && moviendo.parent() === padre && moviendo.index() < at) at--;
  return { padre, at };
}

export interface Contexto {
  porId: Map<string, Component>;
  paginas: { id: string; html: string; css: string }[];
  /** Cambia el estilo o el movimiento de toda la web (lo guarda el servidor). */
  cambiarWeb: (cambio: { accion: "estilo"; tema: string } | { accion: "movimiento"; movimiento: string }) => Promise<void>;
  /** La pieza elegida: lo nuevo sin lugar va después de su sección. */
  elegida: Component | null;
}

/** Aplica los cambios en orden. Devuelve los que salieron y las piezas tocadas (para mostrarlas). */
export async function aplicarCambios(ed: Editor, cambios: Cambio[], cx: Contexto): Promise<{ hechos: string[]; fallidos: number; tocadas: Component[] }> {
  const hechos: string[] = [];
  const tocadas: Component[] = [];
  let fallidos = 0;
  const wrapper = ed.getWrapper();
  for (const c of cambios) {
    try {
      const comp = "id" in c ? cx.porId.get(c.id) : undefined;
      if ("id" in c && (!comp || (!comp.parent() && comp !== wrapper))) throw new Error("ya no está");
      switch (c.tipo) {
        case "texto":
          comp!.components(esc(c.texto));
          tocadas.push(comp!);
          break;
        case "estilo": {
          if (!comp!.getAttributes().id) comp!.addAttributes({ id: comp!.getId() });
          const mediaText = mediaDe(c.pantalla);
          const antes = ed.Css.getIdRule(comp!.getId(), { mediaText })?.getStyle() ?? {};
          ed.Css.setIdRule(comp!.getId(), { ...antes, ...c.estilos }, { mediaText });
          tocadas.push(comp!);
          break;
        }
        case "quitar":
          comp!.remove();
          break;
        case "duplicar": {
          const copia = comp!.clone();
          comp!.parent()!.components().add(copia, { at: comp!.index() + 1 });
          tocadas.push(copia);
          break;
        }
        case "mover": {
          const l = lugar(cx.porId.get(c.destino)!, c.donde, comp);
          if (!l) throw new Error("sin lugar");
          comp!.move(l.padre, { at: l.at });
          tocadas.push(comp!);
          break;
        }
        case "agregar": {
          const contenido = c.bloque ? ed.Blocks.get(c.bloque)?.get("content") : c.html;
          if (!contenido || !wrapper) throw new Error("sin contenido");
          const destino = c.destino ? cx.porId.get(c.destino) : undefined;
          let l = destino ? lugar(destino, c.donde) : null;
          if (!l) {
            // Sin lugar: después de la sección de lo elegido, o antes del pie de página, o al final.
            let seccion = cx.elegida;
            while (seccion && seccion.parent() && seccion.parent() !== wrapper) seccion = seccion.parent()!;
            const hijos = wrapper.components();
            const ultimo = hijos.at(hijos.length - 1);
            l = seccion && seccion.parent() === wrapper
              ? { padre: wrapper, at: seccion.index() + 1 }
              : { padre: wrapper, at: ultimo?.get("tagName") === "footer" ? hijos.length - 1 : hijos.length };
          }
          const nuevo = l.padre.components().add(contenido as never, { at: l.at }) as unknown as Component | Component[];
          tocadas.push(...(Array.isArray(nuevo) ? nuevo : [nuevo]));
          break;
        }
        case "reemplazar":
          tocadas.push(...comp!.replaceWith(c.html));
          break;
        case "enlace": {
          let a: Component | undefined = comp;
          while (a && a.get("tagName") !== "a") a = a.parent();
          if (!a) throw new Error("no es un enlace");
          a.addAttributes({ href: c.href });
          tocadas.push(a);
          break;
        }
        case "imagen":
          if (comp!.get("type") === "image" || comp!.get("tagName") === "img") comp!.set("src", c.src);
          else {
            if (!comp!.getAttributes().id) comp!.addAttributes({ id: comp!.getId() });
            const antes = ed.Css.getIdRule(comp!.getId())?.getStyle() ?? {};
            ed.Css.setIdRule(comp!.getId(), { ...antes, "background-image": `url("${c.src}")`, "background-size": "cover", "background-position": "center" });
          }
          tocadas.push(comp!);
          break;
        case "pagina": {
          const p = cx.paginas.find((x) => x.id === c.pagina);
          if (!p) throw new Error("sin página");
          ed.select([]);
          ed.setComponents(p.html);
          ed.setStyle(p.css);
          break;
        }
        case "estiloWeb":
          if (c.tema) await cx.cambiarWeb({ accion: "estilo", tema: c.tema });
          if (c.movimiento) await cx.cambiarWeb({ accion: "movimiento", movimiento: c.movimiento });
          break;
      }
      hechos.push(c.descripcion);
    } catch {
      fallidos++;
    }
  }
  return { hechos, fallidos, tocadas: tocadas.filter((t) => t.parent()) };
}

/** Elige y muestra la primera pieza que cambió. */
export function mostrar(ed: Editor, tocadas: Component[]) {
  const c = tocadas[0];
  if (!c) return;
  ed.select(c);
  (c.getEl() as HTMLElement | undefined)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
}
