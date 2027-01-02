/** El calendario guarda la decisión de la persona. Editar una campaña nunca concede permiso. */
import type { Prisma } from "@/generated/prisma/client";
import { jsonEstable, sha256Texto } from "@/lib/archivos";
import { ubicacion } from "@/lib/anuncios/catalogo";
import { DatosCampana, esTareaInterna, type EntradaCalendario } from "@/lib/anuncios/esquema";
import { revisar, type InfoProyecto } from "@/lib/anuncios/revision";
import { reglasDeCampana } from "../anuncios/reglas";
import { leerMarketing } from "@/lib/marketing/disco";
import { leerNegocios } from "@/lib/perfil-disco";
import { infoProyectos } from "../anuncios/info-proyectos";
import { obtenerRed } from "../redes/index";
import { privacidadEfectiva, type OpcionesPublicar } from "../redes/opciones";

export const momento = (e: Pick<EntradaCalendario, "fecha" | "hora">) => new Date(`${e.fecha}T${e.hora}:00`);

export function huellaFecha(d: DatosCampana, e: EntradaCalendario) {
  const concepto = d.conceptos.find((c) => c.id === e.conceptoId);
  return sha256Texto(jsonEstable({ brief: d.brief, concepto, id: e.id, fecha: e.fecha, hora: e.hora, nota: e.nota,
    ubicacion: e.ubicacion, interna: esTareaInterna(e) }));
}

type Cuenta = { id: string; red: string; usuario: string; externoId?: string; alias: string | null };

export function vistaCuenta(c: Cuenta, opciones: OpcionesPublicar) {
  const privacidad = privacidadEfectiva(opciones, obtenerRed(c.red).privacidades);
  const huella = sha256Texto(jsonEstable({ id: c.id, red: c.red, externo: c.externoId, usuario: c.usuario, alias: c.alias, privacidad, opciones }));
  return { privacidad, huella, pie: opciones.pie };
}

export function vistaFecha(campanaId: string, d: DatosCampana, e: EntradaCalendario, renderId: string, c: Cuenta, opciones: OpcionesPublicar) {
  const { privacidad, huella, pie } = vistaCuenta(c, opciones);
  const instante = momento(e).toISOString();
  const sello = sha256Texto(jsonEstable({ campanaId, fecha: huellaFecha(d, e), instante, renderId, huella }));
  return { sello, privacidad, instante, pie };
}

export function negocioHabilitado(id: string | null, cuentaId: string) {
  if (!id) return true;
  if (!leerNegocios().negocios.some((n) => n.id === id)) return false;
  const m = leerMarketing(id);
  return m.piloto.activo && m.cuentas.includes(cuentaId);
}

export function conservarDecisiones(actual: DatosCampana, proxima: DatosCampana) {
  const anteriores = new Map(actual.calendario.map((e) => [e.id, e]));
  const ids = new Set(proxima.calendario.map((e) => e.id));
  if (ids.size !== proxima.calendario.length) throw new Error("Hay fechas con el mismo identificador.");
  for (const e of actual.calendario) {
    if (e.publicacionId && !ids.has(e.id)) throw new Error("Una fecha con publicación conserva su historial. Recarga el calendario.");
  }
  for (const e of proxima.calendario) {
    const previa = anteriores.get(e.id);
    const igual = previa && huellaFecha(actual, previa) === huellaFecha(proxima, e);
    if (previa?.publicacionId) {
      // Los pedidos enviados son históricos. Cambiar el brief no puede borrar el vínculo ni impedir editar lo que queda.
      Object.assign(e, previa);
      continue;
    }
    e.publicacionId = null;
    e.aprobada = igual ? previa.aprobada : null;
    e.error = igual ? previa.error : "";
    if (previa) e.hecho = previa.hecho;
  }
}

/** Aplica los controles automáticos a la entrega exacta. La política y la revisión visual siguen siendo manuales. */
export async function revisarAnuncio(tx: Prisma.TransactionClient, d: DatosCampana, proyectoId: string, renderId: string, entrada?: EntradaCalendario) {
  const info = await infoProyectos([proyectoId], tx, renderId);
  const error = impedimentoAnuncio(d, proyectoId, info, entrada);
  if (error) throw new Error(error);
}

/** La misma decisión alimenta la tarjeta, la aprobación y la cola. */
export function impedimentoAnuncio(d: DatosCampana, proyectoId: string, info: Record<string, InfoProyecto>, entrada?: EntradaCalendario) {
  const conceptos = d.conceptos.filter((c) => c.proyectoId === proyectoId && (!entrada || entrada.conceptoId === c.id));
  if (!conceptos.length) return "Cambió el video de la campaña.";
  for (const rev of revisar({ ...d, conceptos }, info, { reglas: reglasDeCampana(d.brief) }).conceptos) {
    // Lo que el perfil del negocio prohíbe y los precios sin comparar también frenan la publicación.
    const controles = [...rev.video, ...rev.copy.filter((x) => x.id === "pruebas" || x.id === "nunca" || x.id === "precios")];
    if (entrada) {
      const u = rev.ubicaciones.find((x) => x.ubicacion.id === entrada.ubicacion);
      if (!u || !ubicacion(entrada.ubicacion)) return "Revisa la ubicación de este anuncio.";
      controles.push(...u.chequeos.filter((x) => x.id === "formato" || x.id === "banda"));
    }
    const malo = controles.find((x) => x.estado === "fail" || (["qc", "licencias", "precios"].includes(x.id) && x.estado !== "pass"));
    if (malo) return `${malo.nombre}. ${malo.evidencia} ${malo.accion ?? ""}`.trim();
  }
  return null;
}

export interface Despacho {
  campanaId: string;
  entradaId: string;
  aprobada: NonNullable<EntradaCalendario["aprobada"]>;
}

/** Sin fecha aprobada de por medio, el video tiene que pasar los controles de todas las campañas que lo usan. */
async function validarEnCampanas(tx: Prisma.TransactionClient, proyectoId: string, renderId: string, cuentaId: string) {
  const activas = await tx.campana.findMany({ where: { estado: { not: "archivada" } }, select: { datos: true, id: true } });
  for (const f of activas) {
    const d = DatosCampana.safeParse(f.datos).data;
    if (!d?.conceptos.some((c) => c.proyectoId === proyectoId)) continue;
    await revisarAnuncio(tx, d, proyectoId, renderId);
    if (d.brief.negocioId && !leerMarketing(d.brief.negocioId).cuentas.includes(cuentaId)) throw new Error("Elige una cuenta del negocio de la campaña.");
  }
}

/** Se invoca dentro de la transacción de publicación y antes de iniciar una subida. */
export async function validarPublicacion(tx: Prisma.TransactionClient, proyectoId: string, renderId: string, cuentaId: string, despacho?: Despacho, versionConfirmada = false) {
  const proyecto = await tx.proyecto.findUniqueOrThrow({ where: { id: proyectoId } });
  const render = await tx.render.findUniqueOrThrow({ where: { id: renderId } });
  if (render.estado !== "aprobado") throw new Error("Sólo se publica un render aprobado por el QC");
  if (proyecto.estado === "papelera" || render.proyectoId !== proyectoId || (!versionConfirmada && render.versionNumero !== proyecto.versionActual)) {
    throw new Error("Cambió la versión del video. Revisa y confirma la entrega actual.");
  }
  const cuenta = await tx.cuenta.findUniqueOrThrow({ where: { id: cuentaId } });
  if (cuenta.estado !== "conectada") throw new Error("Vuelve a conectar la cuenta.");
  if (!despacho) {
    await validarEnCampanas(tx, proyectoId, renderId, cuentaId);
    return { proyecto, cuenta };
  }
  const { campanaId, entradaId, aprobada } = despacho;
  const fila = await tx.campana.findUniqueOrThrow({ where: { id: campanaId } });
  const datos = DatosCampana.parse(fila.datos);
  const e = datos.calendario.find((x) => x.id === entradaId);
  if (fila.estado === "archivada" || !e || esTareaInterna(e) || e.error || e.publicacionId || !e.aprobada || !aprobada.sello ||
      jsonEstable(e.aprobada) !== jsonEstable(aprobada) || aprobada.renderId !== renderId || aprobada.cuentaId !== cuentaId || ubicacion(e.ubicacion)?.red !== cuenta.red) {
    throw new Error("La autorización ya no está vigente. Vuelve a revisar la fecha.");
  }
  if (!negocioHabilitado(datos.brief.negocioId, cuentaId) || (proyecto.negocioId && proyecto.negocioId !== datos.brief.negocioId)) {
    throw new Error("Revisa el negocio, el piloto y sus cuentas.");
  }
  await revisarAnuncio(tx, datos, proyectoId, renderId, e);
  return { proyecto, cuenta, datos, e };
}

export async function verificarAntesDeSubir(tx: Prisma.TransactionClient, pub: {
  id: string; proyectoId: string; renderId: string; cuentaId: string; negocioId: string | null;
  campanaId: string | null; entradaId: string | null; programada?: Date | null;
}) {
  if (!pub.entradaId || !pub.campanaId) {
    // Lo programado sale tal como la persona lo confirmó, aunque después haya seguido editando el video.
    await validarPublicacion(tx, pub.proyectoId, pub.renderId, pub.cuentaId, undefined, !!pub.programada);
    return;
  }
  const fila = await tx.campana.findUniqueOrThrow({ where: { id: pub.campanaId } });
  const d = DatosCampana.parse(fila.datos);
  const e = d.calendario.find((x) => x.id === pub.entradaId);
  if (fila.estado === "archivada" || !e?.aprobada?.sello || e.publicacionId !== pub.id ||
    d.brief.negocioId !== pub.negocioId || !negocioHabilitado(pub.negocioId, pub.cuentaId)) {
    throw new Error("La campaña, el negocio o la autorización ya no están activos.");
  }
  const { opcionesDeCuentas } = await import("../redes/opciones-cuenta");
  const opciones = (await opcionesDeCuentas([pub.cuentaId], tx)).get(pub.cuentaId)!;
  const cuenta = await tx.cuenta.findUniqueOrThrow({ where: { id: pub.cuentaId } });
  const vista = vistaFecha(pub.campanaId, d, e, pub.renderId, cuenta, opciones);
  if (vista.sello !== e.aprobada.sello || cuenta.estado !== "conectada") throw new Error("La cuenta o sus opciones cambiaron. Revisa el envío.");
  await revisarAnuncio(tx, d, pub.proyectoId, pub.renderId, e);
}
