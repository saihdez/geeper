/**
 * Carpetas y etiquetas de la biblioteca de ArtCraft, guardadas en esta PC: un solo archivo,
 * `<datos>/_artcraft/organizar.json`. Los archivos no se mueven de lugar: una carpeta sólo anota qué tokens
 * tiene (un archivo puede estar en varias, como en la nube de ArtCraft) y una etiqueta, a qué archivos va.
 *
 * Las reglas (nombres, ciclos de subcarpetas, etiquetas sin repetir) son funciones puras sobre `Organizacion`;
 * `almacenOrganizar` las guarda una tras otra, sin pisar una escritura con otra.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { escribirAtomico } from "@/lib/archivos";
import { dirMotor } from "./medios";

export interface Carpeta {
  token: string;
  nombre: string;
  padre?: string;
  color?: string;
  estrella: boolean;
  /** El archivo que la persona eligió de portada. */
  portada?: string;
  creado: string;
  actualizado: string;
  /** Token del archivo → cuándo entró a la carpeta. */
  medios: Record<string, string>;
}

export interface Etiqueta {
  token: string;
  valor: string;
  creado: string;
}

export interface Organizacion {
  carpetas: Record<string, Carpeta>;
  etiquetas: Record<string, Etiqueta>;
  /** Token del archivo → tokens de sus etiquetas, en el orden en que se pusieron. */
  enMedio: Record<string, string[]>;
}

export const vacia = (): Organizacion => ({ carpetas: {}, etiquetas: {}, enMedio: {} });

export const ES_CARPETA = /^folder_[a-f0-9]{24}$/;
export const ES_ETIQUETA = /^tag_[a-f0-9]{24}$/;
const nuevo = (prefijo: string) => `${prefijo}_${randomBytes(12).toString("hex")}`;

export class ErrorOrganizar extends Error {}

/** Un nombre de carpeta o de etiqueta: una línea, sin caracteres de control, con un largo razonable. */
export function limpiarNombre(texto: unknown, maximo: number): string {
  if (typeof texto !== "string") throw new ErrorOrganizar("Falta el nombre.");
  const limpio = texto.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, maximo);
  if (!limpio) throw new ErrorOrganizar("El nombre no puede quedar vacío.");
  return limpio;
}

/** Los colores de carpeta son nombres o códigos cortos (`red`, `#ff8800`); cualquier otra cosa se ignora. */
export const limpiarColor = (v: unknown): string | undefined => (typeof v === "string" && /^#?[A-Za-z0-9_-]{1,24}$/.test(v) ? v : undefined);

function carpeta(o: Organizacion, token: string): Carpeta {
  const c = ES_CARPETA.test(token) ? o.carpetas[token] : undefined;
  if (!c) throw new ErrorOrganizar("Esa carpeta ya no está.");
  return c;
}

const ahora = () => new Date().toISOString();

export function crearCarpeta(o: Organizacion, datos: { nombre: unknown; padre?: unknown; color?: unknown }): Carpeta {
  const padre = typeof datos.padre === "string" && datos.padre ? carpeta(o, datos.padre).token : undefined;
  const t = ahora();
  const c: Carpeta = { token: nuevo("folder"), nombre: limpiarNombre(datos.nombre, 120), padre, color: limpiarColor(datos.color), estrella: false, creado: t, actualizado: t, medios: {} };
  o.carpetas[c.token] = c;
  return c;
}

export function cambiarCarpeta(o: Organizacion, token: string, cambio: { nombre?: unknown; color?: unknown; estrella?: unknown; portada?: unknown }): Carpeta {
  const c = carpeta(o, token);
  if ("nombre" in cambio) c.nombre = limpiarNombre(cambio.nombre, 120);
  if ("color" in cambio) c.color = limpiarColor(cambio.color);
  if ("estrella" in cambio) c.estrella = cambio.estrella === true;
  if ("portada" in cambio) c.portada = typeof cambio.portada === "string" && cambio.portada ? cambio.portada : undefined;
  c.actualizado = ahora();
  return c;
}

/** Borra la carpeta; sus subcarpetas suben a la raíz y los archivos siguen en la biblioteca. */
export function borrarCarpeta(o: Organizacion, token: string): void {
  carpeta(o, token);
  delete o.carpetas[token];
  for (const c of Object.values(o.carpetas)) if (c.padre === token) c.padre = undefined;
}

/** ¿`posibleHija` está dentro de `token` (o es ella)? Para no armar ciclos de subcarpetas. */
function contiene(o: Organizacion, token: string, posibleHija: string): boolean {
  for (let t: string | undefined = token, pasos = 0; t && pasos < 1000; t = o.carpetas[t]?.padre, pasos++) if (t === posibleHija) return true;
  return false;
}

export function meterSubcarpetas(o: Organizacion, token: string, hijas: unknown): string[] {
  const c = carpeta(o, token);
  const aceptadas: string[] = [];
  for (const h of tokens(hijas, ES_CARPETA)) {
    const hija = o.carpetas[h];
    if (!hija || contiene(o, c.token, h)) continue;
    hija.padre = c.token;
    hija.actualizado = ahora();
    aceptadas.push(h);
  }
  return aceptadas;
}

export function sacarSubcarpetas(o: Organizacion, token: string, hijas: unknown): number {
  carpeta(o, token);
  let n = 0;
  for (const h of tokens(hijas, ES_CARPETA)) {
    const hija = o.carpetas[h];
    if (hija?.padre !== token) continue;
    hija.padre = undefined;
    n++;
  }
  return n;
}

/** Lista de tokens de un pedido, sin repetidos ni basura, con un tope. */
export function tokens(v: unknown, forma: RegExp, tope = 500): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((t): t is string => typeof t === "string" && forma.test(t)))].slice(0, tope);
}

export function meterMedios(o: Organizacion, token: string, medios: string[]): string[] {
  const c = carpeta(o, token);
  const t = ahora();
  for (const m of medios) c.medios[m] ??= t;
  c.actualizado = t;
  return medios;
}

export function sacarMedios(o: Organizacion, token: string, medios: string[]): number {
  const c = carpeta(o, token);
  let n = 0;
  for (const m of medios)
    if (m in c.medios) {
      delete c.medios[m];
      n++;
    }
  if (c.portada && !(c.portada in c.medios)) c.portada = undefined;
  if (n) c.actualizado = ahora();
  return n;
}

export function moverMedios(o: Organizacion, destino: string, origen: string, medios: string[]): { aceptados: string[]; agregados: number; quitados: number } {
  carpeta(o, origen);
  const antes = Object.keys(carpeta(o, destino).medios).length;
  meterMedios(o, destino, medios);
  const agregados = Object.keys(o.carpetas[destino]!.medios).length - antes;
  const quitados = origen === destino ? 0 : sacarMedios(o, origen, medios);
  return { aceptados: medios, agregados, quitados };
}

/** ¿El archivo está en alguna carpeta? */
export const enAlgunaCarpeta = (o: Organizacion, medio: string) => Object.values(o.carpetas).some((c) => medio in c.medios);

// ---- Etiquetas ----

/** Las etiquetas de un pedido: limpias, sin repetir (sin distinguir mayúsculas) y con un tope. */
export function valoresDeEtiqueta(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const vistos = new Set<string>();
  const salida: string[] = [];
  for (const x of v) {
    if (typeof x !== "string") continue;
    let valor: string;
    try {
      valor = limpiarNombre(x.replace(/^#+/, ""), 60);
    } catch {
      continue;
    }
    if (vistos.has(valor.toLowerCase())) continue;
    vistos.add(valor.toLowerCase());
    salida.push(valor);
    if (salida.length >= 50) break;
  }
  return salida;
}

/** La etiqueta con ese valor (sin distinguir mayúsculas); si no existe, se crea. */
function etiquetaDe(o: Organizacion, valor: string): Etiqueta {
  const clave = valor.toLowerCase();
  const previa = Object.values(o.etiquetas).find((e) => e.valor.toLowerCase() === clave);
  if (previa) return previa;
  const e: Etiqueta = { token: nuevo("tag"), valor, creado: ahora() };
  o.etiquetas[e.token] = e;
  return e;
}

export const usos = (o: Organizacion, token: string) => Object.values(o.enMedio).filter((ts) => ts.includes(token)).length;

export const etiquetasDe = (o: Organizacion, medio: string): Etiqueta[] => (o.enMedio[medio] ?? []).map((t) => o.etiquetas[t]).filter((e): e is Etiqueta => !!e);

export function ponerEtiquetas(o: Organizacion, medio: string, valores: string[]): Etiqueta[] {
  const actuales = o.enMedio[medio] ?? [];
  for (const v of valores) {
    const e = etiquetaDe(o, v);
    if (!actuales.includes(e.token)) actuales.push(e.token);
  }
  if (actuales.length) o.enMedio[medio] = actuales;
  return etiquetasDe(o, medio);
}

/** Deja en el archivo justo esas etiquetas; devuelve cuántas le quitó. */
export function fijarEtiquetas(o: Organizacion, medio: string, valores: string[]): { etiquetas: Etiqueta[]; quitadas: number } {
  const antes = o.enMedio[medio] ?? [];
  const nuevas = valores.map((v) => etiquetaDe(o, v).token);
  const quitadas = antes.filter((t) => !nuevas.includes(t)).length;
  if (nuevas.length) o.enMedio[medio] = nuevas;
  else delete o.enMedio[medio];
  limpiarHuerfanas(o);
  return { etiquetas: etiquetasDe(o, medio), quitadas };
}

export function vaciarEtiquetas(o: Organizacion, medio: string): number {
  const n = o.enMedio[medio]?.length ?? 0;
  delete o.enMedio[medio];
  limpiarHuerfanas(o);
  return n;
}

export function renombrarEtiqueta(o: Organizacion, token: string, valor: unknown): Etiqueta {
  const e = ES_ETIQUETA.test(token) ? o.etiquetas[token] : undefined;
  if (!e) throw new ErrorOrganizar("Esa etiqueta ya no está.");
  const nuevo_ = limpiarNombre(valor, 60);
  const otra = Object.values(o.etiquetas).find((x) => x.token !== token && x.valor.toLowerCase() === nuevo_.toLowerCase());
  if (otra) throw new ErrorOrganizar(`Ya hay una etiqueta «${otra.valor}».`);
  e.valor = nuevo_;
  return e;
}

/** Borra la etiqueta de todos los archivos; devuelve en cuántos estaba. */
export function borrarEtiqueta(o: Organizacion, token: string): number {
  if (!ES_ETIQUETA.test(token) || !o.etiquetas[token]) throw new ErrorOrganizar("Esa etiqueta ya no está.");
  let n = 0;
  for (const [m, ts] of Object.entries(o.enMedio)) {
    if (!ts.includes(token)) continue;
    n++;
    const resto = ts.filter((t) => t !== token);
    if (resto.length) o.enMedio[m] = resto;
    else delete o.enMedio[m];
  }
  delete o.etiquetas[token];
  return n;
}

/** Una etiqueta que ya no está en ningún archivo desaparece (como en ArtCraft: la lista muestra las que se usan). */
function limpiarHuerfanas(o: Organizacion): void {
  const usadas = new Set(Object.values(o.enMedio).flat());
  for (const t of Object.keys(o.etiquetas)) if (!usadas.has(t)) delete o.etiquetas[t];
}

// ---- Guardado ----

export interface AlmacenOrganizar {
  leer: () => Promise<Organizacion>;
  /** Aplica `cambio` y guarda; si `cambio` lanza, no se guarda nada. */
  cambiar: <T>(cambio: (o: Organizacion) => T) => Promise<T>;
}

const rutaOrganizar = () => path.join(dirMotor(), "organizar.json");

/** Lee el archivo; si falta o está roto, empieza vacío (y el roto queda al lado con otro nombre). */
async function cargar(ruta: string): Promise<Organizacion> {
  let texto: string;
  try {
    texto = await fs.readFile(ruta, "utf8");
  } catch {
    return vacia();
  }
  try {
    const o = JSON.parse(texto) as Partial<Organizacion>;
    return { carpetas: o.carpetas ?? {}, etiquetas: o.etiquetas ?? {}, enMedio: o.enMedio ?? {} };
  } catch {
    await fs.rename(ruta, `${ruta}.roto-${Date.now()}`).catch(() => {});
    return vacia();
  }
}

/** El almacén de la PC: uno por carpeta de datos, con las escrituras en fila. */
export function almacenOrganizar(): AlmacenOrganizar {
  const g = globalThis as unknown as { __artcraftOrganizar?: { ruta: string; estado: Promise<Organizacion>; fila: Promise<unknown> } };
  const ruta = rutaOrganizar();
  if (g.__artcraftOrganizar?.ruta !== ruta) g.__artcraftOrganizar = { ruta, estado: cargar(ruta), fila: Promise.resolve() };
  const a = g.__artcraftOrganizar;
  return {
    leer: () => a.estado.then((o) => structuredClone(o)),
    cambiar: <T>(cambio: (o: Organizacion) => T) => {
      const paso = a.fila.then(async () => {
        const copia = structuredClone(await a.estado);
        const r = cambio(copia);
        await escribirAtomico(ruta, JSON.stringify(copia, null, 2));
        a.estado = Promise.resolve(copia);
        return r;
      });
      a.fila = paso.catch(() => {});
      return paso;
    },
  };
}

/** En memoria, para las pruebas. */
export function almacenEnMemoria(inicial: Organizacion = vacia()): AlmacenOrganizar {
  let estado = inicial;
  return {
    leer: async () => structuredClone(estado),
    cambiar: async (cambio) => {
      const copia = structuredClone(estado);
      const r = cambio(copia);
      estado = copia;
      return r;
    },
  };
}
