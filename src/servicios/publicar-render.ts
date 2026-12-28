/**
 * Publica un render aprobado en una o varias cuentas: una `Publicacion` y un trabajo `publicar.subir` por
 * cuenta, todo en una transacción (o se encolan todas o ninguna). Lo usan «Publicar en redes» y el piloto.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Cuenta, Prisma } from "../generated/prisma/client";
import { conReintentos } from "@/lib/almacen";
import { MAX_INTENTOS, TIPOS } from "@/lib/cola";
import { db } from "@/lib/db";
import { rutaPortadaElegida } from "./portada";
import { dirProyecto } from "@/lib/rutas";
import { admite, obtenerRed } from "./redes/index";
import { etapaProgramada } from "./redes/publicar";
import { ProductoDimerso } from "@/lib/anuncios/esquema";
import { avisarCambioDeCampanas } from "./consola-dimerso/enviar";
import { vinculosDesdeLaBase } from "@/lib/consola-dimerso/producto";
import { conPie, esBorradorDeGeeper, leerOpciones, OpcionesPublicar } from "./redes/opciones";
import { opcionesDeCuentas, revisarOpciones } from "./redes/opciones-cuenta";
import { cargarAppsPuente } from "./redes/puente";
import { validarPublicacion, vistaFecha, vistaCuenta, verificarAntesDeSubir, type Despacho } from "./marketing/autorizacion";
import type { Privacidad } from "./redes/tipos";

const DestinoPublicar = z.object({
  cuentaId: z.string().min(1),
  titulo: z.string().trim().min(1).max(100),
  descripcion: z.string().max(5000),
  privacidad: z.enum(["publico", "no_listado", "privado", "borrador"]),
  programada: z.iso.datetime({ offset: true }).nullable().optional(),
  /** Poner la portada elegida del proyecto como miniatura (YouTube, videos horizontales). */
  portada: z.boolean().optional(),
  /** Las opciones para este video. Sin el campo, las de la cuenta (con su texto fijo al final). */
  opciones: OpcionesPublicar.optional(),
});

const PedidoPublicar = z.object({
  renderId: z.string().min(1),
  destinos: z.array(DestinoPublicar).min(1).max(20),
  /** De qué producto de Dimerso es el video. Sin el campo, el de la campaña del video (si hay). */
  productoDimerso: ProductoDimerso.nullable().optional(),
});

export type PedidoPublicar = z.input<typeof PedidoPublicar>;

const ACTIVOS = ["pendiente", "corriendo"];
/** Las opciones de un borrador que espera en Geeper (después van en el trabajo). */
const claveBorrador = (id: string) => `publicacion.opciones.${id}`;

const trabajoDeSubida = (proyectoId: string, payload: Prisma.InputJsonObject) => ({
  proyectoId, tipo: "publicar.subir", motor: TIPOS["publicar.subir"].motor, usaGpu: TIPOS["publicar.subir"].usaGpu, payload, maxIntentos: MAX_INTENTOS,
});

/** «Publicar» un borrador guardado en Geeper: pasa a público y recién ahora se encola la subida. */
export async function publicarBorrador(id: string) {
  const pub = await db.publicacion.findUniqueOrThrow({ where: { id }, include: { cuenta: true } });
  if (!esBorradorDeGeeper(pub)) throw new Error("Sólo se publica así un borrador guardado en Geeper.");
  if (pub.cuenta.estado !== "conectada") throw new Error(`La cuenta ${pub.cuenta.alias ?? pub.cuenta.usuario} está «${pub.cuenta.estado}»: reconéctala en Cuentas`);
  const fila = await conReintentos(() =>
    db.$transaction(
      async (tx) => {
        // Condicionado y primero: dos clics no lo suben dos veces.
        const r = await tx.publicacion.updateMany({ where: { id, estado: "borrador", trabajoId: null, idExterno: null }, data: { estado: "pendiente", privacidad: "publico", error: null } });
        if (r.count !== 1) throw new Error("Ese borrador ya se publicó o se descartó.");
        await verificarAntesDeSubir(tx, pub);
        const guardadas = await tx.sistema.findUnique({ where: { clave: claveBorrador(id) } });
        const opciones = leerOpciones(guardadas ? JSON.parse(guardadas.valor) : {});
        const trabajo = await tx.trabajo.create({ data: trabajoDeSubida(pub.proyectoId, { publicacionId: id, opciones }) });
        await tx.sistema.deleteMany({ where: { clave: claveBorrador(id) } });
        return tx.publicacion.update({ where: { id }, data: { trabajoId: trabajo.id } });
      },
      { maxWait: 30_000, timeout: 30_000 },
    ),
  );
  avisarCambioDeCampanas();
  return fila;
}

/** Descartar un borrador que sólo está en Geeper. */
export async function descartarBorrador(id: string) {
  const r = await db.publicacion.updateMany({ where: { id, estado: "borrador", trabajoId: null, idExterno: null }, data: { estado: "cancelada", error: "Cancelado por la persona" } });
  if (r.count !== 1) throw new Error("Ese borrador ya se publicó o se descartó.");
  await db.sistema.deleteMany({ where: { clave: claveBorrador(id) } });
  avisarCambioDeCampanas();
  return db.publicacion.findUniqueOrThrow({ where: { id } });
}

/** Las redes que no programan solas: el trabajo espera en la fila y la subida empieza a esa hora. */
const esperaHasta = (red: { programar: boolean }, programada: Date | null) => (programada && !red.programar ? { noAntesDe: programada, etapa: etapaProgramada(programada) } : {});

type Destino = z.output<typeof DestinoPublicar>;

/** La portada se congela al encolar: si después se crea otra, esta publicación usa la que se vio. */
async function congelarPortada(id: string, render: { id: string; perfil: string }) {
  if (render.perfil !== "youtube-16x9") throw new Error("La portada como miniatura sólo se usa en videos horizontales de YouTube");
  const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
  const elegida = await rutaPortadaElegida(fila.slug);
  if (!elegida) throw new Error("Este video no tiene portada elegida: créala en «Portada del video»");
  const miniatura = path.join(dirProyecto(fila.slug), "portada", `publicada-${render.id}.jpg`);
  await fs.copyFile(elegida, miniatura);
  return miniatura;
}

/** Lo que la red y la cuenta no permiten, dicho antes de encolar nada. */
function revisarDestino(d: Destino, c: Cuenta | undefined, perfil: string) {
  if (!c) throw new Error(`No existe la cuenta ${d.cuentaId}`);
  const nombre = c.alias ?? c.usuario;
  if (c.estado !== "conectada") throw new Error(`La cuenta ${nombre} está «${c.estado}»: reconéctala en Cuentas`);
  const red = obtenerRed(c.red);
  if (!admite(red, perfil)) throw new Error(`${red.nombre} no admite el formato ${perfil} (${nombre})`);
  if (d.portada && !red.miniatura) throw new Error(`${red.nombre} no permite poner una portada propia desde aquí (${nombre})`);
  if (!red.privacidades.includes(d.privacidad as Privacidad)) throw new Error(`${red.nombre} no admite la privacidad «${d.privacidad}» (${nombre})`);
  if (d.opciones) revisarOpciones(d.opciones);
  if (d.programada) {
    if (d.privacidad === "borrador" && red.borradorEnGeeper) throw new Error(`Un borrador no sale solo: elige «público» para programarlo en ${nombre}`);
    if (red.id === "youtube" && d.privacidad !== "privado") throw new Error(`YouTube sólo programa videos privados: elige «privado» para ${nombre}`);
    if (new Date(d.programada).getTime() <= Date.now() + 60_000) throw new Error(`La hora programada para ${nombre} ya pasó o es demasiado cercana`);
  }
}

/** Lo que se envía tiene que ser exactamente lo que la persona aprobó en el calendario. */
function comprobarAprobado(d: Destino, a: Despacho["aprobada"], vista: ReturnType<typeof vistaFecha>) {
  if (vista.sello !== a.sello || d.privacidad !== vista.privacidad || d.titulo !== a.titulo || d.descripcion !== a.descripcion || d.opciones) {
    throw new Error("Cambió el contenido o la privacidad. Vuelve a aprobar la fecha.");
  }
}

/** Quita la publicación anterior de esta entrega en esa cuenta, sólo si es seguro empezar de cero. */
async function liberarPrevia(tx: Prisma.TransactionClient, renderId: string, cuentaId: string, conDespacho: boolean) {
  const previa = await tx.publicacion.findUnique({ where: { renderId_cuentaId: { renderId, cuentaId } } });
  if (!previa) return;
  if (conDespacho || previa.entradaId) throw new Error("Esta entrega ya tiene publicación. Revisa el calendario.");
  const trabajo = previa.trabajoId ? await tx.trabajo.findUnique({ where: { id: previa.trabajoId }, select: { estado: true, payload: true } }) : null;
  const activo = !!trabajo && ACTIVOS.includes(trabajo.estado);
  // Si ya se llamó a publicar (Instagram) o hay algo publicado, sólo se retoma con «Reintentar»:
  // empezar de cero podría duplicar el video si la publicación llegó pero no se guardó.
  const pl = (trabajo?.payload ?? {}) as Record<string, unknown>;
  const quizasPublicado = !!previa.idExterno || !!pl.publicando || !!pl.publicado;
  const libre = esBorradorDeGeeper(previa) || (previa.estado === "cancelada" ? !quizasPublicado : previa.estado === "fallida" && !quizasPublicado && !activo);
  if (!libre) throw new Error(`Ya existe una publicación de este render en esa cuenta (estado ${previa.estado})`);
  await tx.sistema.deleteMany({ where: { clave: claveBorrador(previa.id) } });
  await tx.publicacion.delete({ where: { id: previa.id } });
}

export async function publicarRender(id: string, entrada: unknown, origen?: Despacho | { huellaCuenta: string }) {
  const pedido = PedidoPublicar.parse(entrada);
  const { renderId, destinos } = pedido;
  const despacho = origen && "aprobada" in origen ? origen : undefined;
  if (origen && destinos.length !== 1) throw new Error("Confirma una cuenta por envío.");
  const productoDimerso = pedido.productoDimerso !== undefined ? pedido.productoDimerso : ((await vinculosDesdeLaBase()).get(id)?.producto ?? null);
  if (new Set(destinos.map((d) => d.cuentaId)).size !== destinos.length) throw new Error("Hay una cuenta repetida en los destinos");

  const render = await db.render.findFirst({ where: { id: renderId, proyectoId: id } });
  if (!render) throw new Error("Ese render no es de este proyecto");
  if (render.estado !== "aprobado") throw new Error("Sólo se publica un render aprobado por el QC");

  const miniatura = destinos.some((d) => d.portada) ? await congelarPortada(id, render) : null;
  const cuentas = await db.cuenta.findMany({ where: { id: { in: destinos.map((d) => d.cuentaId) } } });
  if (cuentas.some((c) => c.red === "tiktok")) await cargarAppsPuente();
  for (const d of destinos) revisarDestino(d, cuentas.find((x) => x.id === d.cuentaId), render.perfil);

  // SEG-04: la transacción empieza ESCRIBIENDO. En SQLite con WAL, una que empieza leyendo y después
  // escribe falla si otro proceso (el worker) escribió entretanto. Con un UPDATE que no cambia nada, la
  // base espera su turno (busy_timeout, 10 s) y desde ahí nadie más escribe hasta el final. El plazo de la
  // transacción tiene que dejar caber esa espera: si se corta antes, la conexión queda a medias.
  const publicaciones = await conReintentos(() =>
    db.$transaction(
      async (tx) => {
        await tx.$executeRaw`UPDATE "Proyecto" SET "id" = "id" WHERE "id" = ${id}`;
        return crearPublicaciones(tx);
      },
      { maxWait: 30_000, timeout: 30_000 },
    ),
  );
  avisarCambioDeCampanas();
  return publicaciones;

  async function crearPublicaciones(tx: Prisma.TransactionClient) {
    const out = [];
    const deCuenta = await opcionesDeCuentas(cuentas.map((c) => c.id), tx);
    for (const d of destinos) {
      const { proyecto, cuenta, datos, e } = await validarPublicacion(tx, id, renderId, d.cuentaId, despacho);
      const opciones = d.opciones ?? deCuenta.get(d.cuentaId)!;
      if (origen && "huellaCuenta" in origen && origen.huellaCuenta !== vistaCuenta(cuenta, opciones).huella) throw new Error("Cambió la cuenta o la privacidad. Confirma otra vez.");
      if (despacho && datos && e) {
        comprobarAprobado(d, despacho.aprobada, vistaFecha(despacho.campanaId, datos, e, renderId, cuenta, opciones));
      }
      await liberarPrevia(tx, renderId, d.cuentaId, !!despacho);
      const enGeeper = d.privacidad === "borrador" && !!obtenerRed(cuentas.find((c) => c.id === d.cuentaId)!.red).borradorEnGeeper;
      const pub = await tx.publicacion.create({
        data: {
          ...(enGeeper ? { estado: "borrador" } : {}),
          proyectoId: id,
          negocioId: datos?.brief.negocioId ?? proyecto.negocioId,
          productoNegocio: datos?.conceptos.find((c) => c.id === e?.conceptoId)?.productoNegocio ?? datos?.brief.productoNegocio ?? proyecto.productoNegocio,
          campanaId: despacho?.campanaId,
          entradaId: despacho?.entradaId,
          prevista: despacho?.aprobada.instante ? new Date(despacho.aprobada.instante) : null,
          renderId,
          cuentaId: d.cuentaId,
          titulo: d.titulo,
          descripcion: d.opciones ? d.descripcion : conPie(d.descripcion, opciones.pie),
          privacidad: d.privacidad,
          programada: d.programada ? new Date(d.programada) : null,
          productoDimerso,
        },
      });
      if (despacho && datos && e) {
        e.publicacionId = pub.id;
        await tx.campana.update({ where: { id: despacho.campanaId }, data: { datos } });
      }
      if (enGeeper) {
        await tx.sistema.create({ data: { clave: claveBorrador(pub.id), valor: JSON.stringify(opciones) } });
        out.push(pub);
        continue;
      }
      // Igual que encolar() de la cola, pero dentro de la transacción.
      const trabajo = await tx.trabajo.create({
        data: { ...trabajoDeSubida(id, { publicacionId: pub.id, opciones, ...(d.portada && miniatura ? { miniatura } : {}) }), ...esperaHasta(obtenerRed(cuentas.find((c) => c.id === d.cuentaId)!.red), pub.programada) },
      });
      out.push(await tx.publicacion.update({ where: { id: pub.id }, data: { trabajoId: trabajo.id } }));
    }
    return out;
  }

}
