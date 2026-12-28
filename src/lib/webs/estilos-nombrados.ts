/**
 * Los estilos que se piden por su nombre de diseño («bento grid + glassmorphism + gradient mesh», «neumorphism»).
 * Se reconocen sin IA: un modelo chico contesta «listo» y no los aplica. Puro.
 */
import type { Cambio, Nodo, PedidoIa, Recursos } from "./disenador-ia";
import type { IdTema } from "./esquema";

const TEMA: [IdTema, RegExp][] = [
  ["cristal", /\bglas+mor(?:ph|f)\w*|\b(?:gradient mesh|mesh gradient|malla de color(?:es)?)\b|\b(?:efecto|estilo) (?:de )?(?:vidrio|cristal|glass)\b/],
  ["relieve", /\bneumor\w+|\bsoft ui\b|\b(?:efecto|estilo) (?:de )?relieve\b/],
];
const MOSAICO = /\bbento(?: grid)?\b|\ben mosaico\b|\b(?:estilo|tipo) mosaico\b/;
/** Hablan de quitarlo o de una sola pieza: eso lo resuelve la IA. */
const OTRA_COSA = /\b(?:sin|quita\w*|saca\w*|elimina\w*|no (?:quiero|uses|pongas)|menos|portada|menu|pie|boton\w*|titulo\w*|est[ae](?! (?:web|pagina|sitio))|solo)\b/;
const DE_RELLENO = /\b(?:y|e|con|el|la|un|una|de|del|en|al|a|mi|toda|todo|web|pagina|sitio|estilo|efecto|diseno|haz\w*|pon\w*|ponle|usa|aplica\w*|cambia\w*|dale|quiero|quisiera|que|sea|se|vea|como|tipo|esta|este|por favor|grid)\b|[^a-z0-9]/g;

const normal = (t: string) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

export interface Nombrado {
  tema?: IdTema;
  mosaico: boolean;
  /** El pedido no dice nada más: no hace falta la IA. */
  soloEso: boolean;
}

export function estilosNombrados(pedido: string): Nombrado | null {
  const t = normal(pedido);
  if (OTRA_COSA.test(t)) return null;
  const hallados = TEMA.flatMap(([tema, r]) => { const i = t.search(r); return i < 0 ? [] : [{ tema, i }]; }).sort((a, b) => a.i - b.i);
  const mosaico = MOSAICO.test(t);
  if (!hallados.length && !mosaico) return null;
  const resto = [...TEMA.map(([, r]) => r), MOSAICO].reduce((s, r) => s.replace(new RegExp(r, "g"), " "), t).replace(DE_RELLENO, "");
  return { ...(hallados[0] ? { tema: hallados[0].tema } : {}), mosaico, soloEso: !resto };
}

const LISTA = /(?:^|\s)(?:g-)?(?:tarjetas|lista)(?:\s|$)/;

/** Las tarjetas que ya están en la página; si no hay, la pieza lista para agregar. */
function mosaicoEn({ nodos, seleccion }: Pick<PedidoIa, "nodos"> & { seleccion?: string | null }, rec: Recursos): Cambio | null {
  const porId = new Map(nodos.map((n) => [n.id, n]));
  const dentro = (n: Nodo) => { for (let p: Nodo | undefined = n; p; p = p.padre ? porId.get(p.padre) : undefined) if (p.id === seleccion) return true; return false; };
  const listas = nodos.filter((n) => LISTA.test(n.clases ?? "") && nodos.filter((h) => h.padre === n.id).length >= 3);
  const lista = listas.find(dentro) ?? listas[0];
  if (lista) return { tipo: "mosaico", id: lista.id, descripcion: "Acomodé tus tarjetas en mosaico: la primera es la que más destaca." };
  const bloque = "geeper-beneficios-mosaico";
  if (!rec.bloques.some((b) => b.id === bloque)) return null;
  const portada = nodos.find((n) => n.tag === "section");
  return { tipo: "agregar", bloque, ...(portada ? { destino: portada.id } : {}), donde: "despues", descripcion: "Agregué tus puntos fuertes en mosaico." };
}

/** Los cambios de lo que se nombró, y después los de la IA que no los contradicen. */
export function conNombrados(cambios: Cambio[], pedido: Pick<PedidoIa, "nodos"> & { pedido?: string; seleccion?: string | null }, rec: Recursos): Cambio[] {
  const n = estilosNombrados(pedido.pedido ?? "");
  if (!n) return cambios;
  const propios: Cambio[] = n.tema ? [{ tipo: "estiloWeb", tema: n.tema, descripcion: "Cambié el estilo de toda la web." }] : [];
  const mosaico = n.mosaico ? mosaicoEn(pedido, rec) : null;
  if (mosaico) propios.push(mosaico);
  if (n.soloEso) return propios;
  return [...propios, ...cambios.filter((c) => !(n.tema && c.tipo === "estiloWeb" && c.tema) && !(mosaico && c.tipo === "agregar" && c.bloque === "geeper-beneficios-mosaico"))];
}
