/**
 * Los elementos nativos (botones, campos…) que se van pintando, con sus propiedades, para llamar a sus
 * manejadores sin un navegador. Se usa dentro de vi.mock("react/jsx-runtime") y su gemelo de desarrollo.
 */
export interface Pintado { tipo: string; props: Record<string, unknown> }
export const pintados: Pintado[] = [];

type Crear = (tipo: unknown, props: Record<string, unknown>, ...resto: unknown[]) => unknown;

/** El mismo módulo de JSX, pero anotando cada elemento nativo. */
export function anotarJsx<M extends object>(modulo: M): M {
  const copia = { ...modulo } as Record<string, unknown>;
  for (const nombre of ["jsx", "jsxs", "jsxDEV"]) {
    const original = copia[nombre] as Crear | undefined;
    if (!original) continue;
    copia[nombre] = (tipo: unknown, props: Record<string, unknown>, ...resto: unknown[]) => {
      if (typeof tipo === "string") pintados.push({ tipo, props });
      return original(tipo, props, ...resto);
    };
  }
  return copia as M;
}

/** El texto de lo que hay dentro de un elemento, sin componentes. */
function textoDe(nodo: unknown): string {
  if (typeof nodo === "string" || typeof nodo === "number") return String(nodo);
  if (Array.isArray(nodo)) return nodo.map(textoDe).join("");
  if (nodo && typeof nodo === "object" && "props" in nodo) return textoDe((nodo as { props: { children?: unknown } }).props.children);
  return "";
}

/** Pulsa el último botón pintado con ese texto. */
export function pulsar(texto: string): void {
  const boton = pintados.findLast((p) => p.tipo === "button" && textoDe(p.props.children).includes(texto));
  if (!boton) throw new Error(`No hay un botón «${texto}»`);
  (boton.props.onClick as () => void)();
}
