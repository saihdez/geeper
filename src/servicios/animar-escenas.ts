/**
 * Paso «escenas.animar» de un video nuevo con estilo «Equilibrado» o «Máxima calidad»
 * (estilos-generacion.ts): después de importar lo de MPT (y de que el avatar entre en sus escenas), cada
 * escena que sigue siendo la imagen de MPT pasa a un plano de video con plano.ts, con el prompt del estilo.
 * Las que ya rehízo el avatar no se tocan. Con un estilo que no anima («Rápido»), cada foto pasa por la
 * cámara 3D (camara3d.ts) en vez del zoom plano; y si Wan falla en una escena, esa escena usa la cámara 3D
 * (decisión del dueño, 2026-11-25). Una escena que falla igual queda como estaba (se reintenta desde el
 * editor) y no tumba el video.
 *
 * Con «segunda pasada» en el setup, cada toma que hizo la cámara 3D se rehace después con Wan 2.2 I2V 14B
 * siguiendo su movimiento (rehacer.ts, tipo «realista»). Si esa pasada falla, la escena se queda con su
 * toma 3D: nunca deja el video peor de lo que estaba.
 *
 * Si en «Nuevo» se eligió otro modelo de imagen (modelos-imagen.ts), antes de todo se vuelven a dibujar
 * las escenas de MPT con él (repintar.ts).
 *
 * El estilo elegido en «Nuevo» se guarda en la carpeta del proyecto (`generacion.json`), porque la cadena
 * de trabajos sólo lleva los pasos que faltan.
 */
import { escribirAtomico } from "@/lib/archivos";
import { esDeLaFabrica } from "@/lib/fabrica";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { guardarProyecto } from "@/lib/almacen";
import { EstiloGeneracion, ESTILOS_GENERACION } from "@/lib/estilos-generacion";
import type { Proyecto } from "@/lib/esquema";
import { escenasEnLinea } from "@/lib/linea";
import { faltaCamara3d, generarCamara3dEscena } from "./camara3d";
import { dirigir3d } from "./director3d";
import { escenaParaMejorar, escenaParaMejorarViendo, generarPlanoEscena, planearPlano, type ContextoPlano } from "./plano";
import { mejorarPromptsVideo } from "./prompt-video";
import { esModeloImagen } from "@/lib/modelos-imagen";
import { GrupoZ } from "./elementos";
import { repintarEscenas } from "./repintar";
import { esToma3d, FUERZAS_REALISTA, rehacerEscena } from "./rehacer";
import { versionDeProyecto } from "@/lib/render";
import { dirProyecto } from "@/lib/rutas";
import { animarDe, conSegundaPasada, estiloVideoDe, promptSetup, SetupVideo, type SegundaPasada } from "@/lib/setup-video";
import { Wan2gpColgado } from "@/lib/wan2gp";

/** Lo que se eligió en «Nuevo»: el preset y, si se personalizó, su setup. */
const Generacion = z.object({
  estilo: EstiloGeneracion,
  setup: SetupVideo.optional(),
  /** El modelo de imagen elegido al crear (id de modelos-imagen.ts); sin él, las imágenes de MPT. */
  imagenes: z.string().refine(esModeloImagen).optional(),
  /** Los que salen en todas las escenas; sus fotos están en `build/elementos/` (elementos.ts). */
  elementos: z.array(GrupoZ).optional(),
  /** Parar cuando estén los dibujos, para que la persona los apruebe (dibujos.ts). */
  revisar: z.boolean().optional(),
  /** Ya se dibujaron en «escenas.dibujar»: animar no los repite. */
  dibujado: z.boolean().optional(),
  /** Los pasos que esperan el sí de la persona. */
  pendiente: z.array(z.string()).optional(),
});
export type Generacion = z.infer<typeof Generacion>;
const rutaGeneracion = (slug: string) => path.join(dirProyecto(slug), "generacion.json");

export async function guardarEstiloGeneracion(slug: string, estilo: EstiloGeneracion, setup?: SetupVideo, imagenes?: string | null, mas: Pick<Generacion, "elementos" | "revisar"> = {}) {
  await fs.mkdir(dirProyecto(slug), { recursive: true });
  await escribirAtomico(rutaGeneracion(slug), JSON.stringify(Generacion.parse({ estilo, setup, imagenes: imagenes ?? undefined, ...mas }), null, 2));
}

export const leerGeneracion = (slug: string): Promise<Generacion | null> => fs.readFile(rutaGeneracion(slug), "utf8").then((t) => Generacion.parse(JSON.parse(t)), () => null);

/** Cambia una parte de lo guardado, sin tocar el resto. */
export async function anotarGeneracion(slug: string, cambio: Partial<Generacion>): Promise<void> {
  const g = await leerGeneracion(slug);
  if (g) await escribirAtomico(rutaGeneracion(slug), JSON.stringify(Generacion.parse({ ...g, ...cambio }), null, 2));
}

/** El setup guardado; los proyectos de antes (sólo el preset) usan el setup de su preset. */
export async function leerEstiloGeneracion(slug: string): Promise<{ estilo: EstiloGeneracion; setup: SetupVideo; personalizado: boolean; imagenes: string | null } | null> {
  const g = await leerGeneracion(slug);
  if (!g) return null;
  return { estilo: g.estilo, setup: g.setup ?? ESTILOS_GENERACION[g.estilo].setup, personalizado: !!g.setup, imagenes: g.dibujado ? null : g.imagenes ?? null };
}

/** Escenas que siguen con la imagen de MPT (las que el avatar ya rehízo, no). Función pura. */
export function escenasParaAnimar(p: Proyecto): { escena: string; numero: number }[] {
  return escenasEnLinea(p)
    .filter((e) => esDeLaFabrica(p.assets[e.visual.asset]))
    .map((e) => ({ escena: e.escena.id, numero: e.indice + 1 }));
}

/** El proyecto con el acabado (grano, viñeta) del setup, sin duplicar ni borrar otros efectos. Función pura. */
export function conEstiloVideo(p: Proyecto, estilo: EstiloGeneracion | SetupVideo): Proyecto | null {
  const e = estiloVideoDe(typeof estilo === "string" ? ESTILOS_GENERACION[estilo].setup : estilo);
  if (!e?.efectos?.length) return null;
  const previos = (p.estilo?.efectos ?? []).filter((x) => !e.efectos!.some((y) => y.tipo === x.tipo));
  return { ...p, estilo: { ...p.estilo, efectos: [...previos, ...e.efectos] } };
}

export interface AvanceEscenas {
  numero: number;
  indice: number;
  total: number;
  /** Qué se le está haciendo a la escena (si falta: animarla). */
  paso?: "segunda-pasada" | "imagenes";
}

/** Las descripciones en inglés de las escenas, mejoradas por la IA en un solo pedido (prompt-video.ts). */
async function describirEscenas(ctx: ContextoPlano, p: Proyecto, lista: { escena: string }[], modelo: string, camara?: Parameters<typeof escenaParaMejorar>[2]): Promise<Map<string, string>> {
  const mejoradas = new Map<string, string>();
  try {
    const planes = lista.map((x) => planearPlano(p, x.escena, { modelo }));
    const vistas = await Promise.all(planes.map((plan) => escenaParaMejorarViendo(ctx, p, plan, camara)));
    const r = await mejorarPromptsVideo(vistas, ctx);
    for (const [i, x] of lista.entries()) mejoradas.set(x.escena, r[i]?.mejorado ? r[i].prompt : planes[i]!.promptBase);
  } catch (e) {
    if (ctx.signal?.aborted) throw e;
    // Una escena sin descripción se resuelve más abajo, en su turno.
  }
  return mejoradas;
}

/**
 * La segunda pasada: cada toma de la cámara 3D de `lista` se rehace con Wan 2.2 I2V 14B siguiendo su
 * movimiento. Las que no son de la cámara 3D (títulos, gráficos, el personaje que habla) o duran de más se
 * quedan como están. Devuelve las que quedaron rehechas.
 */
export async function segundaPasadaDelVideo(
  ctx: ContextoPlano, proyectoId: string, setup: SetupVideo, pasada: Exclude<SegundaPasada, "no">,
  lista: { escena: string; numero: number }[], descripciones: Map<string, string>, alEmpezar: (a: AvanceEscenas) => void | Promise<void>,
): Promise<number[]> {
  let { p } = await versionDeProyecto(proyectoId);
  const tomas = lista.filter((x) => {
    const e = escenasEnLinea(p).find((y) => y.escena.id === x.escena);
    return !!e && esToma3d(p.assets[e.visual.asset]);
  });
  if (!tomas.length) {
    ctx.log("Segunda pasada: no hay tomas de la cámara 3D que rehacer.");
    return [];
  }
  ctx.log(`Segunda pasada ${FUERZAS_REALISTA[pasada].nombre.toLowerCase()} (Wan 2.2 I2V 14B) en las escenas ${tomas.map((x) => x.numero).join(", ")}.`);
  const hechas: number[] = [];
  for (const [i, x] of tomas.entries()) {
    await alEmpezar({ numero: x.numero, indice: i, total: tomas.length, paso: "segunda-pasada" });
    try {
      const { prompt, negativo } = promptSetup(setup, descripciones.get(x.escena) ?? "");
      await rehacerEscena(ctx, proyectoId, p, x.escena, { tipo: "realista", fuerza: pasada, descripcion: prompt.slice(0, 1200) || undefined, negativo: negativo?.slice(0, 1200) });
      hechas.push(x.numero);
      ({ p } = await versionDeProyecto(proyectoId));
    } catch (e) {
      if (ctx.signal?.aborted || e instanceof Wan2gpColgado) throw e;
      ctx.log(`Escena ${x.numero}: no salió la segunda pasada (${e instanceof Error ? e.message.split("\n")[0] : e}); se queda con su toma 3D.`);
    }
  }
  return hechas;
}

/** Anima las escenas del video con el setup guardado y le suma su acabado. Devuelve las que quedaron animadas. */
export async function animarEscenasDelVideo(ctx: ContextoPlano, proyectoId: string, slug: string, alEmpezar: (a: AvanceEscenas) => void | Promise<void>): Promise<{ estilo: EstiloGeneracion | null; hechas: number[] }> {
  const g = await leerEstiloGeneracion(slug);
  if (!g) return { estilo: null, hechas: [] };
  if (g.imagenes) {
    const antes = escenasParaAnimar((await versionDeProyecto(proyectoId)).p);
    if (antes.length) {
      await alEmpezar({ numero: antes[0]!.numero, indice: 0, total: antes.length, paso: "imagenes" });
      await repintarEscenas(ctx, proyectoId, g.imagenes);
    }
  }
  // «Todo en 3D»: el director arma cada escena en Blender (director3d.ts).
  if (g.estilo === "3d") {
    if (await faltaCamara3d()) {
      ctx.log("Sin Blender no se puede hacer «Todo en 3D»: las escenas quedan con sus imágenes (instálalo en Sistema).");
      return { estilo: g.estilo, hechas: [] };
    }
    const pasada3d = conSegundaPasada(g.setup, true);
    // Las descripciones se piden antes de que Blender cambie las imágenes por sus tomas.
    const { p: antes } = await versionDeProyecto(proyectoId);
    const lista3d = escenasParaAnimar(antes);
    const descripciones = pasada3d === "no" ? new Map<string, string>() : await describirEscenas(ctx, antes, lista3d, "i2v");
    const hechas3d = await dirigir3d(ctx, proyectoId, slug, alEmpezar);
    if (pasada3d !== "no") await segundaPasadaDelVideo(ctx, proyectoId, { ...g.setup, realista: true }, pasada3d, lista3d, descripciones, alEmpezar);
    return { estilo: g.estilo, hechas: hechas3d };
  }
  const nombre = g.personalizado ? `${ESTILOS_GENERACION[g.estilo].nombre}, personalizado` : ESTILOS_GENERACION[g.estilo].nombre;
  let { p } = await versionDeProyecto(proyectoId);
  const conAcabado = conEstiloVideo(p, g.setup);
  if (conAcabado) {
    await guardarProyecto(proyectoId, conAcabado, `Setup «${nombre}»: acabado del video`);
    ({ p } = await versionDeProyecto(proyectoId));
  }
  const animar = animarDe(g.setup);
  const lista = escenasParaAnimar(p);
  const hechas: number[] = [];
  // Sin Blender no hay cámara 3D: las escenas quedan con el zoom de siempre (y Wan, si el estilo anima).
  const conCamara3d = !(await faltaCamara3d());
  const camara3d = async (x: { escena: string; numero: number }, motivo: string) => {
    if (!conCamara3d) return false;
    try {
      await generarCamara3dEscena({ ...ctx, avanzar: undefined }, proyectoId, p, x.escena, { nota: `Escena ${x.numero} con cámara 3D (${motivo})` });
      ({ p } = await versionDeProyecto(proyectoId));
      return true;
    } catch (e) {
      if (ctx.signal?.aborted) throw e;
      ctx.log(`Escena ${x.numero}: tampoco salió la cámara 3D (${e instanceof Error ? e.message.split("\n")[0] : e}).`);
      return false;
    }
  };
  if (!animar) {
    if (!conCamara3d) ctx.log("Sin Blender: las escenas quedan con el zoom de siempre (instálalo en Sistema para la cámara 3D).");
    const pasada = conCamara3d ? conSegundaPasada(g.setup) : "no";
    const descripciones = pasada === "no" ? new Map<string, string>() : await describirEscenas(ctx, p, lista, "i2v", g.setup.camara as Parameters<typeof escenaParaMejorar>[2]);
    for (const [i, x] of lista.entries()) {
      await alEmpezar({ numero: x.numero, indice: i, total: lista.length });
      if (await camara3d(x, `«${nombre}»`)) hechas.push(x.numero);
    }
    if (pasada !== "no") await segundaPasadaDelVideo(ctx, proyectoId, g.setup, pasada, lista, descripciones, alEmpezar);
    return { estilo: g.estilo, hechas };
  }
  // Las descripciones de todas las escenas se mejoran en un solo pedido, antes de que el modelo de video
  // tome la tarjeta (una por una habría que cargar y soltar la IA de texto entre escena y escena).
  const mejoradas = await describirEscenas(ctx, p, lista, animar.modelo, animar.camara);
  for (const [i, x] of lista.entries()) {
    await alEmpezar({ numero: x.numero, indice: i, total: lista.length });
    try {
      const base = mejoradas.get(x.escena) ?? planearPlano(p, x.escena, { modelo: animar.modelo }).promptBase;
      const { prompt, negativo } = promptSetup(g.setup, base);
      await generarPlanoEscena(ctx, proyectoId, p, x.escena, {
        modelo: animar.modelo, prompt, negativo, camara: animar.camara, extra: animar.extra, nota: `Escena ${x.numero} animada («${nombre}»)`,
      });
      hechas.push(x.numero);
      ({ p } = await versionDeProyecto(proyectoId));
    } catch (e) {
      if (ctx.signal?.aborted || e instanceof Wan2gpColgado) throw e;
      ctx.log(`Escena ${x.numero}: no se pudo animar (${e instanceof Error ? e.message.split("\n")[0] : e}); pruebo con la cámara 3D.`);
      if (await camara3d(x, "plan B: Wan no pudo")) hechas.push(x.numero);
    }
  }
  return { estilo: g.estilo, hechas };
}
