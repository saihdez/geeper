/**
 * Acciones de la campaña con lo real del producto de Dimerso (content/v1): traer la ficha, preguntarle
 * por una afirmación y usar una de sus capturas en un video. Nunca lanzan por un fallo de la consola:
 * devuelven `{ ok: false, mensaje }` con una frase simple. Ver docs/INTEGRACIONES.md.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { db } from "../db";
import { dirDatos } from "../rutas";
import { bajarCaptura, leerFichaEnCache, nombreDeProducto, pedirFicha, preguntar } from "../consola-dimerso/contenido-cliente";
import { DatosCampana } from "./esquema";
import { aplicarRespuesta, importarFicha, preguntaDeAfirmacion } from "./producto-real";
import { dirCampana } from "./rutas-campana";
import { MAX_FILAS } from "./tabla";

export type Salida = { ok: true; mensaje: string } | { ok: false; mensaje: string };

async function leer(campanaId: string) {
  const fila = await db.campana.findUniqueOrThrow({ where: { id: campanaId } });
  return DatosCampana.parse(fila.datos);
}

async function guardar(campanaId: string, datos: DatosCampana) {
  await db.campana.update({ where: { id: campanaId }, data: { datos: DatosCampana.parse(datos) as object } });
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** «Traer lo real de <Producto>»: baja la ficha y sus capturas, e importa los hechos como datos aprobados. */
export async function traerLoReal(campanaId: string): Promise<Salida> {
  const datos = await leer(campanaId);
  const producto = datos.brief.productoDimerso;
  if (!producto) return { ok: false, mensaje: "Primero elige de qué producto de Dimerso es la campaña (en «Tu negocio»)." };
  const nombre = nombreDeProducto(producto);
  const f = await pedirFicha(producto);
  if (!f.ok) return { ok: false, mensaje: f.mensaje };
  const rutas: Record<string, string> = {};
  let fallidas = 0;
  for (const c of f.valor.capturas) {
    const r = await bajarCaptura(producto, c.id, { fichaActual: f.valor });
    if (r.ok) rutas[c.id] = r.valor.ruta;
    else fallidas++;
  }
  // Se vuelve a leer: mientras bajaban las capturas la persona pudo seguir escribiendo.
  const actual = await leer(campanaId);
  if (actual.brief.productoDimerso !== producto) return { ok: false, mensaje: "Cambiaste el producto de la campaña mientras se traía: vuelve a intentarlo." };
  const imp = importarFicha(actual, f.valor, producto, nombre, rutas);
  await guardar(campanaId, imp.datos);
  const partes = [
    `${plural(f.valor.hechos.length, "dato", "datos")} de ${nombre} (${imp.nuevas} nuevos, ${imp.actualizadas} actualizados)`,
    imp.retiradas ? `${plural(imp.retiradas, "dato ya no se confirma", "datos ya no se confirman")} y quedan sin aprobar` : "",
    f.valor.capturas.length ? `${plural(f.valor.capturas.length - fallidas, "captura", "capturas")}${fallidas ? ` (${fallidas} no se pudieron bajar)` : ""}` : "",
  ].filter(Boolean);
  return { ok: true, mensaje: `Listo: ${partes.join(", ")}.` };
}

/** «Preguntarle a <Producto>» por una afirmación sin aprobar. */
export async function preguntarAlProducto(campanaId: string, afirmacionId: string): Promise<Salida> {
  const datos = await leer(campanaId);
  const producto = datos.brief.productoDimerso;
  if (!producto) return { ok: false, mensaje: "La campaña no es de un producto de Dimerso." };
  const nombre = nombreDeProducto(producto);
  const a = datos.brief.afirmaciones.find((x) => x.id === afirmacionId);
  if (!a) return { ok: false, mensaje: "Ese dato ya no está en la campaña." };
  if (a.texto.trim().length < 3) return { ok: false, mensaje: "Escribe el dato antes de preguntar." };
  // Sin la ficha no se puede saber si los hechos que cite existen: se trae primero.
  const ficha = (await leerFichaEnCache(producto)) ?? (await pedirFicha(producto).then((r) => (r.ok ? r.valor : null)));
  if (!ficha) return { ok: false, mensaje: `Primero trae lo real de ${nombre}.` };
  const r = await preguntar(producto, preguntaDeAfirmacion(nombre, a.texto));
  if (!r.ok) return { ok: false, mensaje: r.mensaje };
  const actual = await leer(campanaId);
  const igual = actual.brief.afirmaciones.find((x) => x.id === afirmacionId);
  if (!igual || igual.texto !== a.texto) return { ok: false, mensaje: "El dato cambió mientras se preguntaba: vuelve a preguntar." };
  const res = aplicarRespuesta(actual, afirmacionId, r.valor, ficha, nombre);
  await guardar(campanaId, res.datos);
  return res.aprobada ? { ok: true, mensaje: res.aviso } : { ok: false, mensaje: res.aviso };
}

/**
 * «Usar en un video»: copia la captura a la carpeta de la campaña y la pone como imagen de inicio de
 * una fila nueva en la tabla de variantes del concepto (luego «Crear videos» hace el video).
 */
export async function usarCaptura(campanaId: string, capturaId: string, conceptoId: string): Promise<Salida> {
  const datos = await leer(campanaId);
  const real = datos.productoReal;
  const c = real?.capturas.find((x) => x.id === capturaId);
  if (!real || !c) return { ok: false, mensaje: "Esa captura ya no está: vuelve a traer lo real." };
  if (!c.ruta) return { ok: false, mensaje: "Esa captura no se pudo bajar: vuelve a traer lo real." };
  const concepto = datos.conceptos.find((x) => x.id === conceptoId);
  if (!concepto?.proyectoId) return { ok: false, mensaje: "Elige una idea que ya tenga video." };
  const filas = (datos.tablas[conceptoId] ??= []);
  if (filas.length >= MAX_FILAS) return { ok: false, mensaje: `La tabla de esa idea ya tiene ${MAX_FILAS} filas.` };
  const origen = path.join(dirDatos(), "productos", real.producto, "capturas", path.basename(c.ruta));
  const destino = path.join(dirCampana(campanaId), `${real.producto}-${c.id}${path.extname(c.ruta)}`);
  try {
    await fs.mkdir(path.dirname(destino), { recursive: true });
    await fs.copyFile(origen, destino);
  } catch {
    return { ok: false, mensaje: "La captura no está en esta computadora: vuelve a traer lo real." };
  }
  const usados = new Set(filas.map((f) => f.id));
  let n = filas.length + 1;
  while (usados.has(`f-cap-${n}`)) n++;
  filas.push({ id: `f-cap-${n}`, gancho: "", texto: "", imagen: path.relative(dirDatos(), destino).split(path.sep).join("/"), cta: "", concepto: null, error: "" });
  await guardar(campanaId, datos);
  return { ok: true, mensaje: `La captura «${c.titulo}» quedó como imagen de inicio en la tabla de «${concepto.nombre}». Toca «Crear videos» ahí.` };
}
