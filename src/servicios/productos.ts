/**
 * Los productos de la persona, leídos de sus repos en uso (repos-usuario.ts, la misma lista que ShadyAI).
 * Sólo lee: README, package.json y geeper-producto.json de cada repo. Sin red ni IA. Ver src/lib/productos.ts.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { infoProducto, type InfoProducto } from "@/lib/paquetes/catalogo";
import { negociosConMarketing } from "@/lib/marketing/disco";
import { leerMemoria } from "@/lib/memoria-disco";
import { conNegocio, fichaDeRepo, idDeRepo, type FichaRepo, type NegocioDelProducto } from "@/lib/productos";
import { reposActivos } from "./repos-usuario";

/** Un README enorme no aporta más: con el principio basta. */
const MAXIMO_BYTES = 200_000;
/** La lista de repos cambia poco; así una pantalla que pregunta varias veces no corre git cada vez. */
const VIGENCIA_MS = 30_000;

async function leer(carpeta: string, nombres: string[]): Promise<string | undefined> {
  for (const n of nombres) {
    try {
      const f = await fs.open(path.join(carpeta, n), "r");
      try {
        const b = Buffer.alloc(MAXIMO_BYTES);
        const { bytesRead } = await f.read(b, 0, MAXIMO_BYTES, 0);
        return b.subarray(0, bytesRead).toString("utf8");
      } finally {
        await f.close();
      }
    } catch {
      // No está: el siguiente nombre.
    }
  }
  return undefined;
}

/** La ficha de un repo de esta PC. El README en español va primero si lo hay. */
export async function fichaDeCarpeta(nombre: string, carpeta: string): Promise<FichaRepo | null> {
  const id = idDeRepo(nombre);
  if (!id) return null;
  const [readme, paquete, escrito] = await Promise.all([
    leer(carpeta, ["README.es.md", "LEEME.md", "README.md", "readme.md", "Readme.md", "README"]),
    leer(carpeta, ["package.json"]),
    leer(carpeta, ["geeper-producto.json", path.join(".geeper", "producto.json")]),
  ]);
  return fichaDeRepo(id, { readme, paquete, escrito });
}

/** Lo que «Mi negocio» dice del producto ligado a ese repo. Un cliente que lo usa no cuenta: es otra marca. */
function negocioDe(id: string): NegocioDelProducto | undefined {
  const n = negociosConMarketing().find((x) => x.marketing.productoDimerso === id && x.marketing.tipo === "propio" && !x.negocio.clienteDe)?.negocio;
  return n && { nombre: n.nombre, enlace: n.enlace, hago: leerMemoria(n.id).memoria.datos.filter((d) => d.tipo === "hago").map((d) => d.texto) };
}

/** La ficha de un repo con lo que la persona contó de él. */
export async function fichaDelRepo(nombre: string, carpeta: string): Promise<FichaRepo | null> {
  const f = await fichaDeCarpeta(nombre, carpeta);
  return f && conNegocio(f, negocioDe(f.id));
}

let cache: { cuando: number; fichas: Promise<FichaRepo[]> } | null = null;

/** Las fichas de todos los repos en uso, en orden alfabético. Sin repos (o en la web), vacía. */
function fichasDeProductos(): Promise<FichaRepo[]> {
  if (cache && Date.now() - cache.cuando < VIGENCIA_MS) return cache.fichas;
  const fichas = (async () => {
    const repos = await reposActivos().catch(() => ({}));
    const todas = await Promise.all(Object.entries(repos).map(([n, r]) => fichaDelRepo(n, r).catch(() => null)));
    const vistos = new Set<string>();
    return todas
      .filter((f): f is FichaRepo => !!f && !vistos.has(f.id) && !!vistos.add(f.id))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  })();
  cache = { cuando: Date.now(), fichas };
  return fichas;
}

export async function productosDelUsuario(): Promise<InfoProducto[]> {
  return (await fichasDeProductos()).map(infoProducto);
}

/** Lo que el repo dice de sí mismo, sin armar campañas. */
export async function fichaDelProducto(id: string): Promise<FichaRepo | null> {
  return (await fichasDeProductos()).find((f) => f.id === id) ?? null;
}

export async function productoDelUsuario(id: string): Promise<InfoProducto | null> {
  return (await productosDelUsuario()).find((p) => p.id === id) ?? null;
}
