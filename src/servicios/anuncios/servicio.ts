/** Operaciones de la sección Anuncios sobre la base y los proyectos de Geeper. */
import { conservarDecisiones } from "../marketing/autorizacion";
import { leerNegocios } from "@/lib/perfil-disco";
import { conReintentos, guardarProyecto } from "@/lib/almacen";
import { db } from "@/lib/db";
import { identidadesEliminadas } from "@/lib/eliminar-identidad";
import { aplicarEdicion } from "@/lib/ediciones";
import { Formato, type Plataforma } from "@/lib/esquema";
import { versionDeProyecto } from "@/lib/render";
import { crearProyecto } from "../servicios";
import { ubicacion } from "@/lib/anuncios/catalogo";
import { DatosCampana, EstadoCampana, type Concepto } from "@/lib/anuncios/esquema";
import { revisar } from "@/lib/anuncios/revision";
import { reglasDeCampana } from "./reglas";
import { infoProyectos } from "./info-proyectos";
import { crearVariante, crearVarianteDeGancho } from "./variantes";
import { problemasDeFila, variableDePrueba } from "@/lib/anuncios/tabla";
import { imagenDeCampana } from "@/lib/anuncios/rutas-campana";
import { ideasAPropuesta, pedirIdeas } from "./ideas";
import { avisoNoDice, conLoQueNoDice, loQueNoDice, sinLoQueNoDice } from "@/lib/memoria";
import { contextoNegocio, negocioDeMarca } from "@/lib/memoria-disco";
import { plantillasParaIdeas } from "@/lib/anuncios/espia";
import { leerEspia } from "./espia-trabajo";
import { aplicarPropuesta } from "@/lib/anuncios/propuesta";
import { aprendizajeDesdeLaBase } from "@/lib/estadisticas/vista";
import { leerFichaEnCache } from "@/lib/consola-dimerso/contenido-cliente";

export { infoProyectos };

export async function leerCampana(id: string) {
  const fila = await db.campana.findUniqueOrThrow({ where: { id } });
  return { fila, datos: DatosCampana.parse(fila.datos) };
}

export async function revisionDe(datos: DatosCampana) {
  const info = await infoProyectos(datos.conceptos.map((c) => c.proyectoId ?? ""));
  return revisar(datos, info, { reglas: reglasDeCampana(datos.brief) });
}

export async function guardarDatos(id: string, cuerpo: { nombre?: string; estado?: string; datos?: unknown }) {
  const data: { nombre?: string; estado?: string; datos?: object } = {};
  if (cuerpo.nombre !== undefined) {
    const n = cuerpo.nombre.trim();
    if (!n || n.length > 120) throw new Error("El nombre debe tener entre 1 y 120 caracteres");
    data.nombre = n;
  }
  if (cuerpo.estado !== undefined) data.estado = EstadoCampana.parse(cuerpo.estado);
  return conReintentos(() => db.$transaction(async (tx) => {
    await tx.$executeRaw`UPDATE "Campana" SET "id" = "id" WHERE "id" = ${id}`;
    const fila = await tx.campana.findUniqueOrThrow({ where: { id } });
    if (cuerpo.datos !== undefined || data.estado === "archivada") {
      const actual = DatosCampana.parse(fila.datos);
      const siguiente = DatosCampana.parse(cuerpo.datos ?? fila.datos);
      conservarDecisiones(actual, siguiente);
      if (data.estado === "archivada") for (const e of siguiente.calendario) if (!e.publicacionId) e.aprobada = null;
      data.datos = siguiente;
    }
    return tx.campana.update({ where: { id }, data });
  }, { maxWait: 30_000, timeout: 30_000 }));
}

/**
 * Marca UNA entrada del calendario leyendo y guardando en la misma transacción, para no pisar lo que se
 * esté cambiando en la campaña desde otra pestaña. Empieza escribiendo, como al publicar (SEG-04).
 */
export async function marcarEntrada(id: string, entradaId: string, hecho: boolean) {
  await conReintentos(() =>
    db.$transaction(
      async (tx) => {
        await tx.$executeRaw`UPDATE "Campana" SET "id" = "id" WHERE "id" = ${id}`;
        const fila = await tx.campana.findUniqueOrThrow({ where: { id } });
        const datos = DatosCampana.parse(fila.datos);
        const e = datos.calendario.find((x) => x.id === entradaId);
        if (!e) throw new Error("Esa fecha ya no está en el calendario");
        e.hecho = hecho;
        await tx.campana.update({ where: { id }, data: { datos: datos as object } });
      },
      { maxWait: 30_000, timeout: 30_000 },
    ),
  );
}

function concepto(datos: DatosCampana, conceptoId: string): Concepto {
  const c = datos.conceptos.find((x) => x.id === conceptoId);
  if (!c) throw new Error("No existe ese concepto");
  return c;
}

/**
 * Crea el proyecto del concepto: MPT dice el guion tal cual (video_script) con la plantilla del brief
 * y el formato de su ubicación principal. No genera dos veces: si ya tiene video, hay que desvincularlo.
 */
export async function generarVideo(campanaId: string, conceptoId: string) {
  const { fila, datos } = await leerCampana(campanaId);
  const c = concepto(datos, conceptoId);
  if (c.proyectoId && (await db.proyecto.findUnique({ where: { id: c.proyectoId } }))) {
    throw new Error("Este concepto ya tiene un video. Desvincúlalo antes de generar otro.");
  }
  const guion = c.guion.trim();
  if (guion.length < 20) throw new Error("Escribe el guion (lo que se dice) antes de generar el video");
  const plantilla = datos.brief.plantilla || (await db.plantilla.findFirst({ where: { slug: { notIn: await identidadesEliminadas() } }, orderBy: { creado: "asc" } }))?.slug;
  if (!plantilla) throw new Error("No hay plantillas: crea una en Plantillas");
  const u = ubicacion(c.principal);
  const p = await crearProyecto({
    anuncio: (c.ubicaciones.length ? c.ubicaciones : datos.brief.ubicaciones)
      .map((id) => ubicacion(id)?.plataforma).filter((x): x is Plataforma => Boolean(x)),
    negocioId: datos.brief.negocioId,
    productoNegocio: c.productoNegocio ?? datos.brief.productoNegocio,
    tema: c.gancho.trim() || c.nombre,
    nombre: `${fila.nombre} · ${c.nombre}`,
    formato: u?.formato ?? "9:16",
    plantilla,
    guion,
  });
  c.proyectoId = p.id;
  await guardarDatos(campanaId, { datos });
  return p;
}

export async function vincular(campanaId: string, conceptoId: string, proyectoId: string | null) {
  const { datos } = await leerCampana(campanaId);
  const c = concepto(datos, conceptoId);
  if (proyectoId && !(await db.proyecto.findUnique({ where: { id: proyectoId } }))) throw new Error("No existe ese proyecto");
  c.proyectoId = proyectoId;
  await guardarDatos(campanaId, { datos });
}

/**
 * Deja el proyecto listo para anuncio: uso comercial (el QC bloquea licencias dudosas) y las
 * plataformas de sus ubicaciones (el QC mide la banda de cada interfaz). Crea una versión nueva:
 * hay que volver a renderizar.
 */
export async function prepararProyecto(campanaId: string, conceptoId: string, formato?: Formato) {
  const { datos } = await leerCampana(campanaId);
  const c = concepto(datos, conceptoId);
  if (!c.proyectoId) throw new Error("El concepto no tiene video");
  const ids = c.ubicaciones.length ? c.ubicaciones : datos.brief.ubicaciones;
  const nuevas = ids.map((id) => ubicacion(id)?.plataforma).filter((x): x is Plataforma => Boolean(x));
  let { p } = await versionDeProyecto(c.proyectoId);
  const plataformas = [...new Set([...p.plataformas, ...nuevas])];
  const cambios: string[] = [];
  if (!p.comercial || plataformas.length !== p.plataformas.length) {
    p = aplicarEdicion(p, { tipo: "cambiarDestino", comercial: true, plataformas });
    cambios.push("uso comercial y plataformas del anuncio");
  }
  if (formato && formato !== p.formato) {
    p = aplicarEdicion(p, { tipo: "cambiarFormato", formato });
    cambios.push(`formato ${formato}`);
  }
  if (!cambios.length) return { version: null, cambios };
  const version = await guardarProyecto(c.proyectoId, p, `Preparado para anuncio: ${cambios.join(", ")}`);
  return { version, cambios };
}

/**
 * Variante de gancho de un concepto con video: crea el proyecto copia (voz nueva de la primera
 * escena + render, sin GPU) y un concepto nuevo vinculado a él. Si la prueba está vacía, la deja
 * armada: control = el original, tratamiento = la variante, variable = gancho.
 */
export async function varianteDeGancho(campanaId: string, conceptoId: string, gancho: string) {
  const { fila, datos } = await leerCampana(campanaId);
  const c = concepto(datos, conceptoId);
  if (!c.proyectoId) throw new Error("El concepto no tiene video del que partir");
  if (datos.conceptos.length >= 30) throw new Error("La campaña ya tiene 30 conceptos");
  const letra = String.fromCharCode(66 + datos.conceptos.filter((x) => x.nombre.startsWith(`${c.nombre} · gancho`)).length);
  const nombre = `${c.nombre} · gancho ${letra}`.slice(0, 80);
  const p = await crearVarianteDeGancho(c.proyectoId, gancho, `${fila.nombre} · ${nombre}`);
  const g = gancho.replace(/\s+/g, " ").trim();
  const nuevo: Concepto = {
    ...structuredClone(c),
    id: `c-${p.id.slice(-8)}`,
    nombre,
    gancho: g.slice(0, 200),
    guion: c.gancho && c.guion.includes(c.gancho) ? c.guion.replace(c.gancho, g) : c.guion,
    hipotesis: `Cambiar sólo el gancho («${c.gancho || "original"}» → «${g}») cambia la métrica primaria.`.slice(0, 400),
    proyectoId: p.id,
  };
  datos.conceptos.push(nuevo);
  if (!datos.prueba.control && !datos.prueba.tratamientos.length) {
    datos.prueba.control = c.id;
    datos.prueba.tratamientos = [nuevo.id];
    datos.prueba.variable = "gancho";
  }
  await guardarDatos(campanaId, { datos });
  return { proyecto: { id: p.id }, concepto: nuevo.id };
}

/**
 * Crea un video por cada fila de la tabla de variantes del concepto que todavía no tenga el suyo.
 * Cada video es una copia del original con los cambios de su fila (ver variantes.ts) y entra como un
 * concepto nuevo. Si una fila falla, queda su error en la tabla y se sigue con las demás. Si la prueba
 * está vacía, queda armada: el original contra las variantes.
 */
export async function variantesDeTabla(campanaId: string, conceptoId: string) {
  const { fila: campana, datos } = await leerCampana(campanaId);
  const c = concepto(datos, conceptoId);
  if (!c.proyectoId) throw new Error("El concepto no tiene video del que partir");
  const filas = datos.tablas[conceptoId] ?? [];
  const pendientes = filas.filter((f) => !f.concepto);
  if (!pendientes.length) throw new Error("No hay filas nuevas en la tabla");
  if (datos.conceptos.length + pendientes.length > 30) throw new Error(`La campaña admite 30 conceptos; con estas filas serían ${datos.conceptos.length + pendientes.length}. Borra algunos o usa menos filas.`);
  const creados: string[] = [];
  const guardar = () => guardarDatos(campanaId, { datos });
  function nuevoConcepto(f: (typeof pendientes)[number], nombre: string, proyectoId: string): Concepto {
    const g = f.gancho.replace(/\s+/g, " ").trim();
    const cambios = [g && `gancho «${g}»`, f.texto && `texto «${f.texto}»`, f.imagen && "otra imagen de inicio", f.cta && `botón «${f.cta}»`].filter(Boolean).join(", ");
    return {
      ...structuredClone(c),
      id: `c-${proyectoId.slice(-8)}`,
      nombre,
      gancho: (g || c.gancho).slice(0, 200),
      guion: g && c.gancho && c.guion.includes(c.gancho) ? c.guion.replace(c.gancho, g) : c.guion,
      cta: (f.cta || c.cta).slice(0, 120),
      hipotesis: `Cambiar ${cambios} cambia la métrica primaria.`.slice(0, 400),
      proyectoId,
    };
  }

  for (const f of pendientes) {
    const n = filas.indexOf(f) + 1;
    const problemas = problemasDeFila(f);
    if (problemas.length) {
      f.error = problemas.join("; ");
      continue;
    }
    try {
      // La imagen sólo puede venir de la carpeta de esta campaña (la que llena la tabla).
      const imagenAbs = f.imagen ? imagenDeCampana(campanaId, f.imagen) : undefined;
      const nombre = `${c.nombre} · variante ${n}`.slice(0, 80);
      const p = await crearVariante(c.proyectoId, { gancho: f.gancho || undefined, texto: f.texto || undefined, cta: f.cta || undefined, imagenAbs }, `${campana.nombre} · ${nombre}`);
      const nuevo = nuevoConcepto(f, nombre, p.id);
      datos.conceptos.push(nuevo);
      f.concepto = nuevo.id;
      f.error = "";
      creados.push(nuevo.id);
    } catch (e) {
      f.error = (e instanceof Error ? e.message : String(e)).slice(0, 400);
    }
    await guardar();
  }
  if (creados.length && !datos.prueba.control && !datos.prueba.tratamientos.length) {
    datos.prueba.control = c.id;
    datos.prueba.tratamientos = creados;
    datos.prueba.variable = variableDePrueba(pendientes.filter((f) => f.concepto));
  }
  await guardar();
  return { creados, errores: pendientes.filter((f) => f.error).length };
}

/** «Propónme ideas»: borradores del LLM local que entran como conceptos nuevos (sin video). */
export async function proponerIdeas(campanaId: string, usarDatos = true) {
  const { datos } = await leerCampana(campanaId);
  if (!datos.brief.producto.trim() && !datos.brief.oferta.trim()) throw new Error("Primero cuéntanos qué vendes y qué ofreces (Brief): las ideas salen de ahí.");
  if (datos.conceptos.length >= 27) throw new Error("La campaña ya tiene casi 30 ideas: borra algunas antes de pedir más.");
  const espia = await leerEspia(campanaId).catch(() => null);
  // Lo que ya publicaste de este producto (en las redes de la campaña): parte de lo que funcionó.
  const redes = datos.brief.ubicaciones.flatMap((u) => { const r = ubicacion(u)?.red; return r ? [r] : []; });
  const aprendizaje = await aprendizajeDesdeLaBase({ producto: datos.brief.productoDimerso, redes }).catch(() => null);
  // Lo real del producto de Dimerso (si ya se trajo): el modelo sólo puede afirmar eso.
  const ficha = await leerFichaEnCache(datos.brief.productoDimerso);
  // Manda el negocio que se llama como la marca; con un producto de Dimerso, sólo su ficha.
  const negocio = (datos.brief.negocioId ? leerNegocios().negocios.find((n) => n.id === datos.brief.negocioId) : null) ?? negocioDeMarca(datos.brief.marca);
  const contexto = usarDatos && !ficha && !datos.brief.productoDimerso ? contextoNegocio(negocio, "anuncios") : null;
  const ganchos = plantillasParaIdeas(espia?.estado === "listo" ? espia : null);
  // Lo que nunca se dice vale aunque la campaña sea de un producto: el de su perfil y el de su empresa.
  const nunca = [...new Set([...(contexto?.nunca ?? []), ...reglasDeCampana(datos.brief).nunca.map((n) => n.texto)])];
  const conNunca = conLoQueNoDice(contexto, nunca, negocio?.nombre ?? datos.brief.marca);
  const { resultado: crudo } = await sinLoQueNoDice(nunca, () => pedirIdeas(datos, {}, ganchos, aprendizaje, ficha, conNunca), (t) => t);
  const propuesta = ideasAPropuesta(datos, crudo);
  for (const c of propuesta.conceptos) {
    const quedan = loQueNoDice(`${c.gancho} ${c.guion} ${c.cta}`, nunca);
    if (quedan.length) c.hipotesis = avisoNoDice(quedan);
  }
  const { datos: nuevos, cambios } = aplicarPropuesta(datos, propuesta);
  await guardarDatos(campanaId, { datos: nuevos });
  return { nuevas: nuevos.conceptos.slice(datos.conceptos.length).map((c) => c.id), cambios, basadoEn: aprendizaje?.basadoEn ?? 0 };
}
