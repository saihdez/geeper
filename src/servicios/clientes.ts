/**
 * Busca «Clientes posibles» en OpenStreetMap, mira la portada de los que tienen web y guarda la lista de cada marca en
 * `<datos>/clientes/<negocio>.json`. Gratis, sin cuenta, sin IA y sin tarjeta. No envía nada a nadie.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { traer } from "@/lib/anuncios/marca";
import { escribirAtomico } from "@/lib/archivos";
import { CambioCliente, ClientePosible, deMapa, motivosDeWeb, ordenar, PedidoBusqueda, preguntaMapa, sumar, type ElementoMapa, type Lugar } from "@/lib/clientes";
import { leerMarketing } from "@/lib/marketing/disco";
import { negocioActivo } from "@/lib/negocios";
import { leerNegocios } from "@/lib/perfil-disco";
import { dirDatos } from "@/lib/rutas";

/** Los dos servicios piden un nombre de programa; no va ningún dato de la persona. */
const CABECERAS = { "user-agent": "buscador-de-negocios/1.0", accept: "application/json" };
const MAPAS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const MAX_NUEVOS = 60;
const A_LA_VEZ = 6;

const Lista = z.array(ClientePosible);
const actual = () => negocioActivo(leerNegocios());
const archivo = () => {
  const id = actual()?.id ?? "sin-marca";
  if (!/^[\w-]{1,60}$/.test(id)) throw new Error("Esa marca no existe.");
  return path.join(dirDatos(), "clientes", `${id}.json`);
};

async function leer(ruta: string): Promise<ClientePosible[]> {
  const crudo = await fs.readFile(ruta, "utf8").catch((e: NodeJS.ErrnoException) => { if (e.code === "ENOENT") return "[]"; throw e; });
  return Lista.parse(JSON.parse(crudo));
}

async function guardar(ruta: string, lista: ClientePosible[]): Promise<void> {
  await fs.mkdir(path.dirname(ruta), { recursive: true });
  await escribirAtomico(ruta, JSON.stringify(lista, null, 1));
}

/** Leer, cambiar y escribir van en fila: dos toques seguidos no se pisan. */
let turno: Promise<unknown> = Promise.resolve();
function cambiar<T>(ruta: string, hacer: (l: ClientePosible[]) => { lista: ClientePosible[]; sale: T }): Promise<T> {
  const mio = turno.then(async () => { const r = hacer(await leer(ruta)); await guardar(ruta, r.lista); return r.sale; });
  turno = mio.catch(() => undefined);
  return mio;
}

/** Los de la marca en uso, y lo que se dice de ella en el mensaje. */
export async function listarClientes(): Promise<{ clientes: ClientePosible[]; yo: { nombre: string; ofrece: string; ciudad: string } }> {
  const n = actual();
  const producto = n && leerMarketing(n.id).catalogo.find((p) => p.activo && p.que);
  return { clientes: ordenar(await leer(archivo())), yo: { nombre: n?.nombre ?? "", ofrece: producto?.que ?? "", ciudad: n?.ciudad ?? "" } };
}

async function ubicar(zona: string): Promise<Lugar> {
  const u = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: zona, format: "jsonv2", limit: "1", addressdetails: "1", "accept-language": "es" })}`;
  const r = await fetch(u, { headers: CABECERAS, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!r?.ok) throw new Error("El mapa no responde ahora. Prueba otra vez en un momento.");
  const [l] = z.array(z.object({ lat: z.coerce.number(), lon: z.coerce.number(), boundingbox: z.array(z.coerce.number()).length(4), address: z.object({ country_code: z.string() }).partial().optional() })).parse(await r.json());
  if (!l) throw new Error("No encontré ese lugar. Escríbelo con la ciudad y el país: «Heredia, Costa Rica».");
  const [sur, norte] = l.boundingbox as [number, number];
  // Media altura del lugar en metros, entre un barrio y una ciudad.
  return { lat: l.lat, lon: l.lon, radio: Math.min(8000, Math.max(1500, ((norte - sur) / 2) * 111_000)), pais: l.address?.country_code ?? "" };
}

async function delMapa(pregunta: string): Promise<ElementoMapa[]> {
  for (const mapa of MAPAS) {
    try {
      const r = await fetch(mapa, { method: "POST", headers: CABECERAS, body: new URLSearchParams({ data: pregunta }), signal: AbortSignal.timeout(35_000) });
      if (r.ok) return ((await r.json()) as { elements?: ElementoMapa[] }).elements ?? [];
    } catch {
      // Está ocupado o no respondió a tiempo: se prueba con el siguiente.
    }
  }
  throw new Error("El mapa está muy ocupado. Prueba otra vez en un par de minutos.");
}

async function conMotivos(c: ClientePosible): Promise<ClientePosible> {
  if (!c.web) return c;
  try {
    const r = await traer(c.web, 1_000_000);
    return { ...c, motivos: /html/i.test(r.tipo) ? motivosDeWeb(r.url, r.texto) : [] };
  } catch (e) {
    // Sólo se dice que no abre si el sitio ya no existe; una demora o un bloqueo no lo prueban.
    const codigo = (e as { cause?: { code?: string }; code?: string }).code ?? (e as { cause?: { code?: string } }).cause?.code;
    return { ...c, motivos: codigo === "ENOTFOUND" || /respondió (404|410)$/.test(String(e)) ? ["webNoAbre"] : [] };
  }
}

export async function buscarClientes(pedido: z.infer<typeof PedidoBusqueda>): Promise<{ encontrados: number; sumados: number }> {
  const ruta = archivo();
  const lugar = await ubicar(pedido.zona);
  const ahora = new Date().toISOString();
  const elementos = await delMapa(preguntaMapa(pedido.giro, lugar));
  const hallados = elementos.map((e) => deMapa(e, { ...pedido, pais: lugar.pais }, ahora)).filter((c) => c !== null);
  const ya = new Set((await leer(ruta)).map((c) => c.id));
  // De los que nadie puede contactar ni visitar no sirve la ficha.
  const elegidos = ordenar(hallados.filter((c) => !ya.has(c.id) && (c.telefono || c.web || c.direccion))).slice(0, MAX_NUEVOS);
  const revisados: ClientePosible[] = [];
  for (let i = 0; i < elegidos.length; i += A_LA_VEZ) revisados.push(...(await Promise.all(elegidos.slice(i, i + A_LA_VEZ).map(conMotivos))));
  return cambiar(ruta, (lista) => { const r = sumar(lista, revisados); return { lista: r.lista, sale: { encontrados: hallados.length, sumados: r.sumados } }; });
}

export async function cambiarCliente(cambio: z.infer<typeof CambioCliente>): Promise<void> {
  await cambiar(archivo(), (lista) => {
    if (!lista.some((c) => c.id === cambio.id)) throw new Error("Ese negocio ya no está en la lista.");
    return { lista: lista.map((c) => (c.id === cambio.id ? { ...c, ...cambio } : c)), sale: undefined };
  });
}
