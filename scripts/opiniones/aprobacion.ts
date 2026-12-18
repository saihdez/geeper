import { createHash } from "node:crypto";
import type { planLocal } from "./plan-local";
import { leerMensaje, type Gh } from "./triaje";

export const buzon = "saihdez/geeper-buzon";
export const publico = "saihdez/geeper";
export const dueno = 106780190;
export const privado = "/repos/" + buzon + "/issues";
export const general = "/repos/" + publico + "/issues";
export type Issue = Parameters<typeof leerMensaje>[0] & { user: { id: number } };
export type Comentario = { id: number; user: { id: number }; body: string; created_at: string; updated_at: string };
type Plan = ReturnType<typeof planLocal>;
export type Trabajo = {
  plan: Plan;
  abierto: boolean;
  aviso?: number;
  avisoBuzon?: number;
  numero?: number;
  sha?: string;
  inicio?: number;
};

export function clave(n: number, p: Plan) {
  return createHash("sha256")
    .update(JSON.stringify([n, p]))
    .digest("hex")
    .slice(0, 16);
}

type Hilo = { comentarios: Comentario[]; aviso: number; texto: string };

// Cada hilo tiene su propio aviso. Nunca se hereda una orden anterior al plan.
// Los ID de comentarios de GitHub permiten desempatar dos órdenes del mismo segundo.
export function aprobado(hilos: Hilo[]) {
  const ultima = ultimaOrden(hilos);
  return !!ultima && ultima.body.trim() === "/aprobar";
}

function ultimaOrden(hilos: Hilo[]) {
  let ultima: Comentario | undefined;
  for (const { comentarios, aviso, texto } of hilos) {
    const propuesta = comentarios.find((c) => c.id === aviso && c.user.id === dueno && c.body === texto);
    if (!propuesta) return false;
    for (const c of comentarios) {
      if (c.id <= aviso || c.user.id !== dueno || c.created_at < propuesta.updated_at || c.updated_at !== c.created_at) continue;
      if (!["/aprobar", "/cancelar"].includes(c.body.trim())) continue;
      if (!ultima || c.created_at > ultima.created_at || (c.created_at === ultima.created_at && c.id > ultima.id)) ultima = c;
    }
  }
  return ultima;
}

export async function paginas<T>(gh: Gh, ruta: string) {
  const lista: T[] = [];
  for (let i = 1; ; i++) {
    const lote = (await gh.pedir("GET", ruta + (ruta.includes("?") ? "&" : "?") + "per_page=100&page=" + i)) as T[];
    lista.push(...lote);
    if (lote.length < 100) return lista;
  }
}

export function avisos(t: Trabajo, marca: string) {
  const p = t.plan;
  const instrucciones =
    "Comenta `/aprobar` en una línea para autorizar este plan, las pruebas y la publicación en el canal de integración. " +
    "Puedes retirar el permiso con `/cancelar` antes del envío del commit. Solo cuenta un comentario nuevo del dueño.";
  const aviso = "### Plan listo para revisar\n\n" + instrucciones + "\n\n" + marca;
  const avisoBuzon =
    (t.abierto
      ? "### [Plan público de Geeper #" +
        t.numero +
        "](https://github.com/" +
        publico +
        "/issues/" +
        t.numero +
        ")\n\n**" +
        p.titulo +
        "**\n\nPuedes aprobar aquí o en el issue público. Basta con hacerlo una vez."
      : "### " + p.titulo + "\n\n" + p.cuerpo) +
    "\n\n" +
    instrucciones +
    "\n\n" +
    marca;
  return { aviso, avisoBuzon };
}

export async function revisar(gh: Gh, origen: number, t: Trabajo) {
  const ruta = privado + "/" + origen;
  const marca = "<!-- geeper:plan=" + clave(origen, t.plan) + " -->";
  const { aviso, avisoBuzon } = avisos(t, marca);
  const original = (await gh.pedir("GET", ruta)) as Issue;
  const etiquetas = leerMensaje(original).etiquetas;
  if (original.state !== "open" || original.pull_request || etiquetas.includes("automatizacion-error")) return null;
  const destino = general + "/" + t.numero;
  let etiquetada = false;
  if (t.numero) {
    const i = (await gh.pedir("GET", destino)) as Issue;
    etiquetada = leerMensaje(i).etiquetas.includes("aprobada");
    const contenido = i.body?.split("\n\n**Lo pidieron ")[0];
    if (i.state !== "open" || i.user.id !== dueno || i.pull_request || i.title !== t.plan.titulo ||
      contenido !== t.plan.cuerpo + "\n\n" + marca) return null;
  }
  const comentarios = (url: string) => paginas<Comentario>(gh, url + "/comments");
  const hilos: Hilo[] = [{ comentarios: await comentarios(ruta), aviso: t.avisoBuzon!, texto: avisoBuzon }];
  if (t.abierto) {
    if (!etiquetas.includes("publico:" + t.numero)) return null;
    hilos.push({ comentarios: await comentarios(destino), aviso: t.aviso!, texto: aviso });
  }
  const ultima = ultimaOrden(hilos);
  if (ultima === false) return null;
  const revision = createHash("sha256").update(JSON.stringify([marca, t.numero, t.aviso, t.avisoBuzon,
    hilos.map(h => h.comentarios.find(c => c.id === h.aviso)?.updated_at), ultima?.id])).digest("hex");
  return { revision, etiquetada, aprobada: ultima?.body.trim() === "/aprobar" };
}
