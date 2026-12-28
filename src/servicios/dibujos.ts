/**
 * «Ver los dibujos antes de crear el video» (paso «escenas.dibujar»): después de importar, cada escena queda con su
 * imagen y el video espera. Animar es lo que más tarda, así que se aprueba o se cambia antes. Lo que falta de la
 * cadena se guarda en `generacion.json` y sigue cuando la persona dice que sí.
 */
import { guardarProyecto } from "@/lib/almacen";
import { encolar, TIPOS, type TipoTrabajo } from "@/lib/cola";
import { db } from "@/lib/db";
import type { Proyecto } from "@/lib/esquema";
import { escenasEnLinea } from "@/lib/linea";
import { versionDeProyecto } from "@/lib/render";
import { anotarGeneracion, leerGeneracion } from "./animar-escenas";
import type { ContextoPlano } from "./plano";
import { repintarEscenas } from "./repintar";

/** Dibuja lo que haga falta (con el modelo elegido o con los elementos). `espera`: hay que preguntarle a la persona. */
export async function dibujarEscenas(ctx: ContextoPlano, proyectoId: string, slug: string, cadena: string[]): Promise<{ hechas: number[]; espera: boolean }> {
  const g = await leerGeneracion(slug);
  if (!g) return { hechas: [], espera: false };
  const hechas = !g.dibujado && (g.imagenes || g.elementos?.length) ? await repintarEscenas(ctx, proyectoId, g.imagenes ?? null, g.elementos) : [];
  const espera = !!g.revisar && cadena.length > 0;
  await anotarGeneracion(slug, { dibujado: true, ...(espera ? { pendiente: cadena } : {}) });
  if (espera) ctx.log("Los dibujos están listos: el video sigue cuando los apruebes.");
  return { hechas, espera };
}

/**
 * Los dibujos que cambió la persona cuentan como «la imagen de la escena», igual que los de la fábrica: sin esta marca
 * (fabrica.ts), los pasos que animan la saltarían. Un SVG no: es un gráfico, no una foto que animar. Función pura.
 */
export function conDibujosAprobados(p: Proyecto): Proyecto {
  const assets = { ...p.assets };
  for (const e of escenasEnLinea(p)) {
    const a = assets[e.visual.asset];
    if (a?.tipo === "imagen" && a.source !== "mpt" && !a.regenerar.repintada && !/\.svg$/i.test(a.ruta)) assets[a.id] = { ...a, regenerar: { ...a.regenerar, repintada: true } };
  }
  return { ...p, assets };
}

const esTipo = (t: string): t is TipoTrabajo => t in TIPOS;
export const esperaDibujos = async (slug: string) => !!(await leerGeneracion(slug))?.pendiente?.length;

let turno: Promise<unknown> = Promise.resolve();
/** El sí de la persona: guarda lo aprobado y pone en la fila lo que faltaba, una sola vez aunque se pulse dos. */
export function seguirConDibujos(proyectoId: string): Promise<{ trabajo: string }> {
  const r = turno.then(async () => {
    const { slug } = await db.proyecto.findUniqueOrThrow({ where: { id: proyectoId }, select: { slug: true } });
    const [tipo, ...cadena] = (await leerGeneracion(slug))?.pendiente ?? [];
    if (!tipo || !esTipo(tipo) || !cadena.every(esTipo)) throw new Error("Este video ya siguió su camino.");
    if (await db.trabajo.count({ where: { proyectoId, estado: { in: ["pendiente", "corriendo", "pausado"] } } })) throw new Error("Espera a que termine el dibujo que se está haciendo.");
    const { p } = await versionDeProyecto(proyectoId);
    const aprobado = conDibujosAprobados(p);
    if (JSON.stringify(aprobado.assets) !== JSON.stringify(p.assets)) await guardarProyecto(proyectoId, aprobado, "Dibujos aprobados");
    const t = await encolar(proyectoId, tipo, { cadena });
    await anotarGeneracion(slug, { pendiente: undefined });
    return { trabajo: t.id };
  });
  turno = r.catch(() => {});
  return r;
}
