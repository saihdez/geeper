/**
 * Las rutas de «Publicar» del servicio de ShadyAI (servidor.ts): ver qué falta publicar de cada repo, publicarlo
 * y revisar o revertir lo que quedó pendiente. El servidor le pasa sus repos, sus cambios y cómo guardarlos.
 */
import { z } from "zod";
import { NombreRepo } from "../../src/servicios/shady/texto";
import { actualizarMapaTrasIntegrar } from "./mapas";
import { publicar, publicaciones, publicarLote, revisarPendientes, revertirPendientes, type Cambio } from "./publicar";

type Respuesta = [number, unknown];

export interface DatosPublicar<T extends Cambio> {
  repos: () => Promise<Record<string, string>>;
  cambios: () => T[];
  guardar: (c: T) => void;
  /** El error de un pedido mal hecho (la persona ve su mensaje). */
  error: (mensaje: string) => Error;
}

const mensaje = (e: unknown, otro: string) => (e instanceof Error ? e.message : otro);

/** Cambios de un repo que quedaron sin publicar: revisarlos (GET) o revertirlos (POST). */
async function atenderPendientes<T extends Cambio>(url: URL, metodo: string, cuerpo: () => Promise<unknown>, d: DatosPublicar<T>): Promise<Respuesta> {
  const repo = NombreRepo.parse(url.searchParams.get("repo"));
  const activos = await d.repos();
  if (!Object.hasOwn(activos, repo)) throw d.error("No conozco ese repo.");
  const raiz = activos[repo]!;
  try {
    if (metodo === "GET") return [200, await revisarPendientes(raiz, repo, d.cambios())];
    const { revision } = z.object({ accion: z.literal("revertir"), revision: z.string().regex(/^[a-f0-9]{64}$/) }).parse(await cuerpo());
    await revertirPendientes(raiz, repo, d.cambios(), revision, d.guardar);
    actualizarMapaTrasIntegrar(repo, raiz);
    return [200, { ok: true }];
  } catch (e) {
    return [409, { error: mensaje(e, "No pude comprobar los cambios pendientes.") }];
  }
}

/** Qué se puede publicar de cada repo (o de uno, con `?repo=`). */
async function verPublicaciones<T extends Cambio>(url: URL, d: DatosPublicar<T>): Promise<Respuesta> {
  try {
    const activos = await d.repos();
    const repo = url.searchParams.get("repo");
    if (repo !== null && !Object.hasOwn(activos, repo)) throw d.error("No conozco ese repo.");
    const destinos = repo === null ? activos : { [repo]: activos[repo]! };
    return [200, await publicaciones(destinos, d.cambios(), url.searchParams.get("revisar") === "1")];
  } catch (e) {
    return [409, { error: mensaje(e, "No pude comprobar los repositorios.") }];
  }
}

/** Publicar uno o varios commits ya revisados. */
async function publicarCambios<T extends Cambio>(cuerpo: () => Promise<unknown>, d: DatosPublicar<T>): Promise<Respuesta> {
  const hash = z.string().regex(/^[a-f0-9]{40,64}$/);
  const plan = z.object({ repo: NombreRepo, commit: hash, inicio: hash, destino: z.string(), base: z.string(), rama: z.string() });
  const pedido = z.union([z.object({ lote: z.array(plan).min(1) }), plan]).parse(await cuerpo());
  const activos = await d.repos();
  try {
    if ("lote" in pedido) return [200, await publicarLote(activos, d.cambios(), pedido.lote, d.guardar)];
    if (!Object.hasOwn(activos, pedido.repo)) throw d.error("No conozco ese repo.");
    return [200, await publicar(activos[pedido.repo]!, d.cambios(), pedido, d.guardar)];
  } catch (e) {
    return [409, { error: mensaje(e, "No pude publicar los cambios.") }];
  }
}

/** /repos/pendientes y /repos/publicar; null si el pedido es de otra ruta. */
export async function atenderPublicacion<T extends Cambio>(url: URL, metodo: string, cuerpo: () => Promise<unknown>, d: DatosPublicar<T>): Promise<Respuesta | null> {
  const ruta = url.pathname;
  if (ruta === "/repos/pendientes" && (metodo === "GET" || metodo === "POST")) return atenderPendientes(url, metodo, cuerpo, d);
  if (ruta === "/repos/publicar" && metodo === "GET") return verPublicaciones(url, d);
  if (ruta === "/repos/publicar" && metodo === "POST") return publicarCambios(cuerpo, d);
  return null;
}
