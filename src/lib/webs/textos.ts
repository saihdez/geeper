/**
 * Textos de partida hechos sólo con los datos del negocio, sin IA. No inventan opiniones, cifras,
 * precios, premios ni promesas: invitan a escribir y dicen lo que la persona contó.
 */
import { CATALOGO } from "./catalogo";
import type { Aspecto } from "./aspecto";
import type { IdObjetivo, IdTipo, NegocioWeb, Seccion } from "./esquema";
import { varianteInicial } from "./variantes";

const BOTON: Record<IdObjetivo, string> = { escriban: "Escríbenos", vender: "Hacer un pedido", mostrar: "Cotiza el tuyo", lanzamiento: "Quiero saber más", evento: "Quiero ir" };

/** Un dato que no se ve en otra parte; la ciudad va en la frase de abajo, junto al botón. */
const SOBRETITULO: Record<IdObjetivo, string> = { escriban: "", vender: "", mostrar: "", lanzamiento: "Muy pronto", evento: "Te invitamos" };

export function textoBoton(objetivo: IdObjetivo, tieneWhatsapp: boolean): string {
  return objetivo === "escriban" && tieneWhatsapp ? "Escríbenos por WhatsApp" : BOTON[objetivo];
}

function bajada({ descripcion, ciudad }: NegocioWeb): string {
  const d = descripcion?.trim() ?? "";
  if (!ciudad || d.toLowerCase().includes(ciudad.toLowerCase())) return d || "Cuéntanos qué necesitas.";
  return `${d ? `${d}${/[.!?…]$/.test(d) ? "" : "."} Estamos` : "Estamos"} en ${ciudad}.${d ? "" : " Cuéntanos qué necesitas."}`.slice(0, 600);
}

function datosDe(tipo: IdTipo, n: NegocioWeb, objetivo: IdObjetivo): Seccion["datos"] {
  const boton = textoBoton(objetivo, !!n.whatsapp);
  const canal = n.whatsapp ? "por WhatsApp" : n.correo ? "por correo" : "desde esta página";
  switch (tipo) {
    case "menu":
      // En el teléfono, uno largo baja a otra fila.
      return { boton: BOTON[objetivo] };
    case "portada":
      return {
        sobretitulo: SOBRETITULO[objetivo],
        titulo: n.nombre,
        texto: bajada(n),
        boton,
      };
    case "beneficios":
      return {
        titulo: "Cómo trabajamos",
        items: [
          { titulo: "Cuéntanos", texto: `Escríbenos ${canal} y dinos qué buscas.` },
          { titulo: "Te respondemos", texto: "Vemos contigo las opciones y los detalles." },
          { titulo: "Coordinamos", texto: n.ciudad ? `Nos ponemos de acuerdo para la entrega o la visita en ${n.ciudad}.` : "Nos ponemos de acuerdo en el día y la forma." },
        ],
      };
    case "pasos":
      return datosDe("beneficios", n, objetivo);
    case "muestra":
      return { titulo: "Lo que hacemos", items: [{ titulo: n.nombre, texto: n.descripcion ?? "" }] };
    case "detalle":
      return { titulo: "Todo lo que incluye", items: [{ titulo: "Escribe el primer grupo", texto: "", puntos: ["Escribe aquí algo que incluye"] }] };
    case "precios":
      return { titulo: "Precios", boton, items: [{ titulo: "Escribe el nombre del plan", texto: "", etiqueta: "Tu precio", puntos: ["Escribe aquí qué incluye"] }] };
    // Opiniones, personas y aliados los escribe la persona: Geeper no inventa a nadie.
    case "opiniones":
      return { titulo: "Lo que dicen de nosotros", items: [{ titulo: "Escribe el nombre de quien lo dijo", texto: "Escribe aquí lo que te dijo, con sus palabras y con su permiso.", etiqueta: "" }] };
    case "equipo":
      return { titulo: "Quiénes te atienden", items: [{ titulo: "Escribe el nombre", texto: "", etiqueta: "" }] };
    case "galeria":
      return { titulo: "Fotos", items: [] };
    case "aliados":
      return { titulo: "Trabajamos con", items: [{ titulo: "Escribe el nombre", texto: "" }] };
    case "lugar":
      return { titulo: "Dónde estamos", items: [] };
    case "preguntas":
      return {
        titulo: "Preguntas frecuentes",
        items: [
          { titulo: "¿Cómo me comunico con ustedes?", texto: `Escríbenos ${canal}.` },
          ...(n.direccion || n.ciudad ? [{ titulo: "¿Dónde están?", texto: `Estamos en ${[n.direccion, n.ciudad].filter(Boolean).join(", ")}.` }] : []),
        ],
      };
    case "llamado":
      return { titulo: "¿Hablamos?", texto: `Escríbenos ${canal} y cuéntanos qué necesitas.`, boton };
    case "pie":
      return { texto: n.descripcion?.slice(0, 200) ?? "" };
    case "objeto":
      return { titulo: "Míralo por todos lados", texto: "Baja para girarlo.", imagenes: [] };
  }
}

export function seccionNueva(tipo: IdTipo, n: NegocioWeb, objetivo: IdObjetivo): Seccion {
  // El menú y el pie no tienen nada que revisar: salen de los datos del negocio.
  return { id: tipo, tipo, variante: varianteInicial(tipo, n, objetivo) ?? CATALOGO[tipo].variantes[0]!, datos: datosDe(tipo, n, objetivo), ...(CATALOGO[tipo].fija ? {} : { borrador: true }) };
}

export const seccionesIniciales = (n: NegocioWeb, objetivo: IdObjetivo): Seccion[] =>
  (["menu", "portada", "beneficios", ...(objetivo === "mostrar" ? (["galeria"] as const) : []), "preguntas", ...(n.direccion?.trim() ? (["lugar"] as const) : []), "llamado", "pie"] as const).map((t) => {
    const s = seccionNueva(t, n, objetivo);
    // Los tres puntos de partida van como lista: tres tarjetas iguales es lo que tienen todas las webs hechas por IA.
    return t === "beneficios" ? { ...s, variante: "lista" } : s;
  });

export interface PartidaMarca {
  aspecto: Aspecto;
  /** Lo que dice su propia página; vacío si la identidad es de otra marca. */
  propia: boolean;
  /** De dónde leer sus secciones: su página o, con `#`, su parte dentro de la de su empresa. */
  url?: string;
  nombre: string;
  /** Qué hace, si lo contó en «Lo que te hace diferente». */
  descripcion: string;
  /** Lo que ofrece, de su catálogo. */
  ofrece: { titulo: string; texto: string }[];
}

/** Las secciones de partida, acomodadas como la página de la marca y con lo que ofrece. */
export const conMarca = (secciones: Seccion[], p: PartidaMarca): Seccion[] =>
  secciones.map((s) => {
    const boton = p.propia && p.aspecto.llamado && s.datos.boton !== undefined ? { boton: p.aspecto.llamado } : {};
    const datos = { ...s.datos, ...boton };
    if (s.tipo === "portada") {
      return { ...s, variante: p.aspecto.centrada ? "centrada" : "lateral", datos: { ...datos, ...(p.propia && p.aspecto.titulo ? { sobretitulo: p.nombre, titulo: p.aspecto.titulo } : {}), ...(p.propia && p.aspecto.bajada ? { texto: p.aspecto.bajada } : {}) } };
    }
    if (s.tipo === "beneficios" && p.ofrece.length) return { ...s, variante: p.ofrece.length > 3 ? "mosaico" : "lista", datos: { titulo: `Lo que hace ${p.nombre}`, items: p.ofrece.slice(0, 12) } };
    return { ...s, datos };
  });
