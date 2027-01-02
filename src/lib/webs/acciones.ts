/** Los cambios que la persona puede hacer en el paso «Revisa y cambia». Puro: se prueba sin disco. */
import { z } from "zod";
import { CATALOGO } from "./catalogo";
import { DIBUJOS } from "./dibujos";
import { conEstilo, Datos, Imagen, IdEstiloWeb, IdTipo, NegocioWeb, type Web } from "./esquema";
import { limpiarWeb } from "./limpieza";
import { seccionNueva } from "./textos";

const seccion = z.string().max(80);

export const Accion = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("estilo"), tema: IdEstiloWeb }),
  z.object({ accion: z.literal("movimiento"), movimiento: z.enum(["suave", "vivo", "profundo", "ninguno"]) }),
  z.object({ accion: z.literal("variante"), seccion }),
  z.object({ accion: z.literal("textos"), seccion, datos: Datos.omit({ imagenes: true, telon: true, dibujo: true }) }),
  z.object({ accion: z.literal("dibujo"), seccion, dibujo: z.enum(DIBUJOS).nullable() }),
  /** La foto de la portada; null la quita. */
  z.object({ accion: z.literal("foto"), seccion, imagen: Imagen.nullable() }),
  z.object({ accion: z.literal("mover"), seccion, hacia: z.enum(["arriba", "abajo"]) }),
  z.object({ accion: z.literal("quitar"), seccion }),
  z.object({ accion: z.literal("agregar"), tipo: IdTipo }),
  z.object({ accion: z.literal("negocio"), negocio: NegocioWeb.omit({ logo: true }) }),
  /** Quita los adornos de todos los textos (limpieza.ts). */
  z.object({ accion: z.literal("limpiar") }),
]);
export type Accion = z.infer<typeof Accion>;

export function aplicar(web: Web, a: Accion): Web {
  if (a.accion === "estilo") return { ...conEstilo(web, a.tema), elegido: true };
  if (a.accion === "movimiento") return { ...web, estilo: { ...web.estilo, movimiento: a.movimiento } };
  if (a.accion === "negocio") return { ...web, negocio: { ...a.negocio, logo: web.negocio.logo } };

  if (a.accion === "limpiar") return limpiarWeb(web).web;

  const lista = [...web.secciones];
  if (a.accion === "agregar") {
    if (lista.some((s) => s.tipo === a.tipo)) throw new Error("Esa sección ya está en tu web.");
    // Antes del llamado final (o del pie), que es donde se esperan.
    const i = lista.findIndex((s) => s.tipo === "llamado" || s.tipo === "pie");
    lista.splice(i < 0 ? lista.length : i, 0, seccionNueva(a.tipo, web.negocio, web.objetivo));
    return { ...web, secciones: lista };
  }

  const i = lista.findIndex((s) => s.id === a.seccion);
  const actual = lista[i];
  if (!actual) throw new Error("Esa sección ya no está. Recarga la página.");
  const info = CATALOGO[actual.tipo];

  if (a.accion === "variante") {
    const v = info.variantes[(info.variantes.indexOf(actual.variante) + 1) % info.variantes.length]!;
    lista[i] = { ...actual, variante: v };
  } else if (a.accion === "textos") {
    lista[i] = { ...actual, datos: { ...actual.datos, ...a.datos }, borrador: false };
  } else if (a.accion === "foto") {
    if (actual.tipo !== "portada") throw new Error("Esa foto va en la portada.");
    lista[i] = { ...actual, datos: { ...actual.datos, imagenes: a.imagen ? [a.imagen] : undefined } };
  } else if (a.accion === "dibujo") {
    if (actual.tipo !== "portada") throw new Error("El dibujo va en la portada.");
    lista[i] = { ...actual, datos: { ...actual.datos, dibujo: a.dibujo ?? undefined } };
  } else {
    if (info.fija) throw new Error(`«${info.nombre}» va siempre en su lugar.`);
    if (a.accion === "quitar") lista.splice(i, 1);
    else {
      const j = a.hacia === "arriba" ? i - 1 : i + 1;
      const otra = lista[j];
      if (!otra || CATALOGO[otra.tipo].fija) return web;
      [lista[i], lista[j]] = [otra, actual];
    }
  }
  return { ...web, secciones: lista };
}
