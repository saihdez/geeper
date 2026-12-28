/**
 * «En línea» en el servidor: qué páginas se vigilan, la visita y lo que se guarda en la carpeta de datos. Las de «Mi
 * negocio» entran solas; la persona suma otras o quita las que no quiera. Dos archivos porque los escriben dos procesos:
 * `vigia.json` (lo que eligió la persona, desde la web) y `vigia-estado.json` (lo que se vio, casi siempre el worker).
 */
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import type { TLSSocket } from "node:tls";
import { z } from "zod";
import { asegurarPublica } from "./anuncios/marca";
import { leerMarketing } from "./marketing/disco";
import { memoriaDe } from "./memoria-disco";
import { leerNegocios } from "./perfil-disco";
import { dirDatos } from "./rutas";
import { direccionVigilable, EstadoPagina, siguienteEstado, toca, type Lectura, type Vigia } from "./vigia";

const LIMITE_MS = 15_000;
const MAX_PAGINAS = 50;
const A_LA_VEZ = 5;

const Ajustes = z.object({ activa: z.boolean().default(true), sumadas: z.array(z.string()).default([]), quitadas: z.array(z.string()).default([]) });
type Ajustes = z.infer<typeof Ajustes>;
const Estados = z.record(z.string(), EstadoPagina);
type Estados = z.infer<typeof Estados>;

function leer<T>(nombre: string, esquema: z.ZodType<T>, vacio: T): T {
  try {
    return esquema.safeParse(JSON.parse(fs.readFileSync(path.join(dirDatos(), nombre), "utf8"))).data ?? vacio;
  } catch {
    return vacio;
  }
}
function escribir(nombre: string, datos: unknown) {
  const destino = path.join(dirDatos(), nombre);
  const temporal = `${destino}.${process.pid}.tmp`;
  fs.writeFileSync(temporal, JSON.stringify(datos));
  fs.renameSync(temporal, destino);
}
const leerAjustes = () => leer<Ajustes>("vigia.json", Ajustes as z.ZodType<Ajustes>, { activa: true, sumadas: [], quitadas: [] });
const leerEstados = () => leer<Estados>("vigia-estado.json", Estados, {});

/** Las páginas de cada marca: su enlace, su web y la que Geeper leyó. */
function deNegocios(): Map<string, string> {
  const paginas = new Map<string, string>();
  for (const n of leerNegocios().negocios) {
    const suyas = [() => n.enlace, () => leerMarketing(n.id).web.url, () => memoriaDe(n.id).pagina?.url];
    for (const dame of suyas) {
      let url: string | null = null;
      try {
        url = direccionVigilable(dame() ?? "");
      } catch {
        // Una marca con un archivo dañado no deja a las demás sin vigilar.
      }
      if (url && !paginas.has(url)) paginas.set(url, n.nombre);
    }
  }
  return paginas;
}

export function leerVigia(): Vigia {
  const a = leerAjustes();
  const estados = leerEstados();
  const negocios = deNegocios();
  const urls = [...new Set([...negocios.keys(), ...a.sumadas])].filter((u) => !a.quitadas.includes(u)).slice(0, MAX_PAGINAS);
  return { activa: a.activa, paginas: urls.map((url) => ({ url, nombre: negocios.get(url) ?? new URL(url).hostname.replace(/^www\./, ""), propia: negocios.has(url), estado: estados[url] ?? null })) };
}

export const AccionVigia = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("activar"), activa: z.boolean() }),
  z.object({ accion: z.literal("sumar"), texto: z.string().trim().min(1).max(4000) }),
  z.object({ accion: z.literal("quitar"), url: z.string().max(2000) }),
  z.object({ accion: z.literal("revisar") }),
]);

export function cambiarVigia(c: Exclude<z.infer<typeof AccionVigia>, { accion: "revisar" }>): void {
  const a = leerAjustes();
  if (c.accion === "activar") return escribir("vigia.json", { ...a, activa: c.activa });
  if (c.accion === "quitar") {
    return escribir("vigia.json", { ...a, sumadas: a.sumadas.filter((u) => u !== c.url), quitadas: deNegocios().has(c.url) ? [...new Set([...a.quitadas, c.url])] : a.quitadas });
  }
  const nuevas = c.texto.split(/[\s,;]+/).filter(Boolean).map((t) => {
    const url = direccionVigilable(t);
    if (!url) throw new Error(`«${t.slice(0, 80)}» no es una página que se pueda vigilar. Escribe la dirección de tu sitio, como mitienda.com.`);
    return url;
  });
  if (new Set([...leerVigia().paginas.map((p) => p.url), ...nuevas]).size > MAX_PAGINAS) throw new Error(`Se pueden vigilar hasta ${MAX_PAGINAS} páginas.`);
  escribir("vigia.json", { ...a, sumadas: [...new Set([...a.sumadas, ...nuevas])], quitadas: a.quitadas.filter((u) => !nuevas.includes(u)) });
}

type Respuesta = Pick<Lectura, "codigo" | "certVence"> & { destino?: string };

/** Pide la página y corta al llegar la respuesta: no baja el contenido. */
function pedir(u: URL, limite: AbortSignal): Promise<Respuesta> {
  return new Promise((bien, mal) => {
    const req = (u.protocol === "https:" ? https : http).get(u, { agent: false, signal: limite, headers: { "user-agent": "Mozilla/5.0 (compatible; Geeper)", accept: "text/html,*/*;q=0.5" } }, (r) => {
      const cert = u.protocol === "https:" ? (r.socket as TLSSocket).getPeerCertificate() : undefined;
      const vence = cert?.valid_to ? new Date(cert.valid_to) : undefined;
      bien({ codigo: r.statusCode, destino: r.headers.location, ...(vence && !Number.isNaN(vence.getTime()) ? { certVence: vence.toISOString() } : {}) });
      r.destroy();
    });
    req.on("error", mal);
  });
}

function motivoDe(e: unknown): Lectura["motivo"] {
  const codigo = String((e as { code?: unknown }).code ?? "");
  if ((e as Error).name === "AbortError" || codigo === "ABORT_ERR" || codigo === "ETIMEDOUT") return "tiempo";
  if (codigo === "ENOTFOUND" || codigo === "EAI_AGAIN") return "direccion";
  if (/CERT|SIGNATURE|ISSUER|ALTNAME/.test(codigo)) return "certificado";
  return "conexion";
}

/** Visita una página. Que pida entrar o frene a los robots (401, 403, 429) también es estar en línea. */
export async function visitar(url: string, comprobar: (u: URL) => Promise<void> = asegurarPublica): Promise<Lectura> {
  const inicio = performance.now();
  const ms = () => Math.round(performance.now() - inicio);
  const limite = AbortSignal.timeout(LIMITE_MS);
  let certVence: string | undefined;
  try {
    let u = new URL(url);
    for (let salto = 0; salto < 6; salto++) {
      await comprobar(u);
      const r = await pedir(u, limite);
      certVence ??= r.certVence;
      const codigo = r.codigo ?? 0;
      if (codigo >= 300 && codigo < 400 && r.destino) {
        u = new URL(r.destino, u);
        continue;
      }
      const ok = codigo >= 200 && (codigo < 400 || [401, 403, 429].includes(codigo));
      return { ok, ms: ms(), codigo, certVence, ...(ok ? {} : { motivo: "http" as const }) };
    }
    return { ok: false, ms: ms(), certVence, motivo: "conexion" };
  } catch (e) {
    return { ok: false, ms: ms(), certVence, motivo: motivoDe(e) };
  }
}

/** Si esta computadora tiene internet: sin él, las páginas no están caídas. */
async function hayInternet(): Promise<boolean> {
  const pruebas = ["https://www.gstatic.com/generate_204", "https://one.one.one.one/"].map(async (u) => {
    if (!(await visitar(u)).ok) throw new Error("sin respuesta");
  });
  return Promise.any(pruebas).then(() => true, () => false);
}

interface Opciones { todas?: boolean; mirar?: (url: string) => Promise<Lectura>; internet?: () => Promise<boolean>; ahora?: () => Date }

/** Visita las que tocan y guarda lo que vio. Devuelve las que cambiaron a caída o volvieron. */
export async function revisarPaginas({ todas = false, mirar = visitar, internet = hayInternet, ahora = () => new Date() }: Opciones = {}): Promise<{ sinInternet: boolean; cambios: { nombre: string; estado: "caida" | "bien" }[] }> {
  const vigia = leerVigia();
  const pendientes = vigia.paginas.filter((p) => todas || (vigia.activa && toca(p.estado, ahora().getTime())));
  const lecturas = new Map<string, Lectura>();
  for (let i = 0; i < pendientes.length; i += A_LA_VEZ) {
    await Promise.all(pendientes.slice(i, i + A_LA_VEZ).map(async (p) => lecturas.set(p.url, await mirar(p.url))));
  }
  if (!lecturas.size) return { sinInternet: false, cambios: [] };
  if (![...lecturas.values()].some((l) => l.ok) && !(await internet())) return { sinInternet: true, cambios: [] };

  // Se relee al guardar: el otro proceso pudo anotar algo durante las visitas.
  const estados = leerEstados();
  const cambios: { nombre: string; estado: "caida" | "bien" }[] = [];
  for (const p of pendientes) {
    const antes = estados[p.url];
    const nuevo = siguienteEstado(antes, lecturas.get(p.url)!, ahora());
    estados[p.url] = nuevo;
    if (nuevo.estado === "caida" && antes?.estado !== "caida") cambios.push({ nombre: p.nombre, estado: "caida" });
    if (nuevo.estado === "bien" && antes?.estado === "caida") cambios.push({ nombre: p.nombre, estado: "bien" });
  }
  const vigiladas = new Set(leerVigia().paginas.map((p) => p.url));
  escribir("vigia-estado.json", Object.fromEntries(Object.entries(estados).filter(([u]) => vigiladas.has(u))));
  return { sinInternet: false, cambios };
}
